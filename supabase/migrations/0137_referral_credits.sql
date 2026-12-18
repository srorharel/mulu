-- 0137_referral_credits.sql — ADR-046: invite friends, "give ₪25, get ₪25".
--
-- How the reward works:
--   * Every consumer can get a personal 6-character invite code (referral_codes,
--     created lazily by get_my_referral_code()). The share link is
--     https://muluwash.com/r/<CODE>; the friend types/pastes the code at signup
--     (handle_new_user reads raw_user_meta_data->>'referral_code') or later via
--     redeem_referral_code() — only before their first real order.
--   * The FRIEND gets a ₪25 credit straight away. Their first order still gets
--     the normal 30% first-wash discount (ADR-040) and the two never stack, so
--     in practice the credit lands on their SECOND wash.
--   * The INVITER gets a ₪25 credit when the friend's first order reaches
--     'completed' (only paid orders reach washers — 0130 — so completed implies
--     paid), plus a push (event 'referral_reward').
--   * Credits are applied server-side in validate_order_prices, like the
--     first-wash discount: at most ONE discount per order (first-wash wins), the
--     credit is capped at the platform fee so MULU never goes below ₪0 on a wash,
--     and base_price (the washer's pay) is never touched.
--   * A credit is "spent" only by an order that is neither cancelled nor an
--     unpaid pending checkout draft (same rule as 0134's first-wash check), so an
--     abandoned checkout or a cancellation gives the credit back. Same accepted
--     edge as 0134: paying an old abandoned draft after re-booking can use one
--     credit twice; drafts are priced at insert and checkout follows at once.
--
-- validate_order_prices becomes SECURITY DEFINER: it now reads + reserves rows
-- in user_credits, which consumers cannot update under RLS. It only ever touches
-- NEW.consumer_id's rows, and the orders INSERT policy's WITH CHECK
-- (consumer_id = auth.uid()) still runs on the final row, so nobody can spend
-- another user's credit. Body is 0134's verbatim plus the credit block.
--
-- No inner BEGIN/COMMIT — the runner wraps this file in one transaction.

-- ── 1. Tables ─────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.referral_codes (
  user_id    uuid        PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  code       text        NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{6}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referrals (
  id              uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id     uuid        REFERENCES public.profiles(id) ON DELETE SET NULL,
  referred_id     uuid        NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  code            text        NOT NULL,
  status          text        NOT NULL DEFAULT 'joined' CHECK (status IN ('joined', 'rewarded')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  rewarded_at     timestamptz,
  reward_order_id uuid,
  CHECK (referrer_id IS NULL OR referrer_id <> referred_id)
);

CREATE INDEX IF NOT EXISTS referrals_referrer_idx ON public.referrals (referrer_id);

CREATE TABLE IF NOT EXISTS public.user_credits (
  id          uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid          NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  reason      text          NOT NULL CHECK (reason IN ('referral_inviter', 'referral_friend')),
  referral_id uuid          REFERENCES public.referrals(id) ON DELETE SET NULL,
  -- The order holding this credit. Plain uuid (no FK): it is written inside
  -- validate_order_prices BEFORE the order row exists.
  order_id    uuid,
  reserved_at timestamptz,
  created_at  timestamptz   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_credits_user_idx ON public.user_credits (user_id, created_at);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS credit_id uuid REFERENCES public.user_credits(id) ON DELETE SET NULL;

-- ── 2. RLS: read your own rows; super_admin reads all; no client writes ───────

ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referrals      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_credits   ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "referral_codes: read own" ON public.referral_codes;
CREATE POLICY "referral_codes: read own"
  ON public.referral_codes FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "referrals: read own" ON public.referrals;
CREATE POLICY "referrals: read own"
  ON public.referrals FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referred_id = auth.uid() OR public.is_super_admin());

DROP POLICY IF EXISTS "user_credits: read own" ON public.user_credits;
CREATE POLICY "user_credits: read own"
  ON public.user_credits FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_super_admin());

GRANT SELECT ON public.referral_codes, public.referrals, public.user_credits TO authenticated;

-- ── 3. Helpers ────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.normalize_referral_code(p_code text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- True when an order really uses up a credit: not cancelled and not an unpaid
-- pending checkout draft (mirrors 0134's first-wash predicate).
CREATE OR REPLACE FUNCTION public.credit_order_spends(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.id = p_order_id
      AND o.status <> 'cancelled'
      AND NOT (o.status = 'pending' AND o.paid_at IS NULL)
  );
$$;

-- The caller's invite code, created on first use. 31-letter alphabet without
-- 0/O/1/I/L so a code read aloud or retyped from a screenshot survives.
CREATE OR REPLACE FUNCTION public.get_my_referral_code()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid      uuid := auth.uid();
  v_code     text;
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_try      integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_uid AND p.role = 'consumer') THEN
    RAISE EXCEPTION 'consumers_only' USING ERRCODE = '42501';
  END IF;

  SELECT rc.code INTO v_code FROM public.referral_codes rc WHERE rc.user_id = v_uid;
  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  LOOP
    v_try := v_try + 1;
    v_code := '';
    FOR i IN 1..6 LOOP
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    END LOOP;
    BEGIN
      INSERT INTO public.referral_codes (user_id, code) VALUES (v_uid, v_code);
      RETURN v_code;
    EXCEPTION WHEN unique_violation THEN
      -- Same user racing in two tabs → return the code that won.
      SELECT rc.code INTO v_code FROM public.referral_codes rc WHERE rc.user_id = v_uid;
      IF v_code IS NOT NULL THEN
        RETURN v_code;
      END IF;
      IF v_try >= 10 THEN
        RAISE EXCEPTION 'could_not_allocate_code';
      END IF;
    END;
  END LOOP;
END;
$$;

-- Public lookup for the invite landing page + signup form: the inviter's FIRST
-- name only (no other profile data). Returns no row for an unknown code.
CREATE OR REPLACE FUNCTION public.referral_code_info(p_code text)
RETURNS TABLE (first_name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT NULLIF(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '')
  FROM public.referral_codes rc
  JOIN public.profiles p ON p.id = rc.user_id AND p.role = 'consumer'
  WHERE rc.code = public.normalize_referral_code(p_code);
$$;

-- Link a new consumer to an inviter and give them their ₪25. Internal: called
-- by handle_new_user (signup) and redeem_referral_code (later, logged in).
-- Returns 'ok' | 'invalid' | 'own_code' | 'consumers_only' | 'already_referred'
-- | 'not_eligible' (already has a real order).
CREATE OR REPLACE FUNCTION public.apply_referral(p_user uuid, p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code     text := public.normalize_referral_code(p_code);
  v_referrer uuid;
  v_ref_id   uuid;
BEGIN
  IF p_user IS NULL OR char_length(v_code) <> 6 THEN
    RETURN 'invalid';
  END IF;

  SELECT rc.user_id INTO v_referrer
  FROM public.referral_codes rc
  JOIN public.profiles p ON p.id = rc.user_id AND p.role = 'consumer'
  WHERE rc.code = v_code;
  IF v_referrer IS NULL THEN
    RETURN 'invalid';
  END IF;
  IF v_referrer = p_user THEN
    RETURN 'own_code';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.role = 'consumer') THEN
    RETURN 'consumers_only';
  END IF;
  IF EXISTS (SELECT 1 FROM public.referrals r WHERE r.referred_id = p_user) THEN
    RETURN 'already_referred';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.consumer_id = p_user
      AND o.status <> 'cancelled'
      AND NOT (o.status = 'pending' AND o.paid_at IS NULL)
  ) THEN
    RETURN 'not_eligible';
  END IF;

  BEGIN
    INSERT INTO public.referrals (referrer_id, referred_id, code)
    VALUES (v_referrer, p_user, v_code)
    RETURNING id INTO v_ref_id;
  EXCEPTION WHEN unique_violation THEN
    RETURN 'already_referred';
  END;

  INSERT INTO public.user_credits (user_id, amount, reason, referral_id)
  VALUES (p_user, 25, 'referral_friend', v_ref_id);

  RETURN 'ok';
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_referral_code(p_code text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  RETURN public.apply_referral(auth.uid(), p_code);
END;
$$;

-- Everything the invite page + booking price preview need, in one call.
--   code             the caller's invite code (NULL until get_my_referral_code)
--   invited          friends who joined with the caller's code
--   rewarded         of those, how many completed a first wash
--   credit_available sum of the caller's unspent credits
--   next_credit      the credit the next order would use (oldest unspent)
--   referred_by      first name of whoever invited the caller
--   can_redeem       caller may still enter a friend's code
CREATE OR REPLACE FUNCTION public.my_referral_summary()
RETURNS TABLE (
  code             text,
  invited          integer,
  rewarded         integer,
  credit_available numeric,
  next_credit      numeric,
  referred_by      text,
  can_redeem       boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH me AS (SELECT auth.uid() AS uid),
  avail AS (
    SELECT c.amount, c.created_at
    FROM public.user_credits c, me
    WHERE c.user_id = me.uid
      AND (c.order_id IS NULL OR NOT public.credit_order_spends(c.order_id))
  )
  SELECT
    (SELECT rc.code FROM public.referral_codes rc, me WHERE rc.user_id = me.uid),
    (SELECT count(*)::int FROM public.referrals r, me WHERE r.referrer_id = me.uid),
    (SELECT count(*)::int FROM public.referrals r, me WHERE r.referrer_id = me.uid AND r.status = 'rewarded'),
    COALESCE((SELECT sum(a.amount) FROM avail a), 0),
    COALESCE((SELECT a.amount FROM avail a ORDER BY a.created_at LIMIT 1), 0),
    (SELECT NULLIF(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '')
       FROM public.referrals r
       JOIN public.profiles p ON p.id = r.referrer_id
       CROSS JOIN me
      WHERE r.referred_id = me.uid),
    (
      EXISTS (SELECT 1 FROM public.profiles p, me WHERE p.id = me.uid AND p.role = 'consumer')
      AND NOT EXISTS (SELECT 1 FROM public.referrals r, me WHERE r.referred_id = me.uid)
      AND NOT EXISTS (
        SELECT 1 FROM public.orders o, me
        WHERE o.consumer_id = me.uid
          AND o.status <> 'cancelled'
          AND NOT (o.status = 'pending' AND o.paid_at IS NULL)
      )
    );
$$;

REVOKE ALL ON FUNCTION public.credit_order_spends(uuid)   FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_referral(uuid, text)  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_my_referral_code()      FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.redeem_referral_code(text)  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_referral_summary()       FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.referral_code_info(text)    FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.get_my_referral_code()     TO authenticated;
GRANT EXECUTE ON FUNCTION public.redeem_referral_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.my_referral_summary()      TO authenticated;
GRANT EXECUTE ON FUNCTION public.referral_code_info(text)   TO anon, authenticated;

-- ── 4. Signup: read the code the form passed (never blocks a signup) ──────────
-- 0121's body verbatim + the referral block at the end.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_role text;
begin
  v_role := coalesce(new.raw_user_meta_data->>'role', 'consumer');

  insert into public.profiles (id, role, full_name, phone)
  values (
    new.id,
    v_role,
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'phone'
  );

  -- Record the Terms+Privacy consent captured on the signup form. A new profile
  -- has no locale yet, so it resolves to 'he' (matching pending_legal_*) — seed
  -- at the current he version. on conflict is purely defensive (brand-new user).
  if (new.raw_user_meta_data->>'accepted_legal') = 'true'
     and v_role in ('consumer', 'washer') then
    insert into public.user_legal_acknowledgments (user_id, doc_type, acknowledged_version)
    select new.id, ut.doc_type, d.version
    from unnest(
      case when v_role = 'consumer'
           then array['consumer_terms','privacy_policy']
           else array['privacy_policy']
      end
    ) as ut(doc_type)
    join lateral (
      select ld.version
      from public.legal_documents ld
      where ld.doc_type = ut.doc_type
        and ld.is_current
      order by (ld.locale = 'he') desc
      limit 1
    ) d on true
    on conflict (user_id, doc_type) do nothing;
  end if;

  -- Invite code (ADR-046). Wrapped so a bad/unknown code, or any bug here, can
  -- never fail the signup itself — the account is created regardless.
  if v_role = 'consumer'
     and nullif(btrim(coalesce(new.raw_user_meta_data->>'referral_code', '')), '') is not null then
    begin
      perform public.apply_referral(new.id, new.raw_user_meta_data->>'referral_code');
    exception when others then
      raise warning 'handle_new_user: referral skipped for %: %', new.id, sqlerrm;
    end;
  end if;

  return new;
end;
$$;

-- ── 5. Price check: apply one credit when no other discount applies ───────────

CREATE OR REPLACE FUNCTION public.validate_order_prices()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_base       numeric(10, 2);
  v_fee        numeric(10, 2);
  v_source     text;
  v_priced     boolean := false;
  v_row        public.pricing_config%ROWTYPE;
  v_credit_id  uuid;
  v_credit_amt numeric(10, 2);
BEGIN
  -- Only the new 'wash' service uses the dual-path branch.
  IF NEW.service_type = 'wash' THEN
    v_source := public.get_config_text('pricing_source', 'hardcoded');

    IF v_source = 'config' THEN
      SELECT * INTO v_row FROM public.pricing_config
        WHERE category = COALESCE(NEW.car_type, 'private');
      IF FOUND THEN
        NEW.base_price   := v_row.worker_price;
        NEW.platform_fee := v_row.platform_fee;
        NEW.total_price  := v_row.consumer_price;
        v_priced := true;
      END IF;
      -- Fall through to hardcoded if config row missing.
    END IF;

    IF NOT v_priced THEN
      -- Hardcoded path — same as 0024_category_pricing.sql.
      IF NEW.car_type = 'jeep' THEN
        NEW.base_price   := 80.00;
        NEW.platform_fee := 40.00;
        NEW.total_price  := 120.00;
      ELSIF NEW.car_type = 'pickup' THEN
        NEW.base_price   := 90.00;
        NEW.platform_fee := 40.00;
        NEW.total_price  := 130.00;
      ELSE
        NEW.base_price   := 60.00;
        NEW.platform_fee := 40.00;
        NEW.total_price  := 100.00;
      END IF;
    END IF;

    -- ── First-wash discount (ADR-040) ────────────────────────────────────
    NEW.discount_percent := 0;
    NEW.discount_amount  := 0;
    -- Never trust a client-supplied credit link; it is decided below.
    NEW.credit_id        := NULL;

    IF NEW.consumer_id IS NOT NULL THEN
      PERFORM pg_advisory_xact_lock(
        hashtextextended('first_wash_discount:' || NEW.consumer_id::text, 0)
      );
      IF NOT EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.consumer_id = NEW.consumer_id
          AND o.status <> 'cancelled'
          -- Abandoned unpaid checkout drafts (ADR-042 order-before-payment)
          -- must not burn the discount. Legacy pre-0130 rows have paid_at
          -- NULL but a non-pending status, so they still count.
          AND NOT (o.status = 'pending' AND o.paid_at IS NULL)
      ) THEN
        NEW.discount_percent := 30;
        NEW.discount_amount  := ROUND((NEW.total_price * 0.30)::numeric, 2);
        NEW.total_price      := NEW.total_price  - NEW.discount_amount;
        NEW.platform_fee     := NEW.platform_fee - NEW.discount_amount;
      END IF;
    END IF;

    -- ── Referral credit (ADR-046) ────────────────────────────────────────
    -- Only when no other discount applied (never stacks), oldest credit first,
    -- capped at the platform fee so the washer's pay (base_price) is untouched
    -- and MULU never goes negative. The advisory lock above serialises this
    -- consumer's concurrent inserts, so one credit can't land on two orders.
    IF NEW.consumer_id IS NOT NULL AND NEW.discount_amount = 0 THEN
      SELECT c.id, c.amount INTO v_credit_id, v_credit_amt
      FROM public.user_credits c
      WHERE c.user_id = NEW.consumer_id
        AND (c.order_id IS NULL OR NOT public.credit_order_spends(c.order_id))
      ORDER BY c.created_at
      LIMIT 1
      FOR UPDATE;

      IF v_credit_id IS NOT NULL THEN
        v_credit_amt := LEAST(v_credit_amt, NEW.platform_fee, NEW.total_price);
        IF v_credit_amt > 0 THEN
          NEW.discount_amount := v_credit_amt;
          NEW.total_price     := NEW.total_price  - v_credit_amt;
          NEW.platform_fee    := NEW.platform_fee - v_credit_amt;
          NEW.credit_id       := v_credit_id;
          UPDATE public.user_credits
             SET order_id = NEW.id, reserved_at = now()
           WHERE id = v_credit_id;
        END IF;
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- Legacy non-'wash' service types — preserved verbatim from 0024.
  v_base := CASE
    WHEN NEW.car_type = 'sedan'  AND NEW.service_type = 'exterior' THEN  60.00
    WHEN NEW.car_type = 'sedan'  AND NEW.service_type = 'interior' THEN  70.00
    WHEN NEW.car_type = 'sedan'  AND NEW.service_type = 'full'     THEN 110.00
    WHEN NEW.car_type = 'suv'    AND NEW.service_type = 'exterior' THEN  75.00
    WHEN NEW.car_type = 'suv'    AND NEW.service_type = 'interior' THEN  85.00
    WHEN NEW.car_type = 'suv'    AND NEW.service_type = 'full'     THEN 130.00
    WHEN NEW.car_type = 'pickup' AND NEW.service_type = 'exterior' THEN  80.00
    WHEN NEW.car_type = 'pickup' AND NEW.service_type = 'interior' THEN  90.00
    WHEN NEW.car_type = 'pickup' AND NEW.service_type = 'full'     THEN 140.00
    WHEN NEW.car_type = 'van'    AND NEW.service_type = 'exterior' THEN  90.00
    WHEN NEW.car_type = 'van'    AND NEW.service_type = 'interior' THEN 100.00
    WHEN NEW.car_type = 'van'    AND NEW.service_type = 'full'     THEN 160.00
    ELSE NULL
  END;
  IF v_base IS NULL THEN
    RAISE EXCEPTION 'Unknown car_type/service_type combination: %/%', NEW.car_type, NEW.service_type;
  END IF;
  v_base := v_base
    + CASE WHEN COALESCE(NEW.addon_wiper_fluid,   false) THEN 20.00 ELSE 0.00 END
    + CASE WHEN COALESCE(NEW.addon_tire_pressure, false) THEN 20.00 ELSE 0.00 END;
  v_fee := ROUND((v_base * 0.15)::numeric, 2);
  NEW.base_price   := v_base;
  NEW.platform_fee := v_fee;
  NEW.total_price  := v_base + v_fee;
  RETURN NEW;
END;
$$;

-- ── 6. Reward the inviter when the friend's first wash completes ──────────────

CREATE OR REPLACE FUNCTION public.reward_referral_on_completion()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ref    public.referrals%ROWTYPE;
  v_friend text;
BEGIN
  IF NEW.consumer_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- 'joined' = not rewarded yet, so only the friend's FIRST completed order pays out.
  SELECT * INTO v_ref FROM public.referrals r
   WHERE r.referred_id = NEW.consumer_id AND r.status = 'joined'
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  UPDATE public.referrals
     SET status = 'rewarded', rewarded_at = now(), reward_order_id = NEW.id
   WHERE id = v_ref.id;

  -- Inviter deleted their account → nobody to pay; the referral is still closed.
  IF v_ref.referrer_id IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.user_credits (user_id, amount, reason, referral_id)
  VALUES (v_ref.referrer_id, 25, 'referral_inviter', v_ref.id);

  SELECT NULLIF(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), '')
    INTO v_friend FROM public.profiles p WHERE p.id = NEW.consumer_id;

  PERFORM public.notify_send(
    v_ref.referrer_id,
    'referral_reward',
    jsonb_build_object('friend_name', coalesce(v_friend, ''), 'amount', '25', 'route', '/invite')
  );

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A reward bug must never block the wash from completing.
  RAISE WARNING 'reward_referral_on_completion: skipped for order %: %', NEW.id, SQLERRM;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_referral_reward ON public.orders;
CREATE TRIGGER trg_referral_reward
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW
  WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
  EXECUTE FUNCTION public.reward_referral_on_completion();

REVOKE ALL ON FUNCTION public.reward_referral_on_completion() FROM PUBLIC, anon, authenticated;

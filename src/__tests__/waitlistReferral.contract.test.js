/* eslint-env node */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { latestMigrationDefining, normalize, stripComments, readMigration } from './helpers/migrations.js'
import { isInServiceArea, findCity } from '../lib/serviceArea.js'
import { applyReferralCredit, REFERRAL_CREDIT_ILS, PRICING } from '../lib/pricing.js'

// CRITICAL guards for the city waitlist (ADR-045, migration 0136) and the
// invite-a-friend credit (ADR-046, migration 0137). No live DB: the SQL source
// is parsed directly (the full behaviour was exercised against an in-memory
// Postgres when the migrations were written — see DATABASE.md).

const read = (p) => readFileSync(resolve(process.cwd(), p), 'utf8')

// ── Seeded city boundaries ─────────────────────────────────────────────────────
// Parse the service_cities seed so the real polygons are tested, not a copy.
const seedSql = readMigration('0136_service_cities_waitlist.sql')
const SEEDED = [...seedSql.matchAll(/\('([a-z-]+)', '([^']+)', '([^']+)', '(\[\[.*?\]\])'::jsonb, (true|false)/g)]
  .map(m => ({ slug: m[1], name_he: m[2], name_en: m[3], boundary: JSON.parse(m[4]), is_open: m[5] === 'true' }))

describe('service_cities seed (0136)', () => {
  it('seeds Holon open plus the 7 neighbouring cities closed', () => {
    expect(SEEDED.map(c => c.slug).sort()).toEqual(
      ['azor', 'bat-yam', 'bnei-brak', 'givatayim', 'holon', 'ramat-gan', 'rishon-lezion', 'tel-aviv-yafo'],
    )
    expect(SEEDED.filter(c => c.is_open).map(c => c.slug)).toEqual(['holon'])
  })

  it.each([
    ['Holon centre',     32.0167, 34.7795, 'holon'],
    ['Holon, Wolfson',   32.0237, 34.7720, 'holon'],
    ['Bat Yam',          32.0231, 34.7503, 'bat-yam'],
    ['Tel Aviv',         32.0853, 34.7818, 'tel-aviv-yafo'],
    ['Azor',             32.0228, 34.8100, 'azor'],
    ['Rishon LeZion',    31.9730, 34.8066, 'rishon-lezion'],
    ['Ramat Gan',        32.0823, 34.8106, 'ramat-gan'],
    ['Givatayim',        32.0722, 34.8089, 'givatayim'],
    ['Bnei Brak',        32.0807, 34.8338, 'bnei-brak'],
  ])('%s lands in the right city', (_name, lat, lng, slug) => {
    expect(findCity(lat, lng, SEEDED)?.slug).toBe(slug)
  })

  it('books only inside open cities (Holon today), from the seeded list', () => {
    expect(isInServiceArea(32.0167, 34.7795, SEEDED)).toBe(true)
    expect(isInServiceArea(32.0231, 34.7503, SEEDED)).toBe(false)
  })

  it('opening a city in the list is all it takes for the app to accept it', () => {
    const opened = SEEDED.map(c => (c.slug === 'bat-yam' ? { ...c, is_open: true } : c))
    expect(isInServiceArea(32.0231, 34.7503, opened)).toBe(true)
  })

  it('falls back to the embedded Holon boundary when the list is empty or missing', () => {
    expect(isInServiceArea(32.0167, 34.7795, [])).toBe(true)
    expect(isInServiceArea(32.0231, 34.7503, undefined)).toBe(false)
    expect(findCity(32.0167, 34.7795, [])?.slug).toBe('holon')
  })

  it('a place in no known city has no city', () => {
    expect(findCity(29.5577, 34.9519, SEEDED)).toBeNull() // Eilat
  })
})

// ── Waitlist SQL ───────────────────────────────────────────────────────────────

describe('city_waitlist (0136)', () => {
  const sql = normalize(stripComments(seedSql))

  it('has RLS on and NO client write policies (writes go through the RPCs)', () => {
    expect(sql).toContain('alter table public.city_waitlist enable row level security')
    expect(sql).not.toMatch(/on public\.city_waitlist for (insert|update|delete|all)/)
  })

  it('removes rows with the account and keeps one row per user + city', () => {
    expect(sql).toMatch(/user_id uuid not null references public\.profiles\(id\) on delete cascade/)
    expect(sql).toContain('unique (user_id, city_key)')
  })

  it('stores location rounded to ~100 m only', () => {
    expect(sql).toContain('round(p_lat::numeric, 3)')
    expect(sql).toContain('round(p_lng::numeric, 3)')
  })

  it('lets only consumers join, and not for an open city', () => {
    expect(sql).toContain("raise exception 'consumers_only'")
    expect(sql).toContain("raise exception 'city_open'")
  })

  it('admin RPCs are super_admin only', () => {
    for (const fn of ['admin_waitlist_summary', 'admin_set_city_open', 'admin_notify_waitlist']) {
      const { body } = latestMigrationDefining(fn)
      expect(normalize(body), fn).toContain('if not public.is_super_admin() then')
    }
  })

  it('notifies an OPEN city only, once per person', () => {
    const body = normalize(latestMigrationDefining('admin_notify_waitlist').body)
    expect(body).toContain("raise exception 'city_not_open'")
    expect(body).toContain('w.notified_at is null')
    expect(body).toContain('set notified_at = now()')
    expect(body).toContain("'service_area_open'")
  })
})

// ── Referral credit SQL ────────────────────────────────────────────────────────

describe('invite-a-friend credit (0137)', () => {
  const price = normalize(latestMigrationDefining('validate_order_prices').body)

  it('applies a credit only when no other discount did (never stacks)', () => {
    expect(price).toContain('if new.consumer_id is not null and new.discount_amount = 0 then')
  })

  it('caps the credit at the platform fee (washer pay untouched, MULU never below 0)', () => {
    expect(price).toContain('least(v_credit_amt, new.platform_fee, new.total_price)')
    expect(price).toContain('new.platform_fee := new.platform_fee - v_credit_amt')
    expect(price).not.toMatch(/new\.base_price := new\.base_price -/)
  })

  it('ignores any client-supplied credit link', () => {
    expect(price).toContain('new.credit_id := null')
  })

  it('gives a credit back when its order was cancelled or abandoned unpaid', () => {
    expect(price).toContain('c.order_id is null or not public.credit_order_spends(c.order_id)')
    const spends = normalize(latestMigrationDefining('credit_order_spends').body)
    expect(spends).toContain("o.status <> 'cancelled'")
    expect(spends).toContain("not (o.status = 'pending' and o.paid_at is null)")
  })

  it('the price check can reserve credits (SECURITY DEFINER, pinned search_path)', () => {
    expect(price).toMatch(/security definer set search_path = public, pg_temp/)
  })

  it('a bad invite code can never fail a signup', () => {
    const signup = normalize(stripComments(latestMigrationDefining('handle_new_user').body))
    expect(signup).toMatch(/begin perform public\.apply_referral\(new\.id, new\.raw_user_meta_data->>'referral_code'\); exception when others then/)
  })

  it('rewards the inviter on the friend\'s first completed wash only, and never blocks completion', () => {
    const reward = normalize(stripComments(latestMigrationDefining('reward_referral_on_completion').body))
    expect(reward).toContain("r.status = 'joined'")
    expect(reward).toContain("set status = 'rewarded'")
    expect(reward).toContain("'referral_reward'")
    expect(reward).toContain('exception when others then')
    const file = normalize(readMigration('0137_referral_credits.sql'))
    expect(file).toContain("when (new.status = 'completed' and old.status is distinct from 'completed')")
  })

  it('both sides get the same amount the app advertises', () => {
    const file = normalize(readMigration('0137_referral_credits.sql'))
    expect(file).toContain(`values (p_user, ${REFERRAL_CREDIT_ILS}, 'referral_friend', v_ref_id)`)
    expect(file).toContain(`values (v_ref.referrer_id, ${REFERRAL_CREDIT_ILS}, 'referral_inviter', v_ref.id)`)
  })

  it('internal helpers are not callable by clients', () => {
    const file = normalize(readMigration('0137_referral_credits.sql'))
    expect(file).toContain('revoke all on function public.apply_referral(uuid, text) from public, anon, authenticated')
    expect(file).toContain('revoke all on function public.credit_order_spends(uuid) from public, anon, authenticated')
  })
})

// ── Client mirror + push copy ──────────────────────────────────────────────────

describe('client price preview mirrors the server', () => {
  it('takes the credit off, capped at the platform fee', () => {
    expect(applyReferralCredit(100, 25, PRICING.private.platform)).toEqual({ total: 75, discount: 25 })
    expect(applyReferralCredit(120, 50, PRICING.jeep.platform)).toEqual({ total: 80, discount: 40 })
    expect(applyReferralCredit(100, 0, 40)).toEqual({ total: 100, discount: 0 })
  })
})

describe('send-notification knows both new events', () => {
  const fn = read('supabase/functions/send-notification/index.ts')
  it.each(['service_area_open', 'referral_reward'])('%s has a type, Hebrew + English copy and a route', (event) => {
    expect(fn).toContain(`| '${event}'`)
    expect(fn).toMatch(new RegExp(`\\n  ${event}: \\{[\\s\\S]*?en: \\{[\\s\\S]*?he: \\{`))
    expect(fn).toContain(`case '${event}':`)
  })
})

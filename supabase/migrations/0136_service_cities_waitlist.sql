-- 0136_service_cities_waitlist.sql — ADR-045: cities live in the DB + a waitlist
-- for the cities MULU doesn't serve yet.
--
-- 1. service_cities — one row per city with its municipal boundary (OSM admin
--    relation, [lng, lat] ring) and an is_open switch. Until now the only
--    boundary (Holon) was hard-coded in src/lib/serviceArea.js, which ships
--    inside the native apps, so opening a second city would have needed a store
--    release. The app now reads this table (and keeps the embedded Holon ring
--    only as an offline / first-launch fallback). Opening a city = flipping
--    is_open in the admin app (admin_set_city_open). Geofencing stays a
--    client-side UX gate exactly as before (pilot decision; no server check).
--    Seeded: Holon (open) + the 7 neighbouring cities (closed) so an address
--    there is recognised by name on the waitlist card.
--
-- 2. city_waitlist — a consumer outside the open cities taps "notify me": one
--    row per (user, city). city_key is the city's slug for a known city, or the
--    normalised typed name for any other city. Location is stored rounded to
--    3 decimals (~100 m) — enough to see demand clusters, not a home address.
--    Rows go away with the account (ON DELETE CASCADE). No client write
--    policies: every write goes through the SECURITY DEFINER RPCs below.
--
-- 3. RPCs: waitlist_status / waitlist_join / waitlist_leave (consumer),
--    admin_waitlist_summary / admin_set_city_open / admin_notify_waitlist
--    (super_admin). admin_notify_waitlist pushes event 'service_area_open'
--    through the existing notify_send() → send-notification path (no new Edge
--    Function) and stamps notified_at so nobody is told twice.
--
-- No inner BEGIN/COMMIT — the runner wraps this file in one transaction.

-- ── 1. service_cities ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.service_cities (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name_he     text        NOT NULL,
  name_en     text        NOT NULL,
  boundary    jsonb       NOT NULL CHECK (
                jsonb_typeof(boundary) = 'array' AND jsonb_array_length(boundary) >= 4
              ),
  is_open     boolean     NOT NULL DEFAULT false,
  opened_at   timestamptz,
  sort_order  integer     NOT NULL DEFAULT 100,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.service_cities ENABLE ROW LEVEL SECURITY;

-- City names + public municipal boundaries: no PII, readable by everyone (the
-- consumer app needs them before/without any order).
DROP POLICY IF EXISTS "service_cities: read all" ON public.service_cities;
CREATE POLICY "service_cities: read all"
  ON public.service_cities FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON public.service_cities TO anon, authenticated;

-- Holon = the exact ring that was embedded in serviceArea.js (OSM relation
-- 1382460, 146 points). Neighbours: OSM admin relations via Nominatim
-- polygon_geojson (polygon_threshold 0.0002), rounded to 6 decimals.
INSERT INTO public.service_cities (slug, name_he, name_en, boundary, is_open, opened_at, sort_order)
VALUES
  ('holon', 'חולון', 'Holon', '[[34.755286,32.002018],[34.756865,32.001726],[34.759275,32.001371],[34.759228,32.000869],[34.758889,31.998922],[34.758327,31.994988],[34.758495,31.994905],[34.761087,31.993595],[34.761231,31.993122],[34.761749,31.99284],[34.764964,31.99671],[34.769716,31.99462],[34.772429,31.993713],[34.773537,31.993343],[34.77588,31.992458],[34.778314,31.991463],[34.779531,31.990925],[34.781016,31.99075],[34.784156,31.990318],[34.787035,31.989603],[34.790468,31.989165],[34.791082,31.989041],[34.791882,31.988918],[34.792561,31.988762],[34.795082,31.988778],[34.796352,31.988722],[34.796556,31.989173],[34.797213,31.990448],[34.797593,31.991083],[34.798005,31.991537],[34.798588,31.991989],[34.798945,31.993028],[34.798991,31.993829],[34.799276,31.994202],[34.799787,31.995006],[34.799968,31.995957],[34.801382,31.995488],[34.807369,31.994288],[34.809166,31.999414],[34.809652,32.000716],[34.810956,32.004536],[34.811748,32.006605],[34.814765,32.009955],[34.814355,32.010517],[34.81407,32.010904],[34.81403,32.010857],[34.810254,32.016177],[34.809574,32.017035],[34.808138,32.018705],[34.806064,32.020854],[34.805581,32.021473],[34.80533,32.021745],[34.805036,32.022004],[34.804621,32.022304],[34.80389,32.021704],[34.802589,32.022893],[34.801321,32.023957],[34.798979,32.025809],[34.800523,32.02586],[34.800558,32.025891],[34.797666,32.02808],[34.79706,32.028591],[34.795035,32.030158],[34.79287,32.03159],[34.792832,32.031362],[34.791606,32.02654],[34.791341,32.025583],[34.789212,32.021877],[34.785394,32.023227],[34.784926,32.023877],[34.783151,32.026749],[34.782888,32.02704],[34.782679,32.027206],[34.782424,32.027354],[34.781667,32.027671],[34.781074,32.027833],[34.778476,32.028261],[34.776966,32.028468],[34.776148,32.028653],[34.775785,32.02868],[34.774415,32.028894],[34.774269,32.030324],[34.774338,32.030538],[34.776032,32.033737],[34.776546,32.034644],[34.778371,32.037256],[34.778975,32.038188],[34.778843,32.03823],[34.778824,32.038237],[34.778101,32.038671],[34.776674,32.036692],[34.774386,32.032779],[34.772692,32.033487],[34.772683,32.033472],[34.771607,32.033898],[34.770863,32.034226],[34.770242,32.03445],[34.769738,32.034596],[34.769395,32.03486],[34.766116,32.03601],[34.765509,32.036245],[34.76481,32.036391],[34.764515,32.036489],[34.763688,32.036533],[34.762753,32.036605],[34.761657,32.036574],[34.760923,32.036477],[34.759952,32.036474],[34.75978,32.0361],[34.759581,32.035545],[34.75945,32.034841],[34.75941,32.034426],[34.759407,32.033702],[34.759484,32.032929],[34.759625,32.032279],[34.760077,32.030921],[34.760288,32.030073],[34.760364,32.029464],[34.760399,32.028819],[34.760389,32.026524],[34.760434,32.025698],[34.760558,32.024552],[34.760796,32.023104],[34.761598,32.019576],[34.761795,32.018279],[34.761927,32.016521],[34.761943,32.014756],[34.761869,32.011693],[34.76177,32.010272],[34.761649,32.009495],[34.761516,32.008874],[34.761119,32.007443],[34.75766,32.008123],[34.756812,32.005758],[34.756771,32.005725],[34.75651,32.005772],[34.756436,32.005503],[34.755745,32.005639],[34.755761,32.005154],[34.756009,32.005112],[34.755887,32.004603],[34.75582,32.004157],[34.755625,32.003439],[34.755322,32.002628],[34.755463,32.0026],[34.755286,32.002018]]'::jsonb, true, now(), 0),
  -- Bat Yam: OSM relation/1382458, simplified to 38 points
  ('bat-yam', 'בת ים', 'Bat Yam', '[[34.728747,32.004847],[34.733299,32.003548],[34.744875,31.997499],[34.746068,32.001041],[34.747736,32.000154],[34.746414,31.995984],[34.748193,31.99527],[34.74878,31.997038],[34.749785,31.996502],[34.749904,31.996725],[34.758203,31.992491],[34.759275,32.001371],[34.755286,32.002019],[34.756009,32.005112],[34.755761,32.005154],[34.755745,32.005639],[34.756436,32.005503],[34.756812,32.005758],[34.75766,32.008123],[34.761119,32.007443],[34.76177,32.010273],[34.761795,32.018279],[34.760558,32.024552],[34.760288,32.030073],[34.759484,32.032929],[34.755929,32.033503],[34.755268,32.031152],[34.754697,32.031231],[34.754565,32.030751],[34.752856,32.031005],[34.752557,32.030431],[34.750847,32.030599],[34.749869,32.029344],[34.743405,32.033017],[34.742202,32.032971],[34.739131,32.033756],[34.732389,32.014005],[34.728747,32.004847]]'::jsonb, false, NULL, 10),
  -- Tel Aviv-Yafo: OSM relation/1382494, simplified to 150 points
  ('tel-aviv-yafo', 'תל אביב-יפו', 'Tel Aviv-Yafo', '[[34.739131,32.033756],[34.742202,32.032971],[34.743405,32.033017],[34.749869,32.029344],[34.750847,32.030599],[34.752557,32.030431],[34.752856,32.031005],[34.754565,32.030751],[34.754697,32.031231],[34.755268,32.031152],[34.755929,32.033503],[34.759484,32.032929],[34.75945,32.034841],[34.759952,32.036474],[34.762753,32.036605],[34.765509,32.036245],[34.774386,32.032779],[34.778101,32.038671],[34.778824,32.038237],[34.786001,32.046825],[34.78808,32.046759],[34.790555,32.041484],[34.791761,32.040888],[34.796805,32.039728],[34.802537,32.036619],[34.807252,32.034553],[34.808026,32.036791],[34.807643,32.036901],[34.807918,32.03767],[34.808286,32.037506],[34.809749,32.041538],[34.812423,32.040916],[34.813813,32.044601],[34.813242,32.044694],[34.813906,32.047644],[34.81388,32.050315],[34.813003,32.052352],[34.810427,32.05486],[34.811281,32.056569],[34.811796,32.058632],[34.810574,32.058843],[34.810713,32.059708],[34.808056,32.060451],[34.806141,32.061627],[34.805596,32.062166],[34.805877,32.06236],[34.805757,32.062909],[34.804492,32.065628],[34.80386,32.065577],[34.803785,32.066129],[34.80281,32.066047],[34.802506,32.069145],[34.802122,32.069978],[34.802566,32.070456],[34.800599,32.072926],[34.802124,32.076758],[34.801934,32.077714],[34.797859,32.080211],[34.798118,32.080797],[34.800077,32.081194],[34.799535,32.083876],[34.799153,32.084398],[34.801206,32.089636],[34.801785,32.092929],[34.802214,32.093405],[34.804219,32.091007],[34.805886,32.091403],[34.807054,32.091166],[34.806958,32.089776],[34.809324,32.090977],[34.808561,32.094395],[34.808703,32.094101],[34.80974,32.095093],[34.809706,32.096319],[34.812884,32.095743],[34.814457,32.096532],[34.815619,32.098177],[34.818215,32.097794],[34.818644,32.097474],[34.818992,32.09625],[34.81998,32.096287],[34.822621,32.099148],[34.821168,32.101198],[34.822109,32.101812],[34.82419,32.102337],[34.824326,32.102758],[34.823177,32.103153],[34.822957,32.103627],[34.825178,32.10494],[34.828715,32.105837],[34.835873,32.105164],[34.83974,32.106991],[34.841461,32.106907],[34.84225,32.108137],[34.842951,32.108419],[34.845434,32.10763],[34.846656,32.10662],[34.849252,32.107032],[34.852262,32.119401],[34.850316,32.119814],[34.850382,32.120326],[34.848907,32.118705],[34.84855,32.118771],[34.848539,32.119078],[34.846245,32.119661],[34.844279,32.119721],[34.844404,32.12046],[34.842058,32.121483],[34.842004,32.123339],[34.841405,32.123265],[34.841286,32.123869],[34.839946,32.123937],[34.83995,32.125768],[34.836435,32.125875],[34.837307,32.127695],[34.835797,32.127692],[34.835801,32.12812],[34.83341,32.128521],[34.828911,32.128695],[34.828043,32.127841],[34.826181,32.127853],[34.827595,32.130363],[34.819517,32.130676],[34.821776,32.12588],[34.824028,32.123985],[34.823569,32.123271],[34.811164,32.124431],[34.809008,32.128398],[34.807188,32.129733],[34.804469,32.130697],[34.802754,32.130911],[34.799862,32.130526],[34.798322,32.129649],[34.797511,32.128603],[34.795596,32.128702],[34.797017,32.13434],[34.798602,32.137152],[34.801337,32.140883],[34.802436,32.144024],[34.78763,32.146977],[34.775431,32.114155],[34.7715,32.110011],[34.771245,32.103602],[34.76622,32.095138],[34.759114,32.071652],[34.754018,32.060576],[34.748075,32.057707],[34.74077,32.047984],[34.740776,32.038572],[34.739131,32.033756]]'::jsonb, false, NULL, 20),
  -- Rishon LeZion: OSM relation/1382177, simplified to 87 points
  ('rishon-lezion', 'ראשון לציון', 'Rishon LeZion', '[[34.70847,31.953818],[34.71139,31.952975],[34.715521,31.952986],[34.727569,31.944567],[34.747885,31.944666],[34.755496,31.951908],[34.757442,31.948108],[34.760867,31.948728],[34.770512,31.949192],[34.770753,31.948741],[34.77237,31.948476],[34.771129,31.94742],[34.776528,31.946589],[34.776873,31.947342],[34.779008,31.946648],[34.778512,31.945867],[34.78148,31.944445],[34.780211,31.942971],[34.779747,31.941229],[34.78642,31.941196],[34.786304,31.941506],[34.786659,31.941521],[34.792466,31.941455],[34.792467,31.941161],[34.80039,31.941274],[34.800971,31.945246],[34.804995,31.944645],[34.804582,31.941943],[34.818301,31.939967],[34.817693,31.940487],[34.817794,31.940748],[34.819883,31.942952],[34.821218,31.943697],[34.821284,31.944078],[34.822787,31.944245],[34.825523,31.943719],[34.826981,31.943829],[34.830993,31.946365],[34.832806,31.946763],[34.834328,31.946697],[34.836453,31.956231],[34.836626,31.959024],[34.843152,31.960314],[34.849013,31.963354],[34.848381,31.964242],[34.846488,31.96312],[34.845747,31.964187],[34.844972,31.963384],[34.844153,31.963075],[34.841386,31.963867],[34.837666,31.963164],[34.837513,31.964543],[34.83596,31.965015],[34.835625,31.967033],[34.844014,31.969232],[34.840592,31.973439],[34.839542,31.975428],[34.837456,31.977802],[34.827998,31.991953],[34.814765,32.009955],[34.811748,32.006605],[34.807369,31.994288],[34.799968,31.995957],[34.799787,31.995007],[34.798991,31.993829],[34.798588,31.991989],[34.797594,31.991083],[34.796352,31.988722],[34.792561,31.988763],[34.779531,31.990925],[34.764964,31.996711],[34.761749,31.99284],[34.761231,31.993122],[34.761087,31.993595],[34.758495,31.994905],[34.758203,31.992491],[34.749904,31.996725],[34.749785,31.996502],[34.74878,31.997038],[34.748193,31.99527],[34.746414,31.995984],[34.747736,32.000154],[34.746068,32.001041],[34.744875,31.997499],[34.733299,32.003548],[34.728747,32.004847],[34.70847,31.953818]]'::jsonb, false, NULL, 30),
  -- Azor: OSM relation/1382459, simplified to 25 points
  ('azor', 'אזור', 'Azor', '[[34.790584,32.032842],[34.795035,32.030158],[34.800558,32.025891],[34.798979,32.025809],[34.80389,32.021704],[34.804621,32.022304],[34.80533,32.021745],[34.809574,32.017035],[34.814355,32.010517],[34.815999,32.012741],[34.819961,32.016388],[34.825326,32.02334],[34.824488,32.023659],[34.82315,32.022854],[34.819848,32.022074],[34.818318,32.022025],[34.81636,32.022441],[34.815927,32.021887],[34.798873,32.034158],[34.797067,32.032314],[34.79541,32.032936],[34.793876,32.033987],[34.793727,32.033775],[34.79157,32.034489],[34.790584,32.032842]]'::jsonb, false, NULL, 40),
  -- Ramat Gan: OSM relation/1382493, simplified to 119 points
  ('ramat-gan', 'רמת גן', 'Ramat Gan', '[[34.799153,32.084398],[34.799535,32.083876],[34.800077,32.081194],[34.800836,32.081876],[34.801353,32.08158],[34.801366,32.081151],[34.801693,32.081151],[34.801406,32.078924],[34.80504,32.079225],[34.80497,32.079737],[34.808511,32.079955],[34.811351,32.079465],[34.811858,32.079554],[34.812048,32.079941],[34.812554,32.079877],[34.813179,32.078034],[34.820044,32.080509],[34.819594,32.079007],[34.820737,32.078961],[34.820686,32.078255],[34.819381,32.078335],[34.81809,32.071392],[34.816235,32.0666],[34.81498,32.064866],[34.818004,32.063753],[34.819685,32.062461],[34.819352,32.062043],[34.819609,32.061697],[34.819207,32.061474],[34.818799,32.06037],[34.818939,32.059971],[34.818623,32.05976],[34.818786,32.059323],[34.815565,32.058496],[34.811796,32.058632],[34.811281,32.056569],[34.810427,32.05486],[34.812549,32.052949],[34.813842,32.050675],[34.813906,32.047644],[34.813242,32.044694],[34.8179,32.043595],[34.824112,32.039742],[34.826319,32.038845],[34.835725,32.036915],[34.841013,32.036749],[34.845814,32.036093],[34.845883,32.038174],[34.84549,32.038231],[34.845901,32.03954],[34.854595,32.050609],[34.853491,32.051975],[34.851851,32.055095],[34.846695,32.062028],[34.845656,32.06145],[34.841439,32.062349],[34.840829,32.060216],[34.83663,32.061063],[34.837112,32.062229],[34.839295,32.06481],[34.842758,32.06505],[34.845213,32.065611],[34.845521,32.071265],[34.847464,32.070872],[34.847112,32.070154],[34.848189,32.069761],[34.848059,32.069502],[34.850288,32.069344],[34.851197,32.073219],[34.846871,32.075035],[34.846341,32.074134],[34.845449,32.074281],[34.844323,32.072513],[34.843258,32.07283],[34.841026,32.069006],[34.839124,32.069551],[34.839422,32.069992],[34.832877,32.071919],[34.833107,32.074883],[34.832735,32.074903],[34.832341,32.075992],[34.827672,32.075437],[34.827456,32.077065],[34.825058,32.084739],[34.822082,32.084943],[34.822642,32.090914],[34.821429,32.096754],[34.828534,32.098957],[34.827925,32.101271],[34.827648,32.105576],[34.825178,32.10494],[34.823036,32.10373],[34.823001,32.103295],[34.824326,32.102758],[34.824362,32.102505],[34.823553,32.101999],[34.822109,32.101812],[34.821168,32.101198],[34.822621,32.099148],[34.81998,32.096287],[34.818992,32.09625],[34.818644,32.097474],[34.818215,32.097794],[34.815619,32.098177],[34.814457,32.096532],[34.812884,32.095743],[34.809706,32.096319],[34.80974,32.095093],[34.808703,32.094101],[34.808561,32.094395],[34.809324,32.090977],[34.806958,32.089776],[34.807054,32.091166],[34.805886,32.091403],[34.804219,32.091007],[34.802214,32.093405],[34.801785,32.092929],[34.800656,32.087919],[34.799153,32.084398]]'::jsonb, false, NULL, 50),
  -- Givatayim: OSM relation/1382923, simplified to 51 points
  ('givatayim', 'גבעתיים', 'Givatayim', '[[34.797859,32.080211],[34.801934,32.077714],[34.802124,32.076758],[34.800599,32.072926],[34.802566,32.070456],[34.802122,32.069978],[34.802506,32.069145],[34.80281,32.066047],[34.803785,32.066129],[34.80386,32.065577],[34.804492,32.065628],[34.805757,32.062909],[34.805877,32.06236],[34.805596,32.062166],[34.807615,32.060653],[34.810713,32.059708],[34.810574,32.058843],[34.814642,32.058428],[34.818786,32.059323],[34.818623,32.05976],[34.818939,32.059971],[34.818799,32.06037],[34.819207,32.061474],[34.819609,32.061697],[34.819352,32.062043],[34.819685,32.062461],[34.818004,32.063753],[34.81498,32.064866],[34.816235,32.0666],[34.81809,32.071392],[34.819381,32.078335],[34.820686,32.078255],[34.820737,32.078961],[34.819594,32.079007],[34.820044,32.080509],[34.813179,32.078034],[34.812554,32.079877],[34.812048,32.079941],[34.811858,32.079554],[34.811351,32.079465],[34.808511,32.079955],[34.80497,32.079737],[34.80504,32.079225],[34.801406,32.078924],[34.801693,32.081151],[34.801366,32.081151],[34.801353,32.08158],[34.800836,32.081876],[34.800241,32.081234],[34.798118,32.080797],[34.797859,32.080211]]'::jsonb, false, NULL, 60),
  -- Bnei Brak: OSM relation/1382817, simplified to 31 points
  ('bnei-brak', 'בני ברק', 'Bnei Brak', '[[34.821429,32.096754],[34.822642,32.090914],[34.822082,32.084943],[34.825058,32.084739],[34.827456,32.077065],[34.827672,32.075437],[34.832341,32.075992],[34.832735,32.074903],[34.833107,32.074883],[34.832877,32.071919],[34.839422,32.069992],[34.839124,32.069551],[34.841026,32.069006],[34.842938,32.072049],[34.843637,32.074177],[34.845749,32.085252],[34.845867,32.095071],[34.847934,32.10136],[34.84929,32.107023],[34.846656,32.10662],[34.845434,32.10763],[34.842951,32.108419],[34.84225,32.108137],[34.841461,32.106907],[34.83974,32.106991],[34.835873,32.105164],[34.830732,32.105793],[34.827648,32.105576],[34.827925,32.101271],[34.828534,32.098957],[34.821429,32.096754]]'::jsonb, false, NULL, 70)
ON CONFLICT (slug) DO NOTHING;

-- ── 2. city_waitlist ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.city_waitlist (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  city_id     uuid        REFERENCES public.service_cities(id) ON DELETE SET NULL,
  city_key    text        NOT NULL CHECK (char_length(city_key) BETWEEN 2 AND 60),
  city_name   text        NOT NULL CHECK (char_length(city_name) BETWEEN 2 AND 60),
  lat         double precision,
  lng         double precision,
  source      text        NOT NULL CHECK (source IN ('book', 'home')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  notified_at timestamptz,
  UNIQUE (user_id, city_key)
);

CREATE INDEX IF NOT EXISTS city_waitlist_waiting_idx
  ON public.city_waitlist (city_key)
  WHERE notified_at IS NULL;

ALTER TABLE public.city_waitlist ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "city_waitlist: read own" ON public.city_waitlist;
CREATE POLICY "city_waitlist: read own"
  ON public.city_waitlist FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "city_waitlist: super_admin read" ON public.city_waitlist;
CREATE POLICY "city_waitlist: super_admin read"
  ON public.city_waitlist FOR SELECT
  TO authenticated
  USING (public.is_super_admin());

GRANT SELECT ON public.city_waitlist TO authenticated;

-- ── 3. Consumer RPCs ──────────────────────────────────────────────────────────
-- Output columns are named on_list / waiting / list_key (not joined / city_key)
-- so they never collide with table columns inside PL/pgSQL (ON CONFLICT (...)
-- with a same-named OUT parameter raises "column reference is ambiguous").

-- How many people are waiting for a city, and whether the caller is one of them.
CREATE OR REPLACE FUNCTION public.waitlist_status(p_city_key text)
RETURNS TABLE (on_list boolean, waiting integer, list_key text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    EXISTS (
      SELECT 1 FROM public.city_waitlist w
      WHERE w.user_id = auth.uid() AND w.city_key = p_city_key AND w.notified_at IS NULL
    ),
    (SELECT count(*)::int FROM public.city_waitlist w
      WHERE w.city_key = p_city_key AND w.notified_at IS NULL),
    p_city_key;
$$;

CREATE OR REPLACE FUNCTION public.waitlist_join(
  p_city_id   uuid,
  p_city_name text,
  p_lat       double precision,
  p_lng       double precision,
  p_source    text
)
RETURNS TABLE (on_list boolean, waiting integer, list_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_city    public.service_cities%ROWTYPE;
  v_city_id uuid;
  v_key     text;
  v_name    text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_uid AND p.role = 'consumer') THEN
    RAISE EXCEPTION 'consumers_only' USING ERRCODE = '42501';
  END IF;
  IF p_source IS NULL OR p_source NOT IN ('book', 'home') THEN
    RAISE EXCEPTION 'invalid_source' USING ERRCODE = '22023';
  END IF;

  IF p_city_id IS NOT NULL THEN
    SELECT * INTO v_city FROM public.service_cities c WHERE c.id = p_city_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'unknown_city' USING ERRCODE = '22023';
    END IF;
  ELSE
    v_name := regexp_replace(btrim(coalesce(p_city_name, '')), '\s+', ' ', 'g');
    IF char_length(v_name) < 2 OR char_length(v_name) > 60 THEN
      RAISE EXCEPTION 'invalid_city_name' USING ERRCODE = '22023';
    END IF;
    -- A typed name that matches a known city joins that city's list.
    SELECT * INTO v_city FROM public.service_cities c
      WHERE lower(c.name_he) = lower(v_name) OR lower(c.name_en) = lower(v_name) OR c.slug = lower(v_name)
      LIMIT 1;
  END IF;

  IF v_city.id IS NOT NULL THEN
    IF v_city.is_open THEN
      RAISE EXCEPTION 'city_open' USING ERRCODE = '22023';
    END IF;
    v_city_id := v_city.id;
    v_key     := v_city.slug;
    v_name    := v_city.name_he;
  ELSE
    v_key := lower(v_name);
  END IF;

  INSERT INTO public.city_waitlist (user_id, city_id, city_key, city_name, lat, lng, source)
  VALUES (
    v_uid, v_city_id, v_key, v_name,
    CASE WHEN p_lat BETWEEN -90 AND 90    THEN round(p_lat::numeric, 3)::double precision END,
    CASE WHEN p_lng BETWEEN -180 AND 180  THEN round(p_lng::numeric, 3)::double precision END,
    p_source
  )
  ON CONFLICT (user_id, city_key) DO NOTHING;

  RETURN QUERY
    SELECT true,
           (SELECT count(*)::int FROM public.city_waitlist w
             WHERE w.city_key = v_key AND w.notified_at IS NULL),
           v_key;
END;
$$;

CREATE OR REPLACE FUNCTION public.waitlist_leave(p_city_key text)
RETURNS TABLE (on_list boolean, waiting integer, list_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.city_waitlist w
    WHERE w.user_id = v_uid AND w.city_key = p_city_key AND w.notified_at IS NULL;
  RETURN QUERY
    SELECT false,
           (SELECT count(*)::int FROM public.city_waitlist w
             WHERE w.city_key = p_city_key AND w.notified_at IS NULL),
           p_city_key;
END;
$$;

-- ── 4. Admin RPCs (super_admin only) ──────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.admin_waitlist_summary()
RETURNS TABLE (
  list_key       text,
  city_id        uuid,
  city_name      text,
  city_is_open   boolean,
  waiting        integer,
  joined_7d      integer,
  notified       integer,
  last_joined_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT w.city_key,
           c.id,
           COALESCE(c.name_he, min(w.city_name)),
           c.is_open,
           (count(*) FILTER (WHERE w.notified_at IS NULL))::int,
           (count(*) FILTER (WHERE w.notified_at IS NULL
                               AND w.created_at > now() - interval '7 days'))::int,
           (count(*) FILTER (WHERE w.notified_at IS NOT NULL))::int,
           max(w.created_at)
    FROM public.city_waitlist w
    LEFT JOIN public.service_cities c ON c.slug = w.city_key
    GROUP BY w.city_key, c.id, c.name_he, c.is_open
    ORDER BY 5 DESC, 8 DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_city_open(p_city_id uuid, p_open boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE public.service_cities
     SET is_open    = p_open,
         opened_at  = CASE WHEN p_open THEN COALESCE(opened_at, now()) ELSE NULL END,
         updated_at = now()
   WHERE id = p_city_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_city' USING ERRCODE = '22023';
  END IF;
END;
$$;

-- Push everyone still waiting for an OPEN city, once. notify_send() queues an
-- async pg_net call per user (non-blocking; failures are logged, not raised).
CREATE OR REPLACE FUNCTION public.admin_notify_waitlist(p_city_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_city  public.service_cities%ROWTYPE;
  v_row   record;
  v_count integer := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_city FROM public.service_cities c WHERE c.id = p_city_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'unknown_city' USING ERRCODE = '22023';
  END IF;
  IF NOT v_city.is_open THEN
    RAISE EXCEPTION 'city_not_open' USING ERRCODE = '22023';
  END IF;

  FOR v_row IN
    SELECT w.id, w.user_id FROM public.city_waitlist w
     WHERE w.city_key = v_city.slug AND w.notified_at IS NULL
     FOR UPDATE
  LOOP
    PERFORM public.notify_send(
      v_row.user_id,
      'service_area_open',
      jsonb_build_object('city_he', v_city.name_he, 'city_en', v_city.name_en, 'route', '/book')
    );
    UPDATE public.city_waitlist SET notified_at = now() WHERE id = v_row.id;
    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- ── 5. Grants ─────────────────────────────────────────────────────────────────

REVOKE ALL ON FUNCTION public.waitlist_status(text)                                         FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.waitlist_join(uuid, text, double precision, double precision, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.waitlist_leave(text)                                          FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_waitlist_summary()                                      FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_city_open(uuid, boolean)                            FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_notify_waitlist(uuid)                                   FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.waitlist_status(text)                                         TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_join(uuid, text, double precision, double precision, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.waitlist_leave(text)                                          TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_waitlist_summary()                                      TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_city_open(uuid, boolean)                            TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_notify_waitlist(uuid)                                   TO authenticated;

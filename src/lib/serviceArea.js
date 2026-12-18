// Service-area geofence.
//
// MULU takes orders only inside the cities it serves. Since ADR-045 the list of
// cities (with boundaries + an is_open switch) lives in the service_cities
// table, read by useServiceCities(); opening a city is a switch in the admin
// app, no app release. This is enforced client-side at booking time (see
// consumer/Order.jsx); there is no server check, so it is a UX gate, not a
// security boundary.
//
// HOLON_BOUNDARY is the offline / first-launch fallback (the same ring is seeded
// into service_cities by migration 0136). Holon's administrative boundary from OpenStreetMap
// (relation 1382460), as [lng, lat] pairs — GeoJSON ring order. Pulled via
// Nominatim polygon_geojson and rounded to ~0.1 m. Following the real municipal
// line (rather than a bounding box) keeps neighbouring Bat Yam / Tel Aviv / Azor
// out of the service area.

// prettier-ignore
const HOLON_BOUNDARY = [
  [34.755286,32.002018],
  [34.756865,32.001726],
  [34.759275,32.001371],
  [34.759228,32.000869],
  [34.758889,31.998922],
  [34.758327,31.994988],
  [34.758495,31.994905],
  [34.761087,31.993595],
  [34.761231,31.993122],
  [34.761749,31.99284],
  [34.764964,31.99671],
  [34.769716,31.99462],
  [34.772429,31.993713],
  [34.773537,31.993343],
  [34.77588,31.992458],
  [34.778314,31.991463],
  [34.779531,31.990925],
  [34.781016,31.99075],
  [34.784156,31.990318],
  [34.787035,31.989603],
  [34.790468,31.989165],
  [34.791082,31.989041],
  [34.791882,31.988918],
  [34.792561,31.988762],
  [34.795082,31.988778],
  [34.796352,31.988722],
  [34.796556,31.989173],
  [34.797213,31.990448],
  [34.797593,31.991083],
  [34.798005,31.991537],
  [34.798588,31.991989],
  [34.798945,31.993028],
  [34.798991,31.993829],
  [34.799276,31.994202],
  [34.799787,31.995006],
  [34.799968,31.995957],
  [34.801382,31.995488],
  [34.807369,31.994288],
  [34.809166,31.999414],
  [34.809652,32.000716],
  [34.810956,32.004536],
  [34.811748,32.006605],
  [34.814765,32.009955],
  [34.814355,32.010517],
  [34.81407,32.010904],
  [34.81403,32.010857],
  [34.810254,32.016177],
  [34.809574,32.017035],
  [34.808138,32.018705],
  [34.806064,32.020854],
  [34.805581,32.021473],
  [34.80533,32.021745],
  [34.805036,32.022004],
  [34.804621,32.022304],
  [34.80389,32.021704],
  [34.802589,32.022893],
  [34.801321,32.023957],
  [34.798979,32.025809],
  [34.800523,32.02586],
  [34.800558,32.025891],
  [34.797666,32.02808],
  [34.79706,32.028591],
  [34.795035,32.030158],
  [34.79287,32.03159],
  [34.792832,32.031362],
  [34.791606,32.02654],
  [34.791341,32.025583],
  [34.789212,32.021877],
  [34.785394,32.023227],
  [34.784926,32.023877],
  [34.783151,32.026749],
  [34.782888,32.02704],
  [34.782679,32.027206],
  [34.782424,32.027354],
  [34.781667,32.027671],
  [34.781074,32.027833],
  [34.778476,32.028261],
  [34.776966,32.028468],
  [34.776148,32.028653],
  [34.775785,32.02868],
  [34.774415,32.028894],
  [34.774269,32.030324],
  [34.774338,32.030538],
  [34.776032,32.033737],
  [34.776546,32.034644],
  [34.778371,32.037256],
  [34.778975,32.038188],
  [34.778843,32.03823],
  [34.778824,32.038237],
  [34.778101,32.038671],
  [34.776674,32.036692],
  [34.774386,32.032779],
  [34.772692,32.033487],
  [34.772683,32.033472],
  [34.771607,32.033898],
  [34.770863,32.034226],
  [34.770242,32.03445],
  [34.769738,32.034596],
  [34.769395,32.03486],
  [34.766116,32.03601],
  [34.765509,32.036245],
  [34.76481,32.036391],
  [34.764515,32.036489],
  [34.763688,32.036533],
  [34.762753,32.036605],
  [34.761657,32.036574],
  [34.760923,32.036477],
  [34.759952,32.036474],
  [34.75978,32.0361],
  [34.759581,32.035545],
  [34.75945,32.034841],
  [34.75941,32.034426],
  [34.759407,32.033702],
  [34.759484,32.032929],
  [34.759625,32.032279],
  [34.760077,32.030921],
  [34.760288,32.030073],
  [34.760364,32.029464],
  [34.760399,32.028819],
  [34.760389,32.026524],
  [34.760434,32.025698],
  [34.760558,32.024552],
  [34.760796,32.023104],
  [34.761598,32.019576],
  [34.761795,32.018279],
  [34.761927,32.016521],
  [34.761943,32.014756],
  [34.761869,32.011693],
  [34.76177,32.010272],
  [34.761649,32.009495],
  [34.761516,32.008874],
  [34.761119,32.007443],
  [34.75766,32.008123],
  [34.756812,32.005758],
  [34.756771,32.005725],
  [34.75651,32.005772],
  [34.756436,32.005503],
  [34.755745,32.005639],
  [34.755761,32.005154],
  [34.756009,32.005112],
  [34.755887,32.004603],
  [34.75582,32.004157],
  [34.755625,32.003439],
  [34.755322,32.002628],
  [34.755463,32.0026],
  [34.755286,32.002018],
]

// Axis-aligned bounding box of a [lng, lat] ring — a cheap reject before the
// full ray-cast.
function bboxOf(ring) {
  return ring.reduce(
    (b, [lng, lat]) => ({
      minLng: Math.min(b.minLng, lng), maxLng: Math.max(b.maxLng, lng),
      minLat: Math.min(b.minLat, lat), maxLat: Math.max(b.maxLat, lat),
    }),
    { minLng: Infinity, maxLng: -Infinity, minLat: Infinity, maxLat: -Infinity },
  )
}

// Ray-casting point-in-polygon. (lat, lng) order in, [lng, lat] ring.
function pointInRing(lat, lng, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1]
    const xj = ring[j][0], yj = ring[j][1]
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

const bboxCache = new WeakMap()
function inRing(lat, lng, ring) {
  if (!Array.isArray(ring) || ring.length < 4) return false
  let b = bboxCache.get(ring)
  if (!b) { b = bboxOf(ring); bboxCache.set(ring, b) }
  if (lng < b.minLng || lng > b.maxLng || lat < b.minLat || lat > b.maxLat) return false
  return pointInRing(lat, lng, ring)
}

function badCoord(lat, lng) {
  return lat == null || lng == null || Number.isNaN(lat) || Number.isNaN(lng)
}

// Fallback when the city list hasn't loaded (first launch offline): exactly the
// pilot behaviour, Holon only.
export const FALLBACK_CITIES = [
  { id: null, slug: 'holon', name_he: 'חולון', name_en: 'Holon', is_open: true, boundary: HOLON_BOUNDARY },
]

/**
 * True when the coordinate is inside a city MULU serves.
 * `cities` = rows from the service_cities table (ADR-045); omitted or empty →
 * the embedded Holon boundary. Returns false for null/NaN input (no location =
 * not bookable).
 */
export function isInServiceArea(lat, lng, cities) {
  if (badCoord(lat, lng)) return false
  const list = Array.isArray(cities) && cities.length ? cities : FALLBACK_CITIES
  return list.some(c => c.is_open && inRing(lat, lng, c.boundary))
}

/**
 * The city (open or not) whose boundary contains the coordinate, or null.
 * Used to name the city on the waitlist card ("we're not in Bat Yam yet").
 */
export function findCity(lat, lng, cities) {
  if (badCoord(lat, lng)) return null
  const list = Array.isArray(cities) && cities.length ? cities : FALLBACK_CITIES
  return list.find(c => inRing(lat, lng, c.boundary)) ?? null
}

// The first city we served. Kept as a constant for copy that names the pilot.
export const SERVICE_AREA_CITY = 'Holon'

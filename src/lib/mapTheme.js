// Pure theme→map mapping helpers. Kept here (not inside WorkerMap.jsx) so they
// are unit-testable without Leaflet, which cannot render in jsdom.

const CARTO_ATTR =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'

// CARTO raster basemaps need an API key since 25 Sep 2026. Without one, every
// tile comes back as an "API KEY REQUIRED" placeholder image (HTTP 200, cached
// 30 days immutable, so it looks like the map "works" but shows no streets).
// Free key (commercial use up to 1M requests/month): carto.com/basemaps/apikey.
// Vite inlines it at build time like the other VITE_* vars, so it must be set
// in .env (Android builds), the Vercel project env (web/PWA) AND the Codemagic
// `mulu_env` group (iOS). The key ships in the client bundle; it is public by
// design, and CARTO's dashboard restrictions are what limit quota abuse.
const CARTO_KEY = import.meta.env.VITE_CARTO_BASEMAPS_KEY || ''

export function mapTiles(isDark, key = CARTO_KEY) {
  const style = isDark ? 'dark_all' : 'light_all'
  const query = key ? `?key=${encodeURIComponent(key)}` : ''
  return {
    url: `https://basemaps.cartocdn.com/rastertiles/${style}/{z}/{x}/{y}{r}.png${query}`,
    attribution: CARTO_ATTR,
    // CARTO's documented Leaflet setup: real tiles to z18, Leaflet upscales
    // them for z19-20 (fewer requests against the monthly quota).
    maxNativeZoom: 18,
    maxZoom: 20,
  }
}

// Route polyline + accents: brand green (primary-500) pops on dark tiles but
// washes out on pale light tiles — use primary-600 there for contrast. Keep dashArray
// identical (handled at the call site).
export function routeColor(isDark) {
  return isDark ? '#2FC46C' : '#1DA85A'
}

// Class hook applied to the Leaflet container so marker CSS can adapt per theme.
export function mapThemeClass(isDark) {
  return isDark ? 'map-dark' : 'map-light'
}

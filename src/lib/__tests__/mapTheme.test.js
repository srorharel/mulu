import { describe, it, expect } from 'vitest'
import { mapTiles, routeColor, mapThemeClass } from '../mapTheme'

describe('mapTheme', () => {
  it('uses dark_all tiles in dark mode', () => {
    expect(mapTiles(true).url).toContain('/dark_all/')
  })
  it('uses light_all tiles in light mode', () => {
    expect(mapTiles(false).url).toContain('/light_all/')
  })
  it('keeps CARTO attribution + zoom limits on both themes', () => {
    for (const d of [true, false]) {
      expect(mapTiles(d).attribution).toMatch(/CARTO/)
      expect(mapTiles(d).attribution).toMatch(/OpenStreetMap/)
      expect(mapTiles(d).maxNativeZoom).toBe(18)
      expect(mapTiles(d).maxZoom).toBe(20)
    }
  })

  // CARTO serves an "API KEY REQUIRED" placeholder for every keyless raster
  // tile since Sep 2026 — the reported "map not working on iPhone + Samsung".
  it('sends the CARTO key as ?key= on the documented rastertiles URL', () => {
    for (const d of [true, false]) {
      const { url } = mapTiles(d, 'abc123')
      expect(url).toMatch(/^https:\/\/basemaps\.cartocdn\.com\/rastertiles\/(light|dark)_all\/\{z\}\/\{x\}\/\{y\}\{r\}\.png\?key=abc123$/)
    }
  })
  it('URL-encodes the key', () => {
    expect(mapTiles(false, 'a+b/c').url).toContain('?key=a%2Bb%2Fc')
  })
  it('omits the query entirely when no key is configured', () => {
    expect(mapTiles(false, '').url).not.toContain('?')
  })

  it('route color pops per theme (mint on dark, deep green on light)', () => {
    expect(routeColor(true)).toBe('#7DD9A2')
    expect(routeColor(false)).toBe('#26B55F')
  })
  it('emits a theme class hook for marker CSS', () => {
    expect(mapThemeClass(true)).toBe('map-dark')
    expect(mapThemeClass(false)).toBe('map-light')
  })
})

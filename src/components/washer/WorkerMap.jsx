import { useEffect, useMemo, useRef, useState } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './WasherMarker.css'
import { washerLiveIcon } from '../map/washerLiveIcon.js'
import { useTheme } from '../../hooks/useTheme.js'
import { mapTiles, routeColor, mapThemeClass } from '../../lib/mapTheme.js'

const DEFAULT_CENTER   = [31.7683, 35.2137] // Jerusalem fallback
const FOLLOW_ZOOM      = 16
const FOLLOW_DIST_M    = 20  // min metres of movement before panning

// ── OSRM routing ──────────────────────────────────────────────────────────────

const OSRM_BASE            = 'https://router.project-osrm.org/route/v1/driving'
const ROUTE_REFETCH_DIST_M = 100
const ROUTE_DEBOUNCE_MS    = 500
const ROUTE_TIMEOUT_MS     = 5000

// Defensive guard — Leaflet throws synchronously on undefined/NaN coords
function validCoord(lat, lng) {
  return (
    typeof lat === 'number' && typeof lng === 'number' &&
    !Number.isNaN(lat) && !Number.isNaN(lng)
  )
}

function haversineM(p1, p2) {
  const R    = 6371000
  const dLat = (p2.lat - p1.lat) * Math.PI / 180
  const dLng = (p2.lng - p1.lng) * Math.PI / 180
  const a    =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(p1.lat * Math.PI / 180) * Math.cos(p2.lat * Math.PI / 180) *
    Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

// Returns [[lat,lng], ...] route from OSRM, or null on failure (→ straight-line fallback).
// Re-fetches when activeJob changes (immediate) or washerPosition moves >100m (debounced).
function useOsrmRoute(washerPosition, activeJob) {
  const [routeCoords, setRouteCoords] = useState(null)
  const lastFetchPos  = useRef(null)
  const debounceTimer = useRef(null)
  const abortCtrl     = useRef(null)
  const activeJobRef  = useRef(activeJob)
  const positionRef   = useRef(washerPosition)

  useEffect(() => { activeJobRef.current = activeJob    })
  useEffect(() => { positionRef.current  = washerPosition })

  function fetchRoute(from, job) {
    if (!from || !job) return
    if (!validCoord(from.lat, from.lng) || !validCoord(job.lat, job.lng)) return
    abortCtrl.current?.abort()
    const ctrl = new AbortController()
    abortCtrl.current = ctrl
    const tid  = setTimeout(() => ctrl.abort(), ROUTE_TIMEOUT_MS)
    const url  = `${OSRM_BASE}/${from.lng},${from.lat};${job.lng},${job.lat}?overview=full&geometries=geojson`
    fetch(url, { signal: ctrl.signal })
      .then(r => { clearTimeout(tid); if (!r.ok) throw new Error(); return r.json() })
      .then(data => {
        const coords = data?.routes?.[0]?.geometry?.coordinates
        if (!coords?.length) throw new Error()
        setRouteCoords(coords.map(([lng, lat]) => [lat, lng]))
        lastFetchPos.current = from
      })
      .catch(() => { clearTimeout(tid); setRouteCoords(null) })
  }

  useEffect(() => {
    clearTimeout(debounceTimer.current)
    abortCtrl.current?.abort()
    lastFetchPos.current = null
    setRouteCoords(null)
    if (activeJob && washerPosition) fetchRoute(washerPosition, activeJob)
  }, [activeJob?.lat, activeJob?.lng]) // eslint-disable-line

  useEffect(() => {
    if (!washerPosition || !activeJobRef.current) return
    if (!validCoord(washerPosition.lat, washerPosition.lng)) return
    if (!validCoord(activeJobRef.current.lat, activeJobRef.current.lng)) return
    const dist = lastFetchPos.current
      ? haversineM(lastFetchPos.current, washerPosition)
      : Infinity
    if (dist < ROUTE_REFETCH_DIST_M) return
    clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(
      () => fetchRoute(positionRef.current, activeJobRef.current),
      ROUTE_DEBOUNCE_MS
    )
    return () => clearTimeout(debounceTimer.current)
  }, [washerPosition?.lat, washerPosition?.lng]) // eslint-disable-line

  return routeCoords
}

// ── Pre-built icons (created once, outside render cycle) ─────────────────────

// The washer's own position: the animated MULU washer pin (same as the
// customer's tracking map). `washer-marker-icon` adds the 1s GPS glide.
const washerIcon = washerLiveIcon('washer-marker-icon')

const jobPinIcon = L.divIcon({
  html:       '<div class="job-pin-dot"></div>',
  iconSize:   [12, 12],
  iconAnchor: [6, 6],
  className:  'job-pin-icon',
})

// Payout pill pin ("₪50"): every job pays this washer the same tier rate, so one
// icon serves every pin. Built only when the caller passes a numeric payout.
function payoutPinIcon(payout) {
  return L.divIcon({
    html:       `<div class="job-pin-pill" dir="ltr">₪${Math.round(Number(payout))}</div>`,
    iconSize:   [52, 28],
    iconAnchor: [26, 14],
    className:  'job-pin-icon',
  })
}

// ── Captures the Leaflet map instance into a ref so siblings can call map APIs ─
function MapCapture({ mapRef }) {
  const map = useMap()
  useEffect(() => { mapRef.current = map }, [map]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

// ── Imperative washer marker (smooth GPS animation via CSS transition) ─────────
function WasherMarkerLayer({ position }) {
  const map       = useMap()
  const markerRef = useRef(null)

  useEffect(() => {
    if (!position || !validCoord(position.lat, position.lng)) return
    if (!markerRef.current) {
      // Below the job pins: the pin art is 72×92, so a nearby job's payout
      // pill must draw over it, never hide behind it. Non-interactive, so
      // taps pass through to the pins either way.
      markerRef.current = L.marker([position.lat, position.lng], {
        icon: washerIcon,
        zIndexOffset: -1000,
        interactive: false,
      }).addTo(map)
    } else {
      markerRef.current.setLatLng([position.lat, position.lng])
    }
  }, [position?.lat, position?.lng]) // eslint-disable-line

  useEffect(() => {
    return () => {
      if (markerRef.current) {
        markerRef.current.remove()
        markerRef.current = null
      }
    }
  }, [])

  return null
}

// ── Auto-fit camera when activeJob changes (not on every GPS tick) ─────────────
function AutoFitLayer({ washerPosition, activeJob }) {
  const map = useMap()
  // Fit once per job — but the first GPS fix may land AFTER the job coords
  // (cold start with an active job), so the effect also watches the position
  // and the ref guards against refitting on every subsequent GPS tick.
  const fittedKeyRef = useRef(null)

  useEffect(() => {
    if (!activeJob) { fittedKeyRef.current = null; return }
    if (!washerPosition) return
    if (!validCoord(washerPosition.lat, washerPosition.lng)) return
    if (!validCoord(activeJob.lat, activeJob.lng)) return
    const key = `${activeJob.lat},${activeJob.lng}`
    if (fittedKeyRef.current === key) return
    fittedKeyRef.current = key
    const bounds = L.latLngBounds(
      [washerPosition.lat, washerPosition.lng],
      [activeJob.lat,      activeJob.lng],
    )
    // The washer pin stands ~92px tall above its tip → extra top room.
    map.fitBounds(bounds, { paddingTopLeft: [80, 110], paddingBottomRight: [80, 80], animate: true, duration: 0.8 })
  }, [activeJob?.lat, activeJob?.lng, washerPosition?.lat, washerPosition?.lng]) // eslint-disable-line

  return null
}

// ── Camera follow + manual-pan pause ──────────────────────────────────────────
function FollowLayer({ washerPosition, activeJob, followPaused, setFollowPaused }) {
  const map = useMap()
  const initializedRef  = useRef(false)
  const activeJobRef    = useRef(activeJob)
  const followPausedRef = useRef(followPaused)

  useEffect(() => { activeJobRef.current    = activeJob    })
  useEffect(() => { followPausedRef.current = followPaused })

  useEffect(() => {
    if (!washerPosition || initializedRef.current || activeJobRef.current) return
    if (!validCoord(washerPosition.lat, washerPosition.lng)) return
    initializedRef.current = true
    map.setView([washerPosition.lat, washerPosition.lng], FOLLOW_ZOOM, { animate: false })
  }, [washerPosition?.lat, washerPosition?.lng]) // eslint-disable-line

  useEffect(() => {
    if (!washerPosition || activeJobRef.current || followPausedRef.current) return
    if (!validCoord(washerPosition.lat, washerPosition.lng)) return
    const dist = haversineM(map.getCenter(), washerPosition)
    if (dist > FOLLOW_DIST_M) {
      map.panTo([washerPosition.lat, washerPosition.lng], { animate: true, duration: 0.8 })
    }
  }, [washerPosition?.lat, washerPosition?.lng]) // eslint-disable-line

  useEffect(() => {
    const pause = () => setFollowPaused(true)
    map.on('dragstart', pause)
    map.on('zoomstart', pause)
    return () => {
      map.off('dragstart', pause)
      map.off('zoomstart', pause)
    }
  }, [map, setFollowPaused])

  return null
}

// ── WorkerMap ──────────────────────────────────────────────────────────────────
// Props:
//   washerPosition  { lat, lng } | null
//   jobs            array from useNearbyJobs
//   activeJob       { lat, lng, id } | null
//   onJobPinTap     (jobId) => void
//   recenterRef     ref the parent calls to recenter the map (the FAB lives in
//                   Dashboard now, so it can track the JobDrawer's height)
export default function WorkerMap({ washerPosition, jobs, activeJob, onJobPinTap, recenterRef, payout = null }) {
  const { isDark } = useTheme()
  const pinIcon = useMemo(
    () => (Number.isFinite(Number(payout)) && payout != null ? payoutPinIcon(payout) : jobPinIcon),
    [payout],
  )
  const [followPaused, setFollowPaused] = useState(false)
  const mapRef = useRef(null)

  const tiles = mapTiles(isDark)

  useEffect(() => {
    if (!activeJob) setFollowPaused(false)
  }, [activeJob])

  const washerCoordsValid = validCoord(washerPosition?.lat, washerPosition?.lng)
  const activeCoordsValid = validCoord(activeJob?.lat, activeJob?.lng)

  const initialCenter = washerPosition && washerCoordsValid
    ? [washerPosition.lat, washerPosition.lng]
    : DEFAULT_CENTER

  const routeCoords = useOsrmRoute(washerPosition, activeJob)

  function handleRecenter() {
    if (!mapRef.current || !washerPosition || !washerCoordsValid) return
    mapRef.current.setView(
      [washerPosition.lat, washerPosition.lng],
      FOLLOW_ZOOM,
      { animate: true, duration: 0.5 },
    )
    setFollowPaused(false)
  }

  // Expose the (same) recenter handler to the Dashboard-owned FAB. No dep array:
  // re-assign each render so the closure keeps the latest washerPosition.
  useEffect(() => {
    if (recenterRef) recenterRef.current = handleRecenter
    return () => { if (recenterRef) recenterRef.current = null }
  })

  return (
    <div dir="ltr" className={`absolute inset-0 isolate ${mapThemeClass(isDark)}`}>
      <MapContainer
        center={initialCenter}
        zoom={FOLLOW_ZOOM}
        zoomControl={false}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={false}
      >
        {/* key on URL → Leaflet re-mounts the TileLayer when theme flips */}
        <TileLayer
          key={tiles.url}
          url={tiles.url}
          attribution={tiles.attribution}
          maxNativeZoom={tiles.maxNativeZoom}
          maxZoom={tiles.maxZoom}
        />

        <MapCapture mapRef={mapRef} />
        <WasherMarkerLayer position={washerPosition} />
        <AutoFitLayer washerPosition={washerPosition} activeJob={activeJob} />
        <FollowLayer
          washerPosition={washerPosition}
          activeJob={activeJob}
          followPaused={followPaused}
          setFollowPaused={setFollowPaused}
        />

        {/* Road polyline — only when both endpoints have valid coords */}
        {washerCoordsValid && activeCoordsValid && (
          <Polyline
            positions={
              routeCoords ?? [
                [washerPosition.lat, washerPosition.lng],
                [activeJob.lat,      activeJob.lng],
              ]
            }
            color={routeColor(isDark)}
            weight={3}
            opacity={0.85}
            dashArray="6 8"
          />
        )}

        {/* Job pins — skip any pin with missing or invalid coords */}
        {jobs.map(job => {
          if (!validCoord(job.lat, job.lng)) return null
          return (
            <Marker
              key={job.id}
              position={[job.lat, job.lng]}
              icon={pinIcon}
              eventHandlers={{ click: () => onJobPinTap(job.id) }}
            />
          )
        })}
      </MapContainer>
      {/* Recenter FAB now lives in Dashboard (RecenterButton) so it can track the
          JobDrawer's height; it drives the map via the recenterRef handler above. */}
    </div>
  )
}

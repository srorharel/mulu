import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase.js'

// The cities MULU knows about (ADR-045, migration 0136): boundary + is_open.
// Opening a city in the admin app flips is_open, so the app must read this list
// instead of a boundary baked into the bundle.
//
// Read-through cache: the last good list is kept in memory for the session and
// in localStorage so a cold start without reception (washers underground,
// consumers in a car park) still geofences correctly. If nothing has ever
// loaded, callers get [] and serviceArea.js falls back to the embedded Holon
// boundary — exactly the pilot behaviour.

const STORAGE_KEY = 'mulu_service_cities_v1'
const COLUMNS = 'id, slug, name_he, name_en, is_open, boundary, sort_order'

let memo = null
let inflight = null

function readStored() {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    return Array.isArray(v) && v.length ? v : null
  } catch {
    return null
  }
}

function load() {
  if (inflight) return inflight
  inflight = Promise.resolve()
    .then(() => supabase.from('service_cities').select(COLUMNS).order('sort_order'))
    .then(({ data, error } = {}) => {
      if (!error && Array.isArray(data) && data.length) {
        memo = data
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)) } catch { /* storage full */ }
      }
      return memo
    })
    .catch(() => memo)
    .finally(() => { inflight = null })
  return inflight
}

export function useServiceCities() {
  const [cities, setCities] = useState(() => memo ?? readStored() ?? [])

  useEffect(() => {
    let active = true
    load().then(list => { if (active && list) setCities(list) })
    return () => { active = false }
  }, [])

  return cities
}

// Tests only.
export function resetServiceCitiesCache() {
  memo = null
  inflight = null
}

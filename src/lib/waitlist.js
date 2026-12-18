import { supabase } from './supabase.js'

// Client for the city waitlist RPCs (ADR-045, migration 0136). Every call
// returns { onList, waiting, listKey } — the same shape the RPCs return.

function shape(data) {
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  return { onList: !!row.on_list, waiting: Number(row.waiting) || 0, listKey: row.list_key }
}

// The list a city's waiters share: a known city's slug, otherwise the typed
// name normalised the same way the server does (trim, collapse spaces, lower).
export function waitlistKey(city, typedName) {
  if (city?.slug) return city.slug
  const name = (typedName ?? '').trim().replace(/\s+/g, ' ')
  return name.length >= 2 ? name.toLowerCase() : null
}

export async function getWaitlistStatus(listKey) {
  const { data, error } = await supabase.rpc('waitlist_status', { p_city_key: listKey })
  if (error) throw error
  return shape(data)
}

export async function joinWaitlist({ cityId = null, cityName = null, lat = null, lng = null, source }) {
  const { data, error } = await supabase.rpc('waitlist_join', {
    p_city_id:   cityId,
    p_city_name: cityId ? null : cityName,
    p_lat:       lat,
    p_lng:       lng,
    p_source:    source,
  })
  if (error) throw error
  return shape(data)
}

export async function leaveWaitlist(listKey) {
  const { data, error } = await supabase.rpc('waitlist_leave', { p_city_key: listKey })
  if (error) throw error
  return shape(data)
}

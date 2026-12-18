import { useCallback, useEffect, useState } from 'react'
import { getReferralSummary } from '../lib/referral.js'

// The caller's invite code, invite counts and unspent ₪25 credits (ADR-046).
// Best-effort: any failure (offline, RPC missing on an old DB) yields
// summary=null, which every caller treats as "no credit, nothing to show".
export function useReferralSummary(userId) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(!!userId)

  const refresh = useCallback(async () => {
    if (!userId) { setSummary(null); setLoading(false); return null }
    setLoading(true)
    let next = null
    try {
      next = await getReferralSummary()
    } catch {
      next = null
    }
    setSummary(next)
    setLoading(false)
    return next
  }, [userId])

  useEffect(() => {
    let active = true
    if (!userId) { setSummary(null); setLoading(false); return undefined }
    setLoading(true)
    getReferralSummary()
      .then(s => { if (active) setSummary(s) })
      .catch(() => { if (active) setSummary(null) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [userId])

  return { summary, loading, refresh }
}

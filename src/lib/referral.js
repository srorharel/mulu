import { supabase } from './supabase.js'

// Invite-a-friend client (ADR-046, migration 0137). The share link is a page on
// the marketing site that shows the inviter's first name and the code; the
// friend enters the code at signup (no deep links yet).

export const INVITE_BASE_URL = 'https://muluwash.com/r/'

export function inviteLink(code) {
  return `${INVITE_BASE_URL}${code}`
}

// Same normalisation as public.normalize_referral_code(): letters/digits only,
// upper case, so "dana-7k" and "DANA7K" are the same code.
export function normalizeCode(value) {
  return (value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export const CODE_LENGTH = 6

export async function getMyReferralCode() {
  const { data, error } = await supabase.rpc('get_my_referral_code')
  if (error) throw error
  return data
}

export async function getReferralSummary() {
  const { data, error } = await supabase.rpc('my_referral_summary')
  if (error) throw error
  const row = Array.isArray(data) ? data[0] : data
  if (!row) return null
  return {
    code:            row.code ?? null,
    invited:         Number(row.invited) || 0,
    rewarded:        Number(row.rewarded) || 0,
    creditAvailable: Number(row.credit_available) || 0,
    nextCredit:      Number(row.next_credit) || 0,
    referredBy:      row.referred_by ?? null,
    canRedeem:       !!row.can_redeem,
  }
}

// The inviter's first name for a code, or null when the code is unknown.
export async function lookupReferralCode(code) {
  const clean = normalizeCode(code)
  if (clean.length !== CODE_LENGTH) return null
  const { data, error } = await supabase.rpc('referral_code_info', { p_code: clean })
  if (error) return null
  const row = Array.isArray(data) ? data[0] : data
  return row ? (row.first_name || '') : null
}

// 'ok' | 'invalid' | 'own_code' | 'consumers_only' | 'already_referred' | 'not_eligible'
export async function redeemReferralCode(code) {
  const { data, error } = await supabase.rpc('redeem_referral_code', { p_code: normalizeCode(code) })
  if (error) throw error
  return data
}

export function whatsappUrl(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older WebViews: hidden textarea + execCommand.
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      ta.setAttribute('readonly', '')
      ta.style.position = 'fixed'
      ta.style.opacity = '0'
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(ta)
      return ok
    } catch {
      return false
    }
  }
}

// Native share sheet where the WebView has one (iOS, mobile browsers); the
// Android WebView has no navigator.share, so the text is copied instead.
// Returns 'shared' | 'copied' | 'cancelled' | 'failed'.
export async function shareText(text) {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text })
      return 'shared'
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled'
    }
  }
  return (await copyText(text)) ? 'copied' : 'failed'
}

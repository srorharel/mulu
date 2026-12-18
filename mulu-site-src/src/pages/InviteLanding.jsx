import { useEffect, useState } from 'react'
import { Gift, Copy, Check, MapPin } from 'lucide-react'
import { Wordmark, StoreButtons } from '../components/brand.jsx'
import { hero } from '../lib/content.js'
import { supabase, isSupabaseConfigured } from '../lib/supabase.js'

// muluwash.com/r/<CODE> — the link a MULU customer shares from the app's
// "invite friends" page (ADR-046). Shows who invited the visitor (first name
// only, via the public referral_code_info RPC), the gift, and the code to type
// at signup. The app has no deep links yet, so tapping a store button also
// copies the code (a user gesture, so the clipboard write is allowed).

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.muluwash.app'
const CODE_LENGTH = 6

export function codeFromPath(pathname) {
  const m = /^\/r\/([^/]+)/.exec(pathname || '')
  const clean = (m ? decodeURIComponent(m[1]) : '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return clean.length === CODE_LENGTH ? clean : null
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function InviteLanding() {
  const code = codeFromPath(typeof window === 'undefined' ? '' : window.location.pathname)
  const [inviter, setInviter] = useState({ state: code ? 'loading' : 'none', name: null })
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    document.title = 'הזמנה ל-MULU'
    if (!code || !isSupabaseConfigured) {
      setInviter({ state: code ? 'unknown' : 'none', name: null })
      return
    }
    let active = true
    supabase
      .rpc('referral_code_info', { p_code: code })
      .then(({ data, error }) => {
        if (!active) return
        const row = Array.isArray(data) ? data[0] : data
        if (error || !row) setInviter({ state: 'invalid', name: null })
        else setInviter({ state: 'found', name: row.first_name || null })
      })
    return () => { active = false }
  }, [code])

  async function copyCode() {
    if (!code) return
    if (await copy(code)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    }
  }

  const validCode = code && inviter.state !== 'invalid'
  const initial = inviter.name ? inviter.name.trim().charAt(0) : null

  return (
    <div className="min-h-screen bg-wash">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-xl items-center justify-center px-4 py-4">
          <a href="/" className="flex items-center gap-2" aria-label="MULU, לדף הבית">
            <img src="/logo.png" alt="" className="h-9 w-9 rounded-[10px]" width="36" height="36" />
            <Wordmark className="text-lg" />
          </a>
        </div>
      </header>

      <main id="main" className="mx-auto flex max-w-xl flex-col items-center gap-5 px-5 py-8 text-center">
        <span className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-mist text-2xl font-extrabold text-primary-deep shadow-soft">
          {initial ?? <Gift className="h-7 w-7" strokeWidth={2.2} aria-hidden="true" />}
        </span>

        <div className="flex flex-col gap-1.5">
          <h1 className="text-[28px] font-extrabold leading-tight text-ink sm:text-4xl">יש לכם הזמנה ל-MULU</h1>
          {inviter.state === 'found' && inviter.name && (
            <p className="text-lg font-bold text-primary-deep">מאת {inviter.name}</p>
          )}
          <p className="text-base text-ink-soft">שוטף מגיע עד הרכב, ואתם לא זזים מהבית.</p>
        </div>

        <section className="relative w-full overflow-hidden rounded-3xl bg-primary p-6 text-start shadow-soft">
          <span aria-hidden="true" className="absolute -top-8 -left-7 h-28 w-28 rounded-full border-2 border-white/40" />
          <p className="relative flex items-center gap-1.5 text-sm font-bold text-ink">
            <Gift className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
            המתנה שלכם
          </p>
          <p className="relative mt-1 text-2xl font-extrabold leading-snug text-ink">30% הנחה על השטיפה הראשונה</p>
          {validCode && <p className="relative mt-0.5 text-base font-bold text-ink">ועוד ₪25 לשטיפה השנייה</p>}
        </section>

        {validCode ? (
          <section className="flex w-full items-center gap-3 rounded-2xl border border-line bg-white p-4 text-start shadow-soft">
            <div className="flex-1">
              <p className="text-sm font-semibold text-ink-soft">קוד ההזמנה</p>
              <p dir="ltr" className="text-right text-[26px] font-extrabold tracking-[0.2em] text-ink">{code}</p>
            </div>
            <button
              type="button"
              onClick={copyCode}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-line bg-wash px-4 text-sm font-bold text-ink"
            >
              {copied ? <Check className="h-4 w-4" strokeWidth={2.6} aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? 'הועתק' : 'העתקה'}
            </button>
          </section>
        ) : code ? (
          <p className="text-sm text-ink-soft">
            לא מצאנו את קוד ההזמנה הזה. אפשר להירשם גם בלעדיו ולקבל 30% הנחה על השטיפה הראשונה.
          </p>
        ) : null}

        {/* Tapping a store button also copies the code (capture phase, same gesture). */}
        <div className="flex w-full flex-col items-center gap-3" onClickCapture={() => { if (validCode) copy(code) }}>
          <StoreButtons store={{ ...hero.store, androidUrl: PLAY_URL }} className="justify-center" />
          {validCode && (
            <p className="text-sm leading-relaxed text-ink-soft">
              בלחיצה על הכפתור הקוד מועתק. בהרשמה באפליקציה הדביקו אותו בשדה ״קוד הזמנה מחבר״.
            </p>
          )}
        </div>

        <p className="mt-4 flex items-start gap-1.5 text-sm text-ink-mute">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          כרגע פועלים בחולון. גרים בעיר אחרת? הירשמו באפליקציה ונעדכן אתכם ביום שנגיע.
        </p>
      </main>
    </div>
  )
}

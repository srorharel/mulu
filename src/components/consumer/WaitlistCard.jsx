import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, Check, Users, Share2, Loader2 } from 'lucide-react'
import MotionButton from '../ui/MotionButton.jsx'
import { useToast } from '../ui/Toast.jsx'
import { getWaitlistStatus, joinWaitlist, leaveWaitlist, waitlistKey } from '../../lib/waitlist.js'
import { getMyReferralCode, inviteLink, shareText } from '../../lib/referral.js'

// Booking page, address outside every open city (ADR-045). Replaces the old
// yellow "we only work in Holon" warning with a way to be told when MULU gets
// there. `city` is the service_cities row whose boundary holds the pin (null
// when the pin is in no known city — then the customer types the city name,
// pre-filled from the reverse-geocoded address when there is one).
export default function WaitlistCard({ city, pin, addressCity, onChangeAddress }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [typedCity, setTypedCity] = useState(addressCity ?? '')
  const [status, setStatus]       = useState(null)   // { onList, waiting, listKey }
  const [busy, setBusy]           = useState(false)
  const [error, setError]         = useState(false)

  const knownName = city?.name_he ?? null
  const listKey   = waitlistKey(city, typedCity)
  const cityName  = knownName ?? (typedCity.trim() || null)

  // Fetch the current count (and whether the customer already joined) for a
  // known city. Free-text cities only show a count after joining.
  useEffect(() => {
    if (!city?.slug) { setStatus(null); return }
    let active = true
    getWaitlistStatus(city.slug)
      .then(s => { if (active) setStatus(s) })
      .catch(() => { if (active) setStatus(null) })
    return () => { active = false }
  }, [city?.slug])

  useEffect(() => { if (!city && addressCity) setTypedCity(addressCity) }, [city, addressCity])

  async function join() {
    if (!listKey || busy) return
    setBusy(true)
    setError(false)
    try {
      const s = await joinWaitlist({
        cityId:   city?.id ?? null,
        cityName: cityName,
        lat:      pin?.lat ?? null,
        lng:      pin?.lng ?? null,
        source:   'book',
      })
      setStatus(s)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function leave() {
    if (!status?.listKey || busy) return
    setBusy(true)
    try {
      setStatus(await leaveWaitlist(status.listKey))
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  async function share() {
    try {
      const code = await getMyReferralCode()
      const text = t('consumer.waitlist.shareText', { city: cityName ?? '', link: inviteLink(code) })
      const result = await shareText(text)
      if (result === 'copied') toast(t('consumer.invite.copiedLink'), 'success')
      else if (result === 'failed') toast(t('consumer.waitlist.error'), 'error')
    } catch {
      toast(t('consumer.waitlist.error'), 'error')
    }
  }

  const joined  = !!status?.onList
  const waiting = status?.waiting ?? 0

  if (joined) {
    return (
      <section className="bg-surface-elevated border border-edge shadow-glass rounded-glass p-[18px] flex flex-col gap-3" aria-live="polite">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-[14px] bg-primary-500 text-onbrand flex items-center justify-center shrink-0">
            <Check className="h-[22px] w-[22px]" strokeWidth={2.8} />
          </span>
          <h2 className="text-[19px] font-extrabold text-ink leading-tight">{t('consumer.waitlist.joinedTitle')}</h2>
        </div>
        <p className="text-[15px] leading-relaxed text-ink-muted">
          {cityName
            ? t('consumer.waitlist.joinedBody', { city: cityName })
            : t('consumer.waitlist.joinedBodyArea')}
        </p>
        {cityName && waiting > 0 && (
          <div className="flex items-center gap-2 rounded-[14px] bg-primary-50 px-3 py-2.5 text-primary-800">
            <Users className="h-[18px] w-[18px] shrink-0" />
            <span className="text-[14px] font-semibold">{t('consumer.waitlist.joinedCount', { count: waiting, city: cityName })}</span>
          </div>
        )}
        <MotionButton
          type="button"
          onClick={share}
          className="h-[52px] rounded-full border-none bg-onbrand text-white text-[16px] font-bold flex items-center justify-center gap-2"
        >
          <Share2 className="h-[18px] w-[18px] text-primary-500" strokeWidth={2.2} />
          {t('consumer.waitlist.share')}
        </MotionButton>
        <button
          type="button"
          onClick={leave}
          disabled={busy}
          className="min-h-[44px] text-[14px] font-medium text-ink-muted disabled:opacity-50"
        >
          {t('consumer.waitlist.leave')}
        </button>
      </section>
    )
  }

  return (
    <section className="bg-primary-50 border border-primary-100 rounded-glass p-[18px] flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-[14px] bg-primary-100 text-primary-800 flex items-center justify-center shrink-0">
          <Bell className="h-[22px] w-[22px]" />
        </span>
        <h2 className="text-[19px] font-extrabold text-ink leading-tight">
          {knownName
            ? t('consumer.waitlist.titleCity', { city: knownName })
            : t('consumer.waitlist.titleArea')}
        </h2>
      </div>
      <p className="text-[15px] leading-relaxed text-ink-muted">{t('consumer.waitlist.body')}</p>

      {!knownName && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="waitlist-city" className="text-[14px] font-semibold text-ink">{t('consumer.waitlist.cityLabel')}</label>
          <input
            id="waitlist-city"
            type="text"
            className="input bg-surface-elevated"
            maxLength={60}
            autoComplete="address-level2"
            placeholder={t('consumer.waitlist.cityPlaceholder')}
            value={typedCity}
            onChange={e => setTypedCity(e.target.value)}
          />
        </div>
      )}

      {knownName && waiting > 0 && (
        <div className="flex items-center gap-2 text-primary-800">
          <Users className="h-[18px] w-[18px] shrink-0" />
          <span className="text-[14px] font-semibold">{t('consumer.waitlist.waiting', { count: waiting, city: knownName })}</span>
        </div>
      )}

      {error && <p role="alert" className="text-[14px] text-danger-600">{t('consumer.waitlist.error')}</p>}

      <MotionButton
        type="button"
        onClick={join}
        disabled={busy || !listKey}
        className="h-[52px] mt-0.5 rounded-full border-none bg-primary-500 text-onbrand text-[16px] font-bold flex items-center justify-center gap-2 disabled:opacity-45"
      >
        {busy
          ? <Loader2 className="h-[18px] w-[18px] animate-spin" />
          : <Bell className="h-[18px] w-[18px]" strokeWidth={2.2} />}
        {t('consumer.waitlist.join')}
      </MotionButton>
      <button
        type="button"
        onClick={onChangeAddress}
        className="min-h-[40px] text-[14px] font-semibold text-primary-800"
      >
        {t('consumer.waitlist.changeAddress')}
      </button>
    </section>
  )
}

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, Check, Search, LocateFixed, Users, Loader2 } from 'lucide-react'
import Modal from '../ui/Modal.jsx'
import MotionButton from '../ui/MotionButton.jsx'
import { findCity } from '../../lib/serviceArea.js'
import { getWaitlistStatus, joinWaitlist, waitlistKey } from '../../lib/waitlist.js'

// Home → "not in our area? join the list" (ADR-045). Pick one of the known
// nearby cities, type any other city, or detect it from the current location.
export default function WaitlistSheet({ open, onClose, cities }) {
  const { t } = useTranslation()
  const [query, setQuery]       = useState('')
  const [picked, setPicked]     = useState(null)   // { city|null, name }
  const [coords, setCoords]     = useState(null)
  const [status, setStatus]     = useState(null)
  const [busy, setBusy]         = useState(false)
  const [locating, setLocating] = useState(false)
  const [notice, setNotice]     = useState(null)   // i18n key
  const [error, setError]       = useState(false)
  const [done, setDone]         = useState(false)

  const closed = useMemo(
    () => (cities ?? []).filter(c => !c.is_open).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
    [cities],
  )
  const q = query.trim()
  const matches = q ? closed.filter(c => c.name_he.includes(q) || c.name_en.toLowerCase().includes(q.toLowerCase())) : closed
  const exact = closed.find(c => c.name_he === q || c.name_en.toLowerCase() === q.toLowerCase())
  const freeText = q.length >= 2 && !exact ? q : null

  const listKey = picked ? waitlistKey(picked.city, picked.name) : null

  // Reset every time the sheet opens.
  useEffect(() => {
    if (!open) return
    setQuery(''); setPicked(null); setCoords(null); setStatus(null)
    setNotice(null); setError(false); setDone(false)
  }, [open])

  useEffect(() => {
    if (!picked?.city?.slug) { setStatus(null); return }
    let active = true
    getWaitlistStatus(picked.city.slug)
      .then(s => { if (active) setStatus(s) })
      .catch(() => { if (active) setStatus(null) })
    return () => { active = false }
  }, [picked?.city?.slug])

  function pick(city, name) {
    setPicked({ city, name })
    setNotice(null)
    setError(false)
  }

  async function locate() {
    setLocating(true)
    setNotice(null)
    try {
      const { Geolocation } = await import('@capacitor/geolocation')
      try { await Geolocation.requestPermissions() } catch { /* web: prompts on read */ }
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000 })
      const lat = pos.coords.latitude, lng = pos.coords.longitude
      const city = findCity(lat, lng, cities)
      if (city?.is_open)      setNotice('consumer.waitlist.sheet.locationOpen')
      else if (city)          { setCoords({ lat, lng }); pick(city, city.name_he) }
      else                    setNotice('consumer.waitlist.sheet.locationUnknown')
    } catch {
      setNotice('consumer.waitlist.sheet.locationFailed')
    } finally {
      setLocating(false)
    }
  }

  async function join() {
    if (!listKey || busy) return
    setBusy(true)
    setError(false)
    try {
      const s = await joinWaitlist({
        cityId:   picked.city?.id ?? null,
        cityName: picked.name,
        lat:      coords?.lat ?? null,
        lng:      coords?.lng ?? null,
        source:   'home',
      })
      setStatus(s)
      setDone(true)
    } catch {
      setError(true)
    } finally {
      setBusy(false)
    }
  }

  const pickedName = picked?.city?.name_he ?? picked?.name ?? ''
  const alreadyOn  = !done && status?.onList

  return (
    <Modal
      open={open}
      onClose={onClose}
      placement="bottom"
      maxWidthClass="max-w-md"
      icon={done ? Check : Bell}
      title={done ? t('consumer.waitlist.joinedTitle') : t('consumer.waitlist.sheet.title')}
      subtitle={done ? t('consumer.waitlist.joinedBody', { city: pickedName }) : t('consumer.waitlist.sheet.body')}
    >
      {done ? (
        <div className="flex flex-col gap-3 mt-4">
          {status?.waiting > 0 && (
            <div className="flex items-center gap-2 rounded-[14px] bg-primary-50 px-3 py-2.5 text-primary-800">
              <Users className="h-[18px] w-[18px] shrink-0" />
              <span className="text-[14px] font-semibold">{t('consumer.waitlist.joinedCount', { count: status.waiting, city: pickedName })}</span>
            </div>
          )}
          <button type="button" onClick={onClose} className="btn-primary">{t('consumer.waitlist.sheet.done')}</button>
        </div>
      ) : (
        <div className="flex flex-col gap-3.5 mt-4">
          <label className="flex items-center gap-2.5 h-[50px] rounded-2xl border border-edge bg-surface px-3.5">
            <Search className="h-[18px] w-[18px] text-ink-subtle shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={e => { setQuery(e.target.value); setPicked(null) }}
              placeholder={t('consumer.waitlist.sheet.search')}
              aria-label={t('consumer.waitlist.sheet.search')}
              maxLength={60}
              className="flex-1 min-w-0 bg-transparent border-none outline-none text-[16px] text-ink placeholder:text-ink-subtle"
            />
          </label>

          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="self-start flex items-center gap-2 min-h-[44px] text-[15px] font-semibold text-primary-700 disabled:opacity-50"
          >
            {locating ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <LocateFixed className="h-[18px] w-[18px]" />}
            {locating ? t('consumer.waitlist.sheet.locating') : t('consumer.waitlist.sheet.useLocation')}
          </button>
          {notice && <p className="text-[14px] text-ink-muted -mt-1.5">{t(notice)}</p>}

          {(matches.length > 0 || freeText) && (
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-semibold text-ink-muted">{t('consumer.waitlist.sheet.nearby')}</span>
              <div className="flex flex-wrap gap-2">
                {matches.map(c => {
                  const on = picked?.city?.id === c.id
                  return (
                    <button
                      key={c.id ?? c.slug}
                      type="button"
                      aria-pressed={on}
                      onClick={() => pick(c, c.name_he)}
                      className={`h-10 px-3.5 rounded-full border text-[15px] flex items-center gap-1.5 ${
                        on ? 'bg-primary-500 border-primary-500 text-onbrand font-bold' : 'bg-surface-elevated border-edge text-ink font-medium'
                      }`}
                    >
                      {on && <Check className="h-4 w-4" strokeWidth={2.8} />}
                      {c.name_he}
                    </button>
                  )
                })}
                {freeText && (
                  <button
                    type="button"
                    aria-pressed={!picked?.city && picked?.name === freeText}
                    onClick={() => pick(null, freeText)}
                    className={`h-10 px-3.5 rounded-full border text-[15px] flex items-center gap-1.5 ${
                      !picked?.city && picked?.name === freeText ? 'bg-primary-500 border-primary-500 text-onbrand font-bold' : 'bg-surface-elevated border-edge text-ink font-medium'
                    }`}
                  >
                    {!picked?.city && picked?.name === freeText && <Check className="h-4 w-4" strokeWidth={2.8} />}
                    {freeText}
                  </button>
                )}
              </div>
            </div>
          )}

          {picked?.city && status?.waiting > 0 && !alreadyOn && (
            <div className="flex items-center gap-2 rounded-[14px] bg-primary-50 px-3 py-2.5 text-primary-800">
              <Users className="h-[18px] w-[18px] shrink-0" />
              <span className="text-[14px] font-semibold">{t('consumer.waitlist.waiting', { count: status.waiting, city: pickedName })}</span>
            </div>
          )}
          {alreadyOn && (
            <p className="text-[14px] font-semibold text-primary-800">{t('consumer.waitlist.sheet.alreadyOn', { city: pickedName })}</p>
          )}
          {error && <p role="alert" className="text-[14px] text-danger-600">{t('consumer.waitlist.error')}</p>}

          <MotionButton
            type="button"
            onClick={join}
            disabled={!listKey || busy || alreadyOn}
            className="h-[54px] rounded-full border-none bg-primary-500 text-onbrand text-[16px] font-bold flex items-center justify-center gap-2 disabled:opacity-45"
          >
            {busy ? <Loader2 className="h-[18px] w-[18px] animate-spin" /> : <Bell className="h-[18px] w-[18px]" strokeWidth={2.2} />}
            {picked ? t('consumer.waitlist.sheet.joinCity', { city: pickedName }) : t('consumer.waitlist.sheet.pickCity')}
          </MotionButton>
        </div>
      )}
    </Modal>
  )
}

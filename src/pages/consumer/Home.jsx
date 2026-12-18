import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronRight, ArrowLeft, MapPin, Sparkles, Gift,
  ShieldCheck, Lock, RefreshCw, Droplets, Search, Navigation, Clock,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase.js'
import { FIRST_WASH_DISCOUNT_PERCENT } from '../../lib/pricing.js'
import { useConsumerActiveOrders } from '../../hooks/useConsumerActiveOrders.js'
import { useFirstWashDiscount } from '../../hooks/useFirstWashDiscount.js'
import { useServiceCities } from '../../hooks/useServiceCities.js'
import { useAuth } from '../../context/AuthContext.jsx'
import PageShell from '../../components/ui/PageShell.jsx'
import GlassCard from '../../components/ui/GlassCard.jsx'
import MotionButton from '../../components/ui/MotionButton.jsx'
import WashMark from '../../components/ui/WashMark.jsx'
import IsraeliPlate from '../../components/ui/IsraeliPlate.jsx'
import { formatPlate } from '../../lib/formatPlate.js'
import Editable from '../../components/editable/Editable.jsx'
import WaitlistSheet from '../../components/consumer/WaitlistSheet.jsx'

// Derive up to 2 initials from profile.full_name, falling back to the email prefix.
function getInitials(profile, user) {
  const name = profile?.full_name || ''
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  const emailPrefix = user?.email?.split('@')[0] || ''
  return emailPrefix.slice(0, 2).toUpperCase() || null
}

// Return a time-of-day greeting key: morning / afternoon / evening.
function greetingKey() {
  const h = new Date().getHours()
  if (h < 12) return 'morning'
  if (h < 17) return 'afternoon'
  return 'evening'
}

// Live wash card: status → stage icon + which of the 5 tracking steps is
// current (same mapping as OrderTracking's step tracker).
const ACTIVE_META = {
  pending:          { step: 0, icon: Search },
  accepted:         { step: 1, icon: Navigation },
  en_route:         { step: 2, icon: Navigation },
  arrived:          { step: 2, icon: MapPin },
  in_progress:      { step: 3, icon: Droplets },
  pending_approval: { step: 3, icon: Clock },
}
const ACTIVE_FALLBACK = { step: 0, icon: Sparkles }
const STEP_KEYS = ['requested', 'assigned', 'enRoute', 'washing', 'complete']

// Tinted icon tile used by the why-MULU tiles and the shortcut rows.
function IconTile({ icon: Icon, className = '' }) {
  return (
    <div className={`w-10 h-10 rounded-[13px] bg-primary-50 text-primary-700 flex items-center justify-center shrink-0 ${className}`}>
      <Icon className="h-5 w-5" />
    </div>
  )
}

export default function ConsumerHome() {
  const navigate          = useNavigate()
  const { user, profile } = useAuth()
  const { t }             = useTranslation()

  const { orders: activeOrders }        = useConsumerActiveOrders()
  const { eligible: firstWashEligible }  = useFirstWashDiscount(user?.id)

  // Most-relevant saved vehicle (default first) drives the one-tap re-book row.
  const [topVehicle, setTopVehicle] = useState(null)
  useEffect(() => {
    if (!user?.id) return
    supabase
      .from('vehicles')
      .select('make, model, plate')
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(1)
      .then(({ data }) => setTopVehicle(data?.[0] ?? null))
  }, [user?.id])

  // Last completed wash — drives the re-wash nudge (null = none yet → new user).
  const [lastWashAt, setLastWashAt] = useState(null)
  const [waitlistOpen, setWaitlistOpen] = useState(false)
  const serviceCities = useServiceCities()
  useEffect(() => {
    if (!user?.id) return
    supabase
      .from('orders')
      .select('completed_at')
      .eq('consumer_id', user.id)
      .eq('status', 'completed')
      .order('completed_at', { ascending: false })
      .limit(1)
      .then(({ data }) => setLastWashAt(data?.[0]?.completed_at ?? null))
  }, [user?.id])

  const initials  = getInitials(profile, user)
  const firstName = profile?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || ''
  const greeting  = t(`consumer.home.greeting.${greetingKey()}`, { name: firstName })

  // Re-wash nudge: a behavioural re-engagement trigger keyed on days since the
  // last completed wash. Shown only to a returning customer (has a completed
  // wash) and only when no order is currently in progress (a wash is the point).
  const daysSinceWash = lastWashAt
    ? Math.max(0, Math.floor((Date.now() - new Date(lastWashAt).getTime()) / 86_400_000))
    : null
  let reWash = null
  if (lastWashAt && activeOrders.length === 0) {
    const d = daysSinceWash
    if (d <= 0) {
      reWash = { tone: 'fresh', title: t('consumer.home.hub.reWash.freshToday'), body: t('consumer.home.hub.reWash.cleanBody') }
    } else if (d <= 6) {
      reWash = { tone: 'fresh', title: t('consumer.home.hub.reWash.cleanDays', { count: d }), body: t('consumer.home.hub.reWash.cleanBody') }
    } else if (d < 14) {
      reWash = { tone: 'due', title: t('consumer.home.hub.reWash.dueDays', { count: d }), body: t('consumer.home.hub.reWash.dueBody') }
    } else {
      reWash = { tone: 'due', title: t('consumer.home.hub.reWash.dueWeeks', { count: Math.round(d / 7) }), body: t('consumer.home.hub.reWash.dueBody') }
    }
  }

  const reasons = [
    { icon: MapPin,      title: t('consumer.home.hub.why.toCarTitle'),    body: t('consumer.home.hub.why.toCarBody') },
    { icon: ShieldCheck, title: t('consumer.home.hub.why.verifiedTitle'), body: t('consumer.home.hub.why.verifiedBody') },
    { icon: Lock,        title: t('consumer.home.hub.why.secureTitle'),   body: t('consumer.home.hub.why.secureBody') },
  ]

  // "Currently serving Holon" — names come from service_cities (ADR-045), so the
  // line updates itself when a city opens. Before the list loads: the pilot copy.
  const openCityNames = serviceCities.filter(c => c.is_open).map(c => c.name_he)
  let serviceAreaLine = t('consumer.home.hub.serviceArea')
  if (openCityNames.length) {
    let cities = openCityNames.join(', ')
    try { cities = new Intl.ListFormat('he', { type: 'conjunction' }).format(openCityNames) } catch { /* old WebView */ }
    serviceAreaLine = t('consumer.home.hub.serviceAreaCities', { cities })
  }

  const vehicleLabel = topVehicle
    ? [topVehicle.make, topVehicle.model].filter(Boolean).join(' ')
    : null

  return (
    <PageShell>
      <div className="bg-mesh min-h-full flex flex-col">

        {/* ── Header: avatar + greeting · logo ── */}
        <div className="px-5 pt-5 pb-1 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label={t('nav.profile')}
              className="w-11 h-11 rounded-full bg-primary-100 text-primary-800 flex items-center justify-center font-bold text-[16px] shrink-0"
            >
              {initials ?? firstName.slice(0, 1)}
            </button>
            <h1 className="text-[21px] font-bold text-ink tracking-[-0.3px] leading-tight truncate">{greeting}</h1>
          </div>
          <WashMark size={40} className="rounded-xl" />
        </div>

        <div className="flex-1 px-4 pt-3 flex flex-col gap-3.5 pb-2">

          {/* Active orders — the live wash. Time-sensitive → the most prominent
              element on the screen: a dark ink card with a pulsing "live" chip,
              stage icon, heading, and the 5-step progress bar. */}
          {activeOrders.length > 0 && (
            <section className="flex flex-col gap-2.5" data-testid="active-orders">
              <h2 className="sr-only">{t('consumer.home.activeOrders')}</h2>
              {activeOrders.map(o => {
                const meta = ACTIVE_META[o.status] ?? ACTIVE_FALLBACK
                const StatusIcon = meta.icon
                const heading = t(`consumer.tracking.heading.${o.status}`, { defaultValue: o.status })
                return (
                  <MotionButton
                    key={o.id}
                    type="button"
                    onClick={() => navigate(`/order/${o.id}`)}
                    aria-label={heading}
                    className="w-full text-start rounded-[28px] bg-[#0E1C15] text-white p-[18px] shadow-float"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-2 h-7 px-3 rounded-full bg-primary-500/[0.16] text-[#7BE3A6] text-[13px] font-bold">
                        <span className="relative flex h-2 w-2">
                          <span className="absolute inline-flex h-full w-full rounded-full bg-primary-500 opacity-70 animate-ping motion-reduce:animate-none" />
                          <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-500" />
                        </span>
                        {t('consumer.tracking.live')}
                      </span>
                      <span className="w-[34px] h-[34px] rounded-full bg-white/10 flex items-center justify-center">
                        <ChevronRight className="h-[18px] w-[18px] rtl:rotate-180" strokeWidth={2.4} />
                      </span>
                    </div>
                    <div className="flex items-center gap-3.5 mt-3.5">
                      <div className="w-[52px] h-[52px] rounded-2xl bg-primary-500/[0.16] text-primary-400 flex items-center justify-center shrink-0">
                        <StatusIcon className="h-[26px] w-[26px]" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[20px] font-bold leading-tight tracking-[-0.3px] truncate">{heading}</p>
                        {o.address_label && (
                          <p className="text-[14px] text-white/[0.72] truncate mt-0.5">{o.address_label}</p>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-5 gap-[5px] mt-[18px]" aria-hidden="true">
                      {STEP_KEYS.map((k, i) => (
                        <span key={k} className="h-1.5 rounded-full bg-white/[0.14] overflow-hidden">
                          <span
                            className="block h-full rounded-full bg-primary-500"
                            style={{ width: i < meta.step ? '100%' : i === meta.step ? '50%' : '0%' }}
                          />
                        </span>
                      ))}
                    </div>
                    <div className="grid grid-cols-5 gap-[5px] mt-2 text-[12px] text-white/60">
                      {STEP_KEYS.map((k, i) => (
                        <span key={k} className={i === meta.step ? 'text-white font-semibold' : ''}>
                          {t(`consumer.tracking.step.${k}`)}
                        </span>
                      ))}
                    </div>
                  </MotionButton>
                )
              })}
            </section>
          )}

          {/* ── Hero booking CTA — the single dominant action: brand-green card,
                ink type, ink pill. Decorative soap-bubble rings, aria-hidden. ── */}
          <Editable id="consumer.home.hub.hero">
          <MotionButton
            type="button"
            onClick={() => navigate('/book')}
            aria-label={t('consumer.home.hub.heroCta')}
            className="relative w-full overflow-hidden text-start rounded-[28px] border-none bg-primary-500 p-[22px]"
          >
            <span aria-hidden="true" className="absolute -top-10 -end-9 w-[150px] h-[150px] rounded-full border-2 border-white/[0.42]" />
            <span aria-hidden="true" className="absolute top-[70px] end-16 w-[58px] h-[58px] rounded-full bg-white/[0.22]" />
            <span aria-hidden="true" className="absolute top-[82px] end-[76px] w-3.5 h-2 rounded-full bg-white/70 -rotate-[30deg]" />
            <span aria-hidden="true" className="absolute top-32 end-5 w-[26px] h-[26px] rounded-full border-2 border-white/50" />
            <div className="relative flex flex-col items-start">
              <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-primary-900">
                <Sparkles className="h-4 w-4" />
                {t('consumer.home.hub.heroEyebrow')}
              </span>
              <p className="mt-2.5 max-w-[220px] text-[30px] font-extrabold leading-[1.1] tracking-[-0.6px] text-onbrand">
                {t('consumer.home.hub.heroTitle')}
              </p>
              <p className="mt-1.5 text-[15px] text-primary-900">
                {t('consumer.home.hub.heroSubtitle')}
              </p>
              <span className="mt-[18px] inline-flex items-center gap-2.5 h-[52px] px-[22px] rounded-full bg-onbrand text-white text-[16px] font-bold">
                {t('consumer.home.hub.heroCta')}
                <ArrowLeft className="h-[18px] w-[18px] text-primary-500 ltr:rotate-180" strokeWidth={2.4} />
              </span>
            </div>
          </MotionButton>
          </Editable>

          {/* First-wash gift strip */}
          {firstWashEligible && (
            <div className="bg-primary-50 border border-primary-100 rounded-[22px] px-4 py-3.5 flex items-center gap-3">
              <IconTile icon={Gift} className="bg-primary-100" />
              <p className="text-[15px] font-bold text-primary-800">
                {t('consumer.home.hub.firstWashBadge', { percent: FIRST_WASH_DISCOUNT_PERCENT })}
              </p>
            </div>
          )}

          {/* Quick re-book — one tap to wash a saved vehicle again */}
          {vehicleLabel && (
            <MotionButton
              type="button"
              onClick={() => navigate('/book')}
              aria-label={t('consumer.home.hub.rebookTitle')}
              className="flex items-center gap-3 w-full text-start rounded-[22px] bg-surface-elevated border border-edge shadow-glass px-4 py-3.5"
            >
              <IconTile icon={RefreshCw} />
              <div className="flex-1 min-w-0">
                <p className="text-[16px] font-semibold text-ink leading-tight">{t('consumer.home.hub.rebookTitle')}</p>
                <p className="text-[13px] text-ink-muted truncate mt-0.5">{vehicleLabel}</p>
              </div>
              {topVehicle?.plate && <IsraeliPlate size="sm" number={formatPlate(topVehicle.plate)} />}
            </MotionButton>
          )}

          {/* Re-wash nudge — time since the last completed wash (returning users) */}
          {reWash && (
            <Editable id="consumer.home.hub.reWash">
            <MotionButton
              type="button"
              onClick={() => navigate('/book')}
              aria-label={reWash.title}
              className={`flex items-center gap-3 w-full text-start rounded-[22px] border px-4 py-3.5 ${
                reWash.tone === 'due' ? 'bg-primary-50 border-primary-100' : 'bg-surface-elevated border-edge shadow-glass'
              }`}
            >
              <IconTile icon={reWash.tone === 'due' ? Droplets : Sparkles} className={reWash.tone === 'due' ? 'bg-primary-100' : ''} />
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-ink leading-tight">{reWash.title}</p>
                <p className="text-[13px] text-ink-muted mt-0.5">{reWash.body}</p>
              </div>
              <ChevronRight className="h-5 w-5 text-ink-subtle shrink-0 rtl:rotate-180" />
            </MotionButton>
            </Editable>
          )}

          {/* Invite friends — give ₪25, get ₪25 (ADR-046) */}
          <MotionButton
            type="button"
            onClick={() => navigate('/invite')}
            className="flex flex-col gap-3 w-full text-start rounded-[22px] bg-primary-50 border border-primary-100 p-4"
          >
            <span className="flex items-center gap-3 w-full">
              <IconTile icon={Gift} className="w-11 h-11 rounded-[14px] bg-primary-100 text-primary-800" />
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="text-[17px] font-extrabold text-primary-800 leading-tight">{t('consumer.home.hub.invite.title')}</span>
                <span className="text-[14px] text-ink leading-snug">{t('consumer.home.hub.invite.body')}</span>
              </span>
            </span>
            <span className="self-start inline-flex items-center gap-2 h-10 px-4 rounded-full bg-onbrand text-white text-[14px] font-bold">
              {t('consumer.home.hub.invite.cta')}
              <ArrowLeft className="h-4 w-4 text-primary-500 ltr:rotate-180" strokeWidth={2.4} />
            </span>
          </MotionButton>

          {/* Why MULU — three equal tiles */}
          <section className="flex flex-col gap-2.5 pt-1">
            <h2 className="text-[18px] font-bold text-ink px-1">{t('consumer.home.hub.whyTitle')}</h2>
            <div className="grid grid-cols-3 gap-2.5">
              {reasons.map((r, i) => (
                <div key={i} className="bg-surface-elevated border border-edge rounded-[20px] px-3 py-3.5 flex flex-col gap-2">
                  <IconTile icon={r.icon} className="w-[38px] h-[38px] rounded-xl" />
                  <p className="text-[14px] font-bold text-ink leading-tight">{r.title}</p>
                  <p className="text-[13px] text-ink-muted leading-snug">{r.body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Service-area note + waitlist for everyone else (ADR-045) */}
          <div className="flex flex-col items-center gap-0.5 pt-1 pb-2">
            <div className="flex items-center justify-center gap-1.5 text-ink-muted">
              <MapPin className="h-3.5 w-3.5" />
              <p className="text-[13px] font-medium">{serviceAreaLine}</p>
            </div>
            <button
              type="button"
              onClick={() => setWaitlistOpen(true)}
              className="min-h-[44px] px-3 text-[14px] font-bold text-primary-700 underline underline-offset-[3px]"
            >
              {t('consumer.home.hub.waitlistLink')}
            </button>
          </div>
        </div>
      </div>
      <WaitlistSheet open={waitlistOpen} onClose={() => setWaitlistOpen(false)} cities={serviceCities} />
    </PageShell>
  )
}

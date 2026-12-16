import { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Car, Droplets, Navigation, Check, X } from 'lucide-react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../components/ui/Toast.jsx'
import { HistoryRowSkeleton } from '../../components/Skeleton.jsx'
import PageShell from '../../components/ui/PageShell.jsx'
import GlassCard from '../../components/ui/GlassCard.jsx'
import Editable from '../../components/editable/Editable.jsx'

// pending_approval is intentionally excluded from "live": the wash is done from
// the consumer's perspective, so the row uses the same muted chrome as completed.
const LIVE_STATUSES = new Set(['pending', 'accepted', 'en_route', 'arrived', 'in_progress'])
// "Done" from the consumer's perspective — wash finished, awaiting/closed.
const DONE_STATUSES = new Set(['pending_approval', 'completed'])

const FILTERS = ['all', 'active', 'completed']
function matchesFilter(status, filter) {
  if (filter === 'active')    return LIVE_STATUSES.has(status)
  if (filter === 'completed') return DONE_STATUSES.has(status)
  return true
}

// Tinted status pill — green for live, warning for in-review, danger for
// cancelled, muted for completed. Colour is never the only signal: the label
// always shows too (a11y: color-not-only).
function statusChipClass(status) {
  if (LIVE_STATUSES.has(status))     return 'bg-primary-100 text-primary-800'
  if (status === 'pending_approval') return 'bg-warning-50 text-warning-700'
  if (status === 'cancelled')        return 'bg-danger-50 text-danger-600'
  return 'bg-black/[0.05] text-ink-muted'
}

// Leading glyph inside the chip so status never relies on colour alone.
function StatusGlyph({ status }) {
  if (LIVE_STATUSES.has(status)) return <span className="w-1.5 h-1.5 rounded-full bg-primary-700" aria-hidden="true" />
  if (status === 'completed')    return <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
  if (status === 'cancelled')    return <X className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
  return null
}

function formatPlate(plate) {
  if (!plate) return null
  const d = plate.replace(/\D/g, '')
  if (d.length === 7) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`
  if (d.length >= 8) return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`
  return plate
}

function formatDate(createdAt, locale, todayStr) {
  const date = new Date(createdAt)
  if (date.toDateString() === new Date().toDateString()) return todayStr
  return date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' })
}

function formatTime(createdAt, locale) {
  return new Date(createdAt).toLocaleTimeString(locale, {
    hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

function groupOrders(orders) {
  const now        = new Date()
  const dayOfWeek  = (now.getDay() + 6) % 7          // 0 = Mon
  const startWeek  = new Date(now)
  startWeek.setDate(now.getDate() - dayOfWeek)
  startWeek.setHours(0, 0, 0, 0)

  const startThisMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const endLastMonth   = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)

  const buckets = { thisWeek: [], thisMonth: [], lastMonth: [], older: [] }
  for (const o of orders) {
    const d = new Date(o.created_at)
    if (d >= startWeek)       buckets.thisWeek.push(o)
    else if (d >= startThisMonth) buckets.thisMonth.push(o)
    else if (d >= startLastMonth) buckets.lastMonth.push(o)
    else                          buckets.older.push(o)
  }

  return [
    { key: 'thisWeek',  labelKey: 'consumer.history.groupThisWeek',  orders: buckets.thisWeek  },
    { key: 'thisMonth', labelKey: 'consumer.history.groupThisMonth', orders: buckets.thisMonth },
    { key: 'lastMonth', labelKey: 'consumer.history.groupLastMonth', orders: buckets.lastMonth },
    { key: 'older',     labelKey: 'consumer.history.groupOlder',     orders: buckets.older     },
  ].filter(g => g.orders.length > 0)
}

const containerVariants = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.07 } },
}
const itemVariants = {
  hidden:  { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.22, ease: 'easeOut' } },
}
const SPRING = { type: 'spring', stiffness: 300, damping: 30 }

export default function OrderHistory() {
  const { user } = useAuth()
  const { t, i18n } = useTranslation()
  const showToast = useToast()
  const [orders, setOrders]   = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter]   = useState('all')

  useEffect(() => {
    supabase
      .from('orders')
      .select('*')
      .eq('consumer_id', user.id)
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) showToast(t('common.error'), 'error')
        // Abandoned unpaid checkout drafts (ADR-042: the row is inserted
        // before payment) are invisible everywhere else (Home, washer pool,
        // discount check) — showing them here as a live "pending" wash would
        // display a phantom order that no washer can ever pick up.
        setOrders((data ?? []).filter(o => !(o.status === 'pending' && !o.paid_at)))
        setLoading(false)
      })
  }, [user.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Derive year stats from already-loaded data — no extra query. Cancelled
  // orders excluded; everything else counts (ADR-014). The summary tracks the
  // full year and is intentionally independent of the active filter.
  const thisYear   = new Date().getFullYear()
  const yearCount  = useMemo(() =>
    orders.filter(o =>
      new Date(o.created_at).getFullYear() === thisYear &&
      o.status !== 'cancelled'
    ).length,
    [orders, thisYear]
  )

  const visibleOrders = useMemo(
    () => (filter === 'all' ? orders : orders.filter(o => matchesFilter(o.status, filter))),
    [orders, filter]
  )
  const groups    = useMemo(() => groupOrders(visibleOrders), [visibleOrders])
  const todayStr  = t('consumer.history.today')

  return (
    <PageShell>
      <div className="bg-mesh min-h-full flex flex-col">

        {/* ── Header ── */}
        <div className="px-5 pt-6 pb-1 shrink-0">
          <h1 className="text-[30px] font-extrabold text-ink tracking-[-0.6px] leading-tight">
            {t('consumer.history.title')}
          </h1>
          <p className="text-[15px] text-ink-muted leading-tight mt-1">
            {t('consumer.history.subtitle')}
          </p>
        </div>

        <div className="flex-1 px-4 pb-4 pt-4 flex flex-col gap-3.5">

          {/* ── Loading skeletons ── */}
          {loading && (
            <div className="flex flex-col gap-3 pt-2">
              <HistoryRowSkeleton />
              <HistoryRowSkeleton />
              <HistoryRowSkeleton />
            </div>
          )}

          {/* ── Empty state (no orders at all) ── */}
          {!loading && orders.length === 0 && (
            <div className="flex flex-col items-center gap-2 pt-12 text-center">
              <div className="w-16 h-16 rounded-[20px] bg-primary-50 text-primary-700 flex items-center justify-center mb-1">
                <Car className="h-8 w-8" />
              </div>
              <p className="text-[17px] font-bold text-ink">{t('consumer.history.empty')}</p>
              <p className="text-[15px] text-ink-muted max-w-xs">{t('consumer.history.emptyDesc')}</p>
              <Link to="/book" className="btn-primary mt-3">{t('consumer.history.bookNow')}</Link>
            </div>
          )}

          {/* ── Summary + filter + grouped list ── */}
          {!loading && orders.length > 0 && (
            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              className="flex flex-col gap-3.5"
            >
              {/* Summary hero — ADR-014: stats derived from loaded data, no extra query */}
              <motion.div variants={itemVariants}>
                <div className="flex items-center gap-4 rounded-[26px] bg-[#0E1C15] text-white px-5 py-[18px]">
                  <div className="w-[52px] h-[52px] rounded-2xl bg-primary-500/[0.16] text-primary-400 flex items-center justify-center shrink-0">
                    <Droplets className="h-[26px] w-[26px]" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] text-white/70">
                      {t('consumer.history.summaryLabel')}
                    </p>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className="text-[38px] font-extrabold tracking-[-0.8px] leading-none tabular-nums">{yearCount}</span>
                      <span className="text-[17px] font-medium text-white/85">{t('consumer.history.summaryWashes')}</span>
                    </div>
                  </div>
                </div>
              </motion.div>

              {/* Segmented filter — works on the already-loaded list (no query) */}
              <motion.div variants={itemVariants}>
                <div
                  role="tablist"
                  aria-label={t('consumer.history.filter')}
                  className="grid grid-cols-3 p-1 gap-1 rounded-full bg-[#E3E9E5] dark:bg-white/[0.06]"
                >
                  {FILTERS.map(f => {
                    const active = filter === f
                    return (
                      <button
                        key={f}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilter(f)}
                        className={`h-10 rounded-full text-[15px] transition-colors
                          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                          active ? 'bg-surface-elevated text-ink font-semibold shadow-[0_1px_3px_rgba(15,26,20,0.12)]' : 'text-ink-muted font-medium active:bg-black/[0.04]'
                        }`}
                      >
                        {t(`consumer.history.filters.${f}`)}
                      </button>
                    )
                  })}
                </div>
              </motion.div>

              {/* Grouped rows — or an in-filter empty hint */}
              {groups.length === 0 ? (
                <motion.div variants={itemVariants} className="flex flex-col items-center gap-3 pt-10 text-center">
                  <div className="w-14 h-14 rounded-[18px] bg-primary-50 text-primary-700 flex items-center justify-center">
                    <Car className="h-7 w-7" />
                  </div>
                  <p className="text-[15px] text-ink-muted">{t('consumer.history.noneInFilter')}</p>
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className="text-[15px] font-bold text-primary-700 px-4 min-h-[44px] active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl"
                  >
                    {t('consumer.history.showAll')}
                  </button>
                </motion.div>
              ) : (
                groups.map(group => (
                  <motion.div key={group.key} variants={itemVariants} className="flex flex-col gap-2">
                    <h2 className="text-[14px] font-semibold text-ink-muted px-1">
                      {t(group.labelKey)}
                    </h2>
                    <GlassCard className="p-0 overflow-hidden shadow-none">
                      {group.orders.map((order, idx) => {
                        const isLive   = LIVE_STATUSES.has(order.status)
                        const plate    = formatPlate(order.car_plate)
                        const carDesc  = [order.car_color, order.car_make, order.car_model]
                          .filter(Boolean).join(' · ')
                          || t(`carLabels.${order.car_type}`)
                        const dateStr  = formatDate(order.created_at, i18n.language, todayStr)
                        const timeStr  = formatTime(order.created_at, i18n.language)
                        const isLast   = idx === group.orders.length - 1

                        return (
                          <Editable key={order.id} id="consumer.history.row">
                          <motion.div
                            whileTap={{ scale: 0.99 }}
                            transition={SPRING}
                          >
                            <Link to={`/order/${order.id}`} className="block">
                              <div className={`flex items-center gap-3 px-4 py-3.5 ${isLive ? 'bg-primary-50/60' : ''} ${!isLast ? 'border-b border-edge' : ''}`}>
                                {/* Car icon with live dot */}
                                <div className={`w-11 h-11 rounded-[14px] flex items-center justify-center shrink-0 ${
                                  isLive ? 'bg-primary-500 text-onbrand' : 'bg-black/[0.05] text-ink-muted'
                                }`}>
                                  {isLive ? <Navigation className="h-5 w-5" /> : <Car className="h-5 w-5" />}
                                </div>

                                {/* Date + plate + car */}
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-baseline gap-1.5">
                                    <span className="text-[15px] font-semibold text-ink">{dateStr}</span>
                                    <span className="text-[13px] text-ink-muted" aria-hidden="true">·</span>
                                    <span className="text-[13px] text-ink-muted tabular-nums">{timeStr}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 mt-0.5 text-[13px] text-ink-muted min-w-0">
                                    {plate && (
                                      <span className="font-mono font-semibold text-ink shrink-0">{plate}</span>
                                    )}
                                    {plate && carDesc && <span className="shrink-0">·</span>}
                                    <span className="truncate">{carDesc}</span>
                                  </div>
                                </div>

                                {/* Price + status chip */}
                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  <p className={`text-[15px] font-bold tabular-nums ${order.status === 'cancelled' ? 'text-ink-subtle line-through' : 'text-ink'}`}>₪{order.total_price}</p>
                                  <span className={`inline-flex items-center gap-1 h-[22px] px-2 rounded-full text-[12px] font-bold ${statusChipClass(order.status)}`}>
                                    <StatusGlyph status={order.status} />
                                    {t(`status.labels.${order.status}`, order.status)}
                                  </span>
                                </div>
                              </div>
                            </Link>
                          </motion.div>
                          </Editable>
                        )
                      })}
                    </GlassCard>
                  </motion.div>
                ))
              )}
            </motion.div>
          )}
        </div>
      </div>
    </PageShell>
  )
}

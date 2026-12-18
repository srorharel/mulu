import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPinned, AlertCircle, Bell, Info, RefreshCw } from 'lucide-react'
import { supabase } from '../lib/supabase.js'
import { relativeTime } from '../lib/relativeTime.js'
import PageHeader from '../components/PageHeader.jsx'

// City waitlist + opening cities (ADR-045, migration 0136).
//   * service_cities: every known city (boundary + is_open). Opening one lets
//     consumers there book right away; the app re-reads the list each time the
//     Home / booking screen opens — no app release.
//   * admin_waitlist_summary(): people waiting per city. Typed-in cities with no
//     boundary appear too; they can't be opened until a developer adds the
//     city's boundary (a migration), but they show where demand is.
//   * admin_notify_waitlist(city): one push per waiting person (event
//     'service_area_open'), only for an OPEN city, never twice.

// One row per list: every known city (even with nobody waiting) plus typed-in
// cities, busiest first.
export function mergeWaitlist(summary, cities) {
  const bySlug = new Map((summary ?? []).map(r => [r.list_key, r]))
  const rows = (cities ?? []).map(c => {
    const s = bySlug.get(c.slug)
    bySlug.delete(c.slug)
    return {
      key: c.slug, cityId: c.id, name: c.name_he, nameEn: c.name_en, isOpen: !!c.is_open, known: true,
      waiting: s?.waiting ?? 0, joined7d: s?.joined_7d ?? 0, notified: s?.notified ?? 0,
      lastJoinedAt: s?.last_joined_at ?? null, openedAt: c.opened_at ?? null,
    }
  })
  for (const s of bySlug.values()) {
    rows.push({
      key: s.list_key, cityId: null, name: s.city_name, nameEn: null, isOpen: false, known: false,
      waiting: s.waiting ?? 0, joined7d: s.joined_7d ?? 0, notified: s.notified ?? 0,
      lastJoinedAt: s.last_joined_at ?? null, openedAt: null,
    })
  }
  return rows.sort((a, b) => b.waiting - a.waiting || (a.name ?? '').localeCompare(b.name ?? '', 'he'))
}

export default function Waitlist() {
  const { i18n } = useTranslation()
  const [rows, setRows]       = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const [notice, setNotice]   = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const [sum, cities] = await Promise.all([
      supabase.rpc('admin_waitlist_summary'),
      supabase.from('service_cities').select('id, slug, name_he, name_en, is_open, opened_at, sort_order').order('sort_order'),
    ])
    setLoading(false)
    if (sum.error || cities.error) {
      setError((sum.error ?? cities.error).message)
      return
    }
    setError(null)
    setRows(mergeWaitlist(sum.data, cities.data))
  }, [])

  useEffect(() => { load() }, [load])

  async function setOpen(row, open) {
    const question = open
      ? `Open ${row.nameEn ?? row.name} for orders? Customers there can book immediately.`
      : `Stop taking orders in ${row.nameEn ?? row.name}? Customers there will see the waitlist instead.`
    if (!window.confirm(question)) return
    setBusyKey(row.key)
    setNotice(null)
    const { error: err } = await supabase.rpc('admin_set_city_open', { p_city_id: row.cityId, p_open: open })
    setBusyKey(null)
    if (err) { setError(err.message); return }
    setNotice(open
      ? `${row.nameEn ?? row.name} is open.${row.waiting > 0 ? ' Next: notify its waitlist.' : ''}`
      : `${row.nameEn ?? row.name} is closed for new orders.`)
    load()
  }

  async function notify(row) {
    if (!window.confirm(`Send "MULU is now in ${row.nameEn ?? row.name}" to ${row.waiting} people? Each person gets it once.`)) return
    setBusyKey(row.key)
    setNotice(null)
    const { data, error: err } = await supabase.rpc('admin_notify_waitlist', { p_city_id: row.cityId })
    setBusyKey(null)
    if (err) { setError(err.message); return }
    setNotice(`Notification sent to ${data ?? 0} people in ${row.nameEn ?? row.name}.`)
    load()
  }

  const waitingRows = rows.filter(r => !r.isOpen)
  const openRows    = rows.filter(r => r.isOpen)
  const totalWaiting = waitingRows.reduce((n, r) => n + r.waiting, 0)
  const totalWeek    = waitingRows.reduce((n, r) => n + r.joined7d, 0)

  return (
    <div className="h-full flex flex-col">
      <PageHeader
        icon={MapPinned}
        title="Waitlist"
        right={
          <div className="flex items-center gap-3">
            <span className="text-[12.5px] text-ink-muted" data-testid="waitlist-totals">
              {totalWaiting} waiting · +{totalWeek} this week
            </span>
            <button type="button" onClick={load} className="btn-ghost px-2.5" aria-label="Refresh">
              <RefreshCw size={14} />
            </button>
          </div>
        }
      />

      <div className="p-4 sm:p-6 max-w-5xl w-full mx-auto flex flex-col gap-6">
        {error && (
          <div role="alert" className="flex items-start gap-2 px-3 py-2 rounded-xl border border-danger/30 bg-danger/10 text-danger text-xs">
            <AlertCircle size={14} className="shrink-0 mt-0.5" /><span className="font-mono">{error}</span>
          </div>
        )}
        {notice && (
          <div role="status" className="px-3 py-2 rounded-xl border border-success/30 bg-success/10 text-success text-[13px] font-semibold">{notice}</div>
        )}

        <div className="flex items-start gap-3 px-4 py-3 rounded-2xl border border-admin/40 bg-admin-soft text-admin-deep text-[12.5px] leading-relaxed">
          <Info size={16} className="shrink-0 mt-0.5" />
          <p>
            Customers outside the open cities can join a list for their city. To launch a city:
            {' '}<strong>1.</strong> open it (bookings start right away, no app update),
            {' '}<strong>2.</strong> notify its list (one push per person). Typed-in cities have no
            boundary yet, so a developer must add one before they can open.
          </p>
        </div>

        <section className="card flex flex-col gap-3" data-testid="waitlist-table">
          <h2 className="font-semibold text-ink">Waiting by city</h2>
          {loading && rows.length === 0 ? (
            <p className="text-[13px] text-ink-muted">Loading…</p>
          ) : waitingRows.length === 0 ? (
            <p className="text-[13px] text-ink-muted">Nobody is waiting yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px] min-w-[560px]">
                <thead>
                  <tr className="text-ink-muted text-[12px]">
                    <th scope="col" className="text-start font-semibold py-2 pe-3">City</th>
                    <th scope="col" className="text-start font-semibold py-2 pe-3">Waiting</th>
                    <th scope="col" className="text-start font-semibold py-2 pe-3">This week</th>
                    <th scope="col" className="text-start font-semibold py-2 pe-3">Last joined</th>
                    <th scope="col" className="text-start font-semibold py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {waitingRows.map(r => (
                    <tr key={r.key} className="border-t border-edge" data-list-key={r.key}>
                      <th scope="row" className="text-start py-2.5 pe-3 font-semibold">
                        <span dir="auto">{r.name}</span>
                        {!r.known && <span className="ms-2 text-[11px] font-normal text-ink-subtle">typed in</span>}
                      </th>
                      <td className="py-2.5 pe-3 font-bold tabular-nums">{r.waiting}</td>
                      <td className="py-2.5 pe-3 tabular-nums text-success">{r.joined7d > 0 ? `+${r.joined7d}` : '·'}</td>
                      <td className="py-2.5 pe-3 text-ink-muted">{r.lastJoinedAt ? relativeTime(r.lastJoinedAt, i18n.language) : '·'}</td>
                      <td className="py-2">
                        {r.known ? (
                          <button
                            type="button"
                            onClick={() => setOpen(r, true)}
                            disabled={busyKey === r.key}
                            className="btn-primary px-3 py-1.5"
                          >
                            Open city
                          </button>
                        ) : (
                          <span className="text-[12px] text-ink-subtle">No boundary yet</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card flex flex-col gap-3" data-testid="open-cities">
          <h2 className="font-semibold text-ink">Open cities</h2>
          {openRows.length === 0 && <p className="text-[13px] text-ink-muted">No open cities.</p>}
          {openRows.map(r => (
            <div key={r.key} className="border-t border-edge first:border-t-0 pt-3 first:pt-0 flex flex-wrap items-center gap-3" data-list-key={r.key}>
              <div className="flex-1 min-w-[160px]">
                <p className="font-semibold text-ink" dir="auto">{r.name}</p>
                <p className="text-[12px] text-ink-muted">
                  {r.notified > 0 ? `${r.notified} notified` : 'Open'}
                  {r.waiting > 0 ? ` · ${r.waiting} still waiting` : ''}
                </p>
              </div>
              {r.waiting > 0 && (
                <button
                  type="button"
                  onClick={() => notify(r)}
                  disabled={busyKey === r.key}
                  className="btn-primary px-3 py-1.5"
                >
                  <Bell size={14} /> Notify {r.waiting} people
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(r, false)}
                disabled={busyKey === r.key}
                className="btn-danger px-3 py-1.5"
              >
                Close city
              </button>
            </div>
          ))}
        </section>
      </div>
    </div>
  )
}

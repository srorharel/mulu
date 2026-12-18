import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k) => k, i18n: { language: 'en' } }),
}))

const { state } = vi.hoisted(() => ({
  state: { summary: [], cities: [], rpcCalls: [], notifyResult: 0 },
}))

vi.mock('../lib/supabase.js', () => {
  const builder = {
    select: () => builder,
    order: () => builder,
    then: (cb) => Promise.resolve({ data: state.cities, error: null }).then(cb),
  }
  return {
    supabase: {
      from: () => builder,
      rpc: (fn, args) => {
        state.rpcCalls.push({ fn, args })
        if (fn === 'admin_waitlist_summary') return Promise.resolve({ data: state.summary, error: null })
        if (fn === 'admin_notify_waitlist')  return Promise.resolve({ data: state.notifyResult, error: null })
        return Promise.resolve({ data: null, error: null })
      },
    },
  }
})

import Waitlist, { mergeWaitlist } from '../pages/Waitlist.jsx'

const CITIES = [
  { id: 'c-holon', slug: 'holon',   name_he: 'חולון', name_en: 'Holon',   is_open: true,  sort_order: 0 },
  { id: 'c-by',    slug: 'bat-yam', name_he: 'בת ים', name_en: 'Bat Yam', is_open: false, sort_order: 10 },
  { id: 'c-azor',  slug: 'azor',    name_he: 'אזור',  name_en: 'Azor',    is_open: false, sort_order: 40 },
]
const SUMMARY = [
  { list_key: 'bat-yam', city_id: 'c-by', city_name: 'בת ים', city_is_open: false, waiting: 38, joined_7d: 9, notified: 0, last_joined_at: new Date().toISOString() },
  { list_key: 'אילת',    city_id: null,   city_name: 'אילת',  city_is_open: null,  waiting: 4,  joined_7d: 1, notified: 0, last_joined_at: new Date().toISOString() },
]

let confirmSpy
beforeEach(() => {
  state.summary = SUMMARY
  state.cities = CITIES
  state.rpcCalls = []
  state.notifyResult = 0
  confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => confirmSpy.mockRestore())

describe('mergeWaitlist', () => {
  it('lists every known city plus typed-in cities, busiest first', () => {
    const rows = mergeWaitlist(SUMMARY, CITIES)
    expect(rows.map(r => r.key)).toEqual(['bat-yam', 'אילת', 'azor', 'holon'])
    expect(rows.find(r => r.key === 'אילת')).toMatchObject({ known: false, cityId: null, waiting: 4 })
    expect(rows.find(r => r.key === 'azor')).toMatchObject({ known: true, waiting: 0 })
  })
})

describe('Waitlist tab', () => {
  it('shows waiting cities with totals, and typed-in cities without an open button', async () => {
    render(<Waitlist />)
    const table = await screen.findByTestId('waitlist-table')
    const batYam = await within(table).findByText('בת ים')
    expect(batYam.closest('tr')).toHaveTextContent('38')
    expect(screen.getByTestId('waitlist-totals')).toHaveTextContent('42 waiting · +10 this week')
    const eilatRow = within(table).getByText('אילת').closest('tr')
    expect(within(eilatRow).queryByRole('button', { name: 'Open city' })).not.toBeInTheDocument()
    expect(eilatRow).toHaveTextContent('No boundary yet')
  })

  it('opens a city after confirming', async () => {
    render(<Waitlist />)
    const table = await screen.findByTestId('waitlist-table')
    const row = (await within(table).findByText('בת ים')).closest('tr')
    fireEvent.click(within(row).getByRole('button', { name: 'Open city' }))
    await waitFor(() => expect(state.rpcCalls).toContainEqual({ fn: 'admin_set_city_open', args: { p_city_id: 'c-by', p_open: true } }))
    expect(confirmSpy).toHaveBeenCalled()
  })

  it('does nothing when the confirmation is cancelled', async () => {
    confirmSpy.mockReturnValue(false)
    render(<Waitlist />)
    const table = await screen.findByTestId('waitlist-table')
    const row = (await within(table).findByText('בת ים')).closest('tr')
    fireEvent.click(within(row).getByRole('button', { name: 'Open city' }))
    expect(state.rpcCalls.some(c => c.fn === 'admin_set_city_open')).toBe(false)
  })

  it('notifies the list of an open city that still has people waiting', async () => {
    state.cities = CITIES.map(c => (c.slug === 'bat-yam' ? { ...c, is_open: true } : c))
    state.notifyResult = 38
    render(<Waitlist />)
    const open = await screen.findByTestId('open-cities')
    fireEvent.click(await within(open).findByRole('button', { name: /notify 38 people/i }))
    await waitFor(() => expect(state.rpcCalls).toContainEqual({ fn: 'admin_notify_waitlist', args: { p_city_id: 'c-by' } }))
    expect(await screen.findByRole('status')).toHaveTextContent('Notification sent to 38 people in Bat Yam.')
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import en from '../../../i18n/locales/en.json'

const { codeMock, copyMock, shareMock, redeemMock, summaryRef, refreshMock, toastMock } = vi.hoisted(() => ({
  codeMock:    vi.fn(),
  copyMock:    vi.fn(),
  shareMock:   vi.fn(),
  redeemMock:  vi.fn(),
  summaryRef:  { current: null },
  refreshMock: vi.fn(),
  toastMock:   vi.fn(),
}))

vi.mock('../../../lib/referral.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getMyReferralCode: codeMock, copyText: copyMock, shareText: shareMock, redeemReferralCode: redeemMock }
})
vi.mock('../../../hooks/useReferralSummary.js', () => ({
  useReferralSummary: () => ({ summary: summaryRef.current, loading: false, refresh: refreshMock }),
}))
vi.mock('../../../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
vi.mock('../../../components/ui/Toast.jsx', () => ({ useToast: () => toastMock }))

import Invite from '../Invite.jsx'

const i18n = i18next.createInstance()
i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false },
})

function renderInvite() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter><Invite /></MemoryRouter>
    </I18nextProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  codeMock.mockResolvedValue('K7Q2XP')
  copyMock.mockResolvedValue(true)
  shareMock.mockResolvedValue('copied')
  summaryRef.current = { code: 'K7Q2XP', invited: 4, rewarded: 1, creditAvailable: 25, nextCredit: 25, referredBy: null, canRedeem: false }
})

describe('Invite friends page', () => {
  it('shows the offer, the code and the invite stats', async () => {
    renderInvite()
    expect(screen.getByRole('heading', { name: /give ₪25\. get ₪25\./i })).toBeInTheDocument()
    expect(await screen.findByText('K7Q2XP')).toBeInTheDocument()
    expect(screen.getByText('4')).toBeInTheDocument()
    // credit tile: the amount sits right above its "Waiting for you" label
    expect(screen.getByText('Waiting for you').previousSibling).toHaveTextContent('₪25')
  })

  it('WhatsApp opens a message with the code and the muluwash.com link', async () => {
    renderInvite()
    await screen.findByText('K7Q2XP')
    const link = screen.getByRole('link', { name: /send on whatsapp/i })
    const href = decodeURIComponent(link.getAttribute('href'))
    expect(href.startsWith('https://wa.me/?text=')).toBe(true)
    expect(href).toContain('K7Q2XP')
    expect(href).toContain('https://muluwash.com/r/K7Q2XP')
  })

  it('copies the code', async () => {
    renderInvite()
    await screen.findByText('K7Q2XP')
    fireEvent.click(screen.getByRole('button', { name: /^copy$/i }))
    await waitFor(() => expect(copyMock).toHaveBeenCalledWith('K7Q2XP'))
    expect(toastMock).toHaveBeenCalledWith(en.consumer.invite.copiedCode, 'success')
  })

  it('share falls back to copying the message', async () => {
    renderInvite()
    await screen.findByText('K7Q2XP')
    fireEvent.click(screen.getByRole('button', { name: /^share$/i }))
    await waitFor(() => expect(shareMock).toHaveBeenCalled())
    expect(toastMock).toHaveBeenCalledWith(en.consumer.invite.copiedLink, 'success')
  })

  it('hides "got a code" once the customer has ordered or was already invited', async () => {
    renderInvite()
    await screen.findByText('K7Q2XP')
    expect(screen.queryByLabelText(/got a code from a friend/i)).not.toBeInTheDocument()
  })

  it('redeems a friend\'s code before the first order', async () => {
    summaryRef.current = { ...summaryRef.current, canRedeem: true }
    redeemMock.mockResolvedValue('ok')
    renderInvite()
    fireEvent.change(screen.getByLabelText(/got a code from a friend/i), { target: { value: 'ab-c123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(await screen.findByRole('status')).toHaveTextContent('₪25 off your second wash is waiting')
    expect(redeemMock).toHaveBeenCalledWith('ABC123')
    expect(refreshMock).toHaveBeenCalled()
  })

  it('explains why a code was refused', async () => {
    summaryRef.current = { ...summaryRef.current, canRedeem: true }
    redeemMock.mockResolvedValue('own_code')
    renderInvite()
    fireEvent.change(screen.getByLabelText(/got a code from a friend/i), { target: { value: 'K7Q2XP' } })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That's your own code")
  })

  it('lists the offer terms', async () => {
    renderInvite()
    fireEvent.click(screen.getByRole('button', { name: 'Offer terms' }))
    expect(await screen.findByText(/can't be combined with another discount/i)).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import en from '../../../i18n/locales/en.json'

const { statusMock, joinMock, leaveMock, codeMock, shareMock, toastMock } = vi.hoisted(() => ({
  statusMock: vi.fn(),
  joinMock:   vi.fn(),
  leaveMock:  vi.fn(),
  codeMock:   vi.fn(),
  shareMock:  vi.fn(),
  toastMock:  vi.fn(),
}))

vi.mock('../../../lib/waitlist.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getWaitlistStatus: statusMock, joinWaitlist: joinMock, leaveWaitlist: leaveMock }
})
vi.mock('../../../lib/referral.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, getMyReferralCode: codeMock, shareText: shareMock }
})
vi.mock('../../ui/Toast.jsx', () => ({ useToast: () => toastMock }))

import WaitlistCard from '../WaitlistCard.jsx'

const i18n = i18next.createInstance()
i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false },
})

const BAT_YAM = { id: 'city-by', slug: 'bat-yam', name_he: 'Bat Yam', name_en: 'Bat Yam', is_open: false }
const PIN = { lat: 32.0231, lng: 34.7503 }

function renderCard(props = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <WaitlistCard city={BAT_YAM} pin={PIN} onChangeAddress={vi.fn()} {...props} />
    </I18nextProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  statusMock.mockResolvedValue({ onList: false, waiting: 38, listKey: 'bat-yam' })
  joinMock.mockResolvedValue({ onList: true, waiting: 39, listKey: 'bat-yam' })
  leaveMock.mockResolvedValue({ onList: false, waiting: 38, listKey: 'bat-yam' })
  codeMock.mockResolvedValue('K7Q2XP')
  shareMock.mockResolvedValue('copied')
})

describe('WaitlistCard (booking page, outside every open city)', () => {
  it('names the city and shows how many neighbours are waiting', async () => {
    renderCard()
    expect(screen.getByRole('heading', { name: "We're not in Bat Yam yet" })).toBeInTheDocument()
    expect(await screen.findByText('38 neighbours from Bat Yam are already on the list')).toBeInTheDocument()
    expect(statusMock).toHaveBeenCalledWith('bat-yam')
  })

  it('joins the list for the known city with the rounded-on-server pin', async () => {
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: /notify me when you arrive/i }))
    await screen.findByRole('heading', { name: "You're on the list!" })
    expect(joinMock).toHaveBeenCalledWith({ cityId: 'city-by', cityName: 'Bat Yam', lat: PIN.lat, lng: PIN.lng, source: 'book' })
    expect(screen.getByText('39 neighbours from Bat Yam on the list, including you')).toBeInTheDocument()
  })

  it('shows the joined state straight away when already on the list, and can leave', async () => {
    statusMock.mockResolvedValue({ onList: true, waiting: 39, listKey: 'bat-yam' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove me from the list' }))
    await screen.findByRole('button', { name: /notify me when you arrive/i })
    expect(leaveMock).toHaveBeenCalledWith('bat-yam')
  })

  it('shares the invite link and confirms the copy when there is no share sheet', async () => {
    statusMock.mockResolvedValue({ onList: true, waiting: 2, listKey: 'bat-yam' })
    renderCard()
    fireEvent.click(await screen.findByRole('button', { name: /tell your neighbours/i }))
    await waitFor(() => expect(shareMock).toHaveBeenCalled())
    expect(shareMock.mock.calls[0][0]).toContain('https://muluwash.com/r/K7Q2XP')
    expect(toastMock).toHaveBeenCalledWith(en.consumer.invite.copiedLink, 'success')
  })

  it('asks for the city name when the pin is in no known city', async () => {
    renderCard({ city: null, addressCity: '' })
    expect(screen.getByRole('heading', { name: "We're not in this area yet" })).toBeInTheDocument()
    const join = screen.getByRole('button', { name: /notify me when you arrive/i })
    expect(join).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Which city?'), { target: { value: 'Eilat' } })
    expect(join).not.toBeDisabled()
    fireEvent.click(join)
    await screen.findByRole('heading', { name: "You're on the list!" })
    expect(joinMock).toHaveBeenCalledWith(expect.objectContaining({ cityId: null, cityName: 'Eilat', source: 'book' }))
    expect(statusMock).not.toHaveBeenCalled()
  })

  it('keeps the card and shows an error when joining fails', async () => {
    joinMock.mockRejectedValue(new Error('offline'))
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: /notify me when you arrive/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent("We couldn't save that")
  })
})

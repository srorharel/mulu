import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18next from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import en from '../i18n/locales/en.json'

// Invite code at signup (ADR-046): customers can enter a friend's code (or
// arrive with ?ref=CODE); it rides in the signUp metadata as referral_code and
// handle_new_user links the referral + gives the ₪25 credit. Washers never see it.

const { signUpMock, lookupMock } = vi.hoisted(() => ({ signUpMock: vi.fn(), lookupMock: vi.fn() }))

vi.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({
    signUp: signUpMock,
    checkPhoneAvailable: () => Promise.resolve(true),
    checkEmailAvailable: () => Promise.resolve(true),
  }),
}))
vi.mock('../lib/referral.js', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, lookupReferralCode: lookupMock }
})

import SignUp from '../pages/SignUp.jsx'

const i18n = i18next.createInstance()
i18n.use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: 'en', fallbackLng: 'en', interpolation: { escapeValue: false },
})

function renderSignup(role, path = '/signup/customer') {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={[path]}><SignUp role={role} /></MemoryRouter>
    </I18nextProvider>
  )
}

async function fillAndSubmit(user) {
  await user.type(screen.getByPlaceholderText(en.signup.fullNamePlaceholder), 'Yossi Levi')
  await user.type(screen.getByPlaceholderText(en.profile.phonePlaceholder), '0541234567')
  await user.type(screen.getByPlaceholderText(en.auth.emailPlaceholder), 'yossi@example.com')
  await user.type(screen.getByPlaceholderText(en.signup.passwordPlaceholder), 'password123')
  await user.type(screen.getByPlaceholderText(en.signup.confirmPasswordPlaceholder), 'password123')
  await user.click(screen.getByRole('checkbox'))
  await user.click(screen.getByRole('button', { name: new RegExp(en.auth.createAccount, 'i') }))
}

beforeEach(() => {
  signUpMock.mockReset().mockResolvedValue({ data: { session: { user: { id: 'c1' } } }, error: null })
  lookupMock.mockReset().mockResolvedValue('Dana')
})

describe('SignUp — friend invite code', () => {
  it('customers get an optional invite-code field; washers do not', () => {
    const { unmount } = renderSignup('consumer')
    expect(screen.getByLabelText(new RegExp(en.signup.referral.label))).toBeInTheDocument()
    unmount()
    renderSignup('washer', '/signup/washer')
    expect(screen.queryByLabelText(new RegExp(en.signup.referral.label))).not.toBeInTheDocument()
  })

  it('pre-fills ?ref= from the invite link and names the inviter', async () => {
    renderSignup('consumer', '/signup/customer?ref=k7q-2xp')
    expect(screen.getByLabelText(new RegExp(en.signup.referral.label))).toHaveValue('K7Q2XP')
    expect(await screen.findByText(/Dana invited you/)).toBeInTheDocument()
    expect(lookupMock).toHaveBeenCalledWith('K7Q2XP')
  })

  it('sends the normalised code as referral_code in the signup metadata', async () => {
    const user = userEvent.setup()
    renderSignup('consumer')
    await user.type(screen.getByLabelText(new RegExp(en.signup.referral.label)), 'k7q-2xp')
    await fillAndSubmit(user)
    await waitFor(() => expect(signUpMock).toHaveBeenCalledTimes(1))
    expect(signUpMock.mock.calls[0][2]).toMatchObject({ role: 'consumer', referral_code: 'K7Q2XP', accepted_legal: true })
  })

  it('no code → no referral_code key at all', async () => {
    const user = userEvent.setup()
    renderSignup('consumer')
    await fillAndSubmit(user)
    await waitFor(() => expect(signUpMock).toHaveBeenCalledTimes(1))
    expect(signUpMock.mock.calls[0][2]).not.toHaveProperty('referral_code')
  })

  it('an unknown code warns but never blocks the signup', async () => {
    lookupMock.mockResolvedValue(null)
    const user = userEvent.setup()
    renderSignup('consumer')
    await user.type(screen.getByLabelText(new RegExp(en.signup.referral.label)), 'ZZZZZZ')
    expect(await screen.findByText(en.signup.referral.unknown)).toBeInTheDocument()
    await fillAndSubmit(user)
    await waitFor(() => expect(signUpMock).toHaveBeenCalledTimes(1))
  })
})

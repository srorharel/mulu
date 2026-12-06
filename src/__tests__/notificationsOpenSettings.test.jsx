// "Open Settings" in notification settings (shown when the OS blocks notifications).
// Regression: it called App.openUrl, which @capacitor/app does not have, so on
// Android the button did nothing. It now calls the in-app AppSettings plugin
// (AppSettingsPlugin.java) and shows a toast if Android can't open any settings.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const native = vi.hoisted(() => ({
  platform: 'android',
  openNotificationSettings: vi.fn(async () => {}),
  registerPlugin: vi.fn(),
}))
const toast = vi.hoisted(() => vi.fn())

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => native.platform,
    isNativePlatform: () => native.platform !== 'web',
  },
  registerPlugin: (name) => {
    native.registerPlugin(name)
    return { openNotificationSettings: native.openNotificationSettings }
  },
}))
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    checkPermissions: vi.fn(async () => ({ receive: 'denied' })),
    requestPermissions: vi.fn(),
    register: vi.fn(),
    addListener: vi.fn(),
  },
}))
vi.mock('../lib/supabase.js', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) }),
  },
}))
vi.mock('../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../components/ui/Toast.jsx', () => ({ useToast: () => toast }))

import { I18nextProvider, initReactI18next } from 'react-i18next'
import i18next from 'i18next'
import he from '../i18n/locales/he.json'
import NotificationsSection from '../components/settings/NotificationsSection.jsx'
import { openAppNotificationSettings } from '../lib/appSettings.js'

// Real Hebrew copy, so the test also proves the new error string exists.
const i18n = i18next.createInstance()
i18n.use(initReactI18next).init({ resources: { he: { translation: he } }, lng: 'he', fallbackLng: 'he' })
const renderSection = () => render(
  <I18nextProvider i18n={i18n}><NotificationsSection /></I18nextProvider>,
)

describe('NotificationsSection — Open Settings (OS denied)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    native.platform = 'android'
    native.openNotificationSettings.mockImplementation(async () => {})
  })

  it('Android: opens the native AppSettings plugin', async () => {
    const user = userEvent.setup()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'פתחו הגדרות' }))
    expect(native.registerPlugin).toHaveBeenCalledWith('AppSettings')
    expect(native.openNotificationSettings).toHaveBeenCalledTimes(1)
    expect(toast).not.toHaveBeenCalled()
  })

  it('Android: shows a how-to toast when no settings screen can be opened', async () => {
    native.openNotificationSettings.mockRejectedValueOnce(new Error('Could not open app settings'))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    renderSection()
    await user.click(await screen.findByRole('button', { name: 'פתחו הגדרות' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith(
      expect.stringContaining('MULU'), 'error',
    ))
    err.mockRestore()
  })

  it('openAppNotificationSettings is a no-op off Android (web, iOS)', async () => {
    for (const p of ['web', 'ios']) {
      native.platform = p
      await expect(openAppNotificationSettings()).resolves.toBe(false)
    }
    expect(native.openNotificationSettings).not.toHaveBeenCalled()
  })
})

// iOS shell contract — pins the native iPhone settings and the iOS push gate.
//
// Why each one matters (all found in the Dec 2026 pre-TestFlight check):
//  • Capacitor iOS defaults the web view to contentInset "never" = full-screen under
//    the clock/notch and the home indicator. Android insets natively, so the web
//    layout has no top safe-area padding. "always" makes iOS behave like Android.
//    Do NOT add viewport-fit=cover without also padding every screen header.
//  • Without a light UIUserInterfaceStyle + backgroundColor, an iPhone in system
//    dark mode paints the status-bar strip black with white text over a light app.
//  • iPhone-only, portrait-only: the layouts are not designed for landscape.
//  • iOS push isn't wired (IOS_SETUP.md §5): iOS must not prompt for notification
//    permission or show push settings until IOS_PUSH_READY flips.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { render } from '@testing-library/react'

const __dirname = dirname(fileURLToPath(import.meta.url))
const root = (p) => resolve(__dirname, '../../', p)
const read = (p) => readFileSync(root(p), 'utf-8')

const platform = vi.hoisted(() => ({ name: 'ios', native: true }))
const push = vi.hoisted(() => ({
  requestPermissions: vi.fn(async () => ({ receive: 'granted' })),
  register: vi.fn(async () => {}),
  addListener: vi.fn(),
  createChannel: vi.fn(async () => {}),
  checkPermissions: vi.fn(async () => ({ receive: 'granted' })),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    getPlatform: () => platform.name,
    isNativePlatform: () => platform.native,
  },
}))
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: push }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }))
vi.mock('../lib/supabase.js', () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: null } })) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }) }),
  },
}))
vi.mock('../context/AuthContext.jsx', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('../components/ui/Toast.jsx', () => ({ useToast: () => vi.fn() }))

describe('iOS native shell settings', () => {
  it('capacitor.config insets the iOS web view like Android (contentInset always) on a light background', () => {
    const cfg = JSON.parse(read('capacitor.config.json'))
    expect(cfg.ios?.contentInset).toBe('always')
    expect(cfg.ios?.backgroundColor).toMatch(/^#f/i)
  })

  it('index.html does not opt into viewport-fit=cover (would double the iOS insets)', () => {
    expect(read('index.html')).not.toMatch(/viewport-fit\s*=\s*cover/)
  })

  it('Info.plist forces light mode, portrait only, and keeps the encryption exemption', () => {
    const plist = read('ios/App/App/Info.plist')
    expect(plist).toMatch(/<key>UIUserInterfaceStyle<\/key>\s*<string>Light<\/string>/)
    const orientations = plist.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? ''
    expect(orientations).toContain('UIInterfaceOrientationPortrait')
    expect(orientations).not.toMatch(/Landscape/)
    expect(plist).toMatch(/<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/)
  })

  // Apple ITMS-90683 (Dec 2026): @capacitor/geolocation's bundled
  // IONGeolocationLib references requestAlwaysAuthorization, so App Store
  // Connect's static scan demands the "Always" purpose string even though the
  // plugin only ever requests .whenInUse. Keep both keys, and keep location out
  // of UIBackgroundModes so the "only while open" wording stays true.
  it('Info.plist has both location purpose strings and no background location mode', () => {
    const plist = read('ios/App/App/Info.plist')
    expect(plist).toMatch(/<key>NSLocationWhenInUseUsageDescription<\/key>\s*<string>[^<]+<\/string>/)
    expect(plist).toMatch(/<key>NSLocationAlwaysAndWhenInUseUsageDescription<\/key>\s*<string>[^<]+<\/string>/)
    const modes = plist.match(/<key>UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? ''
    expect(modes).not.toMatch(/<string>location<\/string>/)
  })
})

// iOS 27 stops apps built with the iOS 27 SDK at launch unless they adopt the
// UIScene lifecycle (TestFlight build 1.0 (3) crashed on open on iOS 27.0.1).
// Capacitor 8.5+ supports it; the app project needs the 3 pieces below.
describe('iOS UIScene lifecycle (required by the iOS 27 SDK)', () => {
  it('@capacitor/ios and @capacitor/cli are >= 8.5 (SceneDelegateProxy)', () => {
    const pkg = JSON.parse(read('package.json'))
    for (const name of ['@capacitor/ios', '@capacitor/cli', '@capacitor/core']) {
      const spec = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name]
      const [maj, min] = spec.replace(/^[^\d]*/, '').split('.').map(Number)
      expect(maj > 8 || (maj === 8 && min >= 5), `${name} ${spec}`).toBe(true)
    }
  })

  it('Info.plist declares a single-scene manifest with SceneDelegate and no scene storyboard', () => {
    const plist = read('ios/App/App/Info.plist')
    expect(plist).toMatch(/<key>UIApplicationSceneManifest<\/key>/)
    expect(plist).toMatch(/<key>UIApplicationSupportsMultipleScenes<\/key>\s*<false\/>/)
    expect(plist).toMatch(/<key>UISceneDelegateClassName<\/key>\s*<string>\$\(PRODUCT_MODULE_NAME\)\.SceneDelegate<\/string>/)
    // SceneDelegate builds the window in code; a scene storyboard would create a 2nd bridge VC.
    expect(plist).not.toMatch(/UISceneStoryboardFile/)
  })

  it('SceneDelegate creates the Capacitor bridge and forwards to SceneDelegateProxy', () => {
    const swift = read('ios/App/App/SceneDelegate.swift')
    expect(swift).toMatch(/class SceneDelegate: UIResponder, UIWindowSceneDelegate/)
    expect(swift).toMatch(/rootViewController = CAPBridgeViewController\(\)/)
    expect(swift).toMatch(/SceneDelegateProxy\.shared\.scene\(scene, willConnectTo:/)
    expect(swift).toMatch(/SceneDelegateProxy\.shared\.scene\(scene, openURLContexts:/)
  })

  it('AppDelegate hands scene connections to SceneDelegate', () => {
    const swift = read('ios/App/App/AppDelegate.swift')
    expect(swift).toMatch(/configurationForConnecting connectingSceneSession: UISceneSession/)
    expect(swift).toMatch(/config\.delegateClass = SceneDelegate\.self/)
  })

  it('SceneDelegate.swift is compiled into the App target', () => {
    const pbx = read('ios/App/App.xcodeproj/project.pbxproj')
    expect(pbx).toMatch(/\/\* SceneDelegate\.swift \*\/ = \{isa = PBXFileReference;/)
    expect(pbx).toMatch(/\/\* SceneDelegate\.swift in Sources \*\/ = \{isa = PBXBuildFile;/)
    const sources = pbx.match(/isa = PBXSourcesBuildPhase;[\s\S]*?files = \(([\s\S]*?)\);/)?.[1] ?? ''
    expect(sources).toContain('SceneDelegate.swift in Sources')
  })
})

describe('iOS push gate (IOS_PUSH_READY = false)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    platform.native = true
  })

  it('iOS: initNotifications never asks for notification permission', async () => {
    platform.name = 'ios'
    const { initNotifications, nativePushSupported } = await import('../lib/notifications.js')
    expect(nativePushSupported()).toBe(false)
    await initNotifications({ navigate: vi.fn(), showToast: vi.fn() })
    expect(push.requestPermissions).not.toHaveBeenCalled()
    expect(push.register).not.toHaveBeenCalled()
  })

  it('Android: initNotifications still requests permission and registers', async () => {
    platform.name = 'android'
    const { initNotifications, nativePushSupported } = await import('../lib/notifications.js')
    expect(nativePushSupported()).toBe(true)
    await initNotifications({ navigate: vi.fn(), showToast: vi.fn() })
    expect(push.requestPermissions).toHaveBeenCalledTimes(1)
    expect(push.register).toHaveBeenCalledTimes(1)
  })

  it('iOS: the notification settings section renders nothing', async () => {
    platform.name = 'ios'
    const { default: NotificationsSection } = await import('../components/settings/NotificationsSection.jsx')
    const { container } = render(<NotificationsSection />)
    expect(container).toBeEmptyDOMElement()
  })
})

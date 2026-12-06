import { Capacitor, registerPlugin } from '@capacitor/core'

// Native "open this app's settings" — in-app Android plugin
// (android/app/src/main/java/com/muluwash/app/AppSettingsPlugin.java).
// @capacitor/app has no such API: the old App.openUrl({ url: 'package:…' }) call
// was a method that doesn't exist, so the "Open Settings" button did nothing.
//
// Registered lazily so modules that merely import this file don't need a
// registerPlugin mock in tests.
let plugin = null
function getPlugin() {
  if (!plugin) plugin = registerPlugin('AppSettings')
  return plugin
}

/**
 * Opens MULU's notification settings (Android 8+) or its app-info page.
 * Resolves true when a settings screen was opened, false where it isn't
 * supported (web; iOS — iOS push is gated off, see IOS_PUSH_READY). Rejects if
 * Android couldn't open any settings screen.
 */
export async function openAppNotificationSettings() {
  if (Capacitor.getPlatform() !== 'android') return false
  await getPlugin().openNotificationSettings()
  return true
}

# IOS_SETUP.md

How to build, sign, and ship the **MULU** iOS app **without owning a Mac** (builds run on Codemagic's cloud Macs). Companion to `STORE_COMPLIANCE.md`.

- **Bundle id:** `com.muluwash.app` (same as Android; must match the App Store Connect app)
- **Capacitor:** 8.x, **Swift Package Manager** (no CocoaPods / `pod install`)
- **Project:** `ios/App/App.xcodeproj`, scheme `App`
- **CI:** `codemagic.yaml` → workflow `ios-release`

The `ios/` target is already scaffolded and committed. Web assets (`ios/App/App/public`) and `GoogleService-Info.plist` are gitignored — CI regenerates the web assets via `npm run build && npx cap sync ios`.

---

## 1. What's already done (in the repo)
- `ios/` Xcode project created (Capacitor 8 / SPM).
- `ios/App/App/Info.plist` has the required usage strings: location (when-in-use), camera, photo library (+ add), and `UIBackgroundModes: remote-notification` for push.
- `codemagic.yaml` has an `ios-release` workflow (build IPA → TestFlight) and an `android-release` workflow (signed AAB).

## 2. Apple-side setup (you, once)
1. ~~**Enroll** in the Apple Developer Program~~ — **DONE (approved by Dec 2026) as an *individual*** → the App Store lists **"Harel Sror"** as the seller. (The web checkout kept silently cancelling the $99 order; paying via the **Apple Developer app on iPhone** is what worked. Apple support can convert individual → organization later if needed.)
2. Register the App ID `com.muluwash.app` (Certificates, Identifiers & Profiles → Identifiers), then in **App Store Connect** create the app with that bundle id (primary language Hebrew).
3. On the **App ID** (Certificates, Identifiers & Profiles), enable the **Push Notifications** capability.
4. Create an **APNs Auth Key** (`.p8`) — needed for push (and later for FCM, see §5).
5. Fill the **App Privacy** form using `STORE_COMPLIANCE.md §5` (no tracking; all data "linked to you", used for app functionality/support).
6. Prepare **screenshots** at the required iPhone sizes (and iPad if you keep iPad support — Info.plist currently allows iPad orientations; decide if you support iPad or set it iPhone-only).

## 3. Codemagic setup (you, once — in the Codemagic UI)
1. **Teams → Integrations → App Store Connect:** add an API key (Issuer ID, Key ID, `.p8`). Name it **`MULU ASC API Key`** (referenced in `codemagic.yaml`). Create the key in App Store Connect → Users and Access → Integrations; the `.p8` downloads **only once**.
2. **Environment variables → group `mulu_env`** (required — `.env` is gitignored, so the cloud build can't see it): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (Secret), `VITE_ENABLE_INAPP_CALLS=true`, `VITE_ENABLE_PAYMENTS=false` — same values as your local `.env`. The workflow's first step fails the build if they're missing, rather than shipping an app with no backend.
3. **Code signing identities:** create an **Apple Distribution certificate** and an **App Store provisioning profile** for `com.muluwash.app`, so `ios_signing` / `xcode-project use-profiles` find a match (otherwise: "No matching profiles found").
4. Connect the repo, pick the `ios-release` workflow, and run it. **Codemagic builds from GitHub `main`** — push local changes first.
5. Successful builds upload to **TestFlight** and reach the internal group ("MULU team"). Install via the TestFlight app to test on a real iPhone (your no-Mac test path). `submit_to_testflight` is **`false`** (Dec 2026): `true` additionally submits each build to Apple's **beta review**, which is needed only for **external** testers. TestFlight Test Information is already filled in (contact, feedback email, notes); the demo-account password still has to be typed in App Store Connect before turning it back on.

For Android in the same file (`android-release`): upload your upload keystore under **Code signing identities → Android keystores** with reference name **`mulu_keystore`**.

## 4. App Review prep (two-sided marketplace)
- Provide **demo logins** in App Review notes: a **consumer** account and a **pre-approved washer** account (so the reviewer can see the washer side without manual verification). Seed a reviewable job/flow.
- In App Review notes, **list the native features** (camera capture, GPS matching/arrival, push) to pre-empt a Guideline 4.2 "minimum functionality / web wrapper" rejection.

## 5. ⚠️ iOS push: store an FCM token on iOS (REQUIRED before iOS push works)

**The backend needs no change.** `send-notification` already sends via FCM HTTP v1
with an `apns` block (it branches on `platform === 'ios'`), so FCM relays to APNs —
*as long as the stored token is an FCM registration token*.

The gap is purely client-side: on iOS, `@capacitor/push-notifications` returns the
raw **APNs** token, but FCM needs an **FCM registration** token. Fix = obtain the FCM
token on iOS and store *that* in `device_tokens` (platform `'ios'`).

Exact steps:
1. In the **Firebase console**, add an **iOS app** (bundle id `com.muluwash.app`),
   upload your **APNs Auth Key** (`.p8`) under Cloud Messaging, and download
   `GoogleService-Info.plist`. Add it to the iOS app — it's gitignored, so provide it
   to Codemagic as a secure environment file (or keep it in a private store).
2. `npm i @capacitor-firebase/messaging` and migrate `src/lib/notifications.js` from
   `@capacitor/push-notifications` to `@capacitor-firebase/messaging`
   (`requestPermissions` / `getToken` / `addListener('tokenReceived' |
   'notificationReceived' | 'notificationActionPerformed')` / `createChannel`). This
   plugin returns FCM tokens on **both** Android and iOS, so the backend and the
   Android path keep working unchanged.
3. Keep `device_tokens.platform` accurate (`'ios'` | `'android'`) so the function
   selects the right `apns` / `android` block.

4. **Then flip `IOS_PUSH_READY` to `true`** in `src/lib/notifications.js` (it currently keeps iOS from asking for notification permission and hides the notification settings on iOS), add the Push Notifications capability + an `App.entitlements` with `aps-environment`, and update `iosShell.contract.test.jsx`.

⚠️ **Why this isn't done yet:** it (a) needs the Firebase iOS app + `GoogleService-Info.plist`
you haven't created, (b) replaces the push plugin on the **working Android** path, and
(c) can only be verified on a real device (TestFlight for iOS, a device build for
Android). So it must be done as a focused change **tested on devices before merging** —
not blind. `src/lib/notifications.js` is the only client file to change; no backend edit.

## 6. Local sync convenience (optional, Windows)
You can't build iOS locally, but you can keep the iOS project in sync after web changes:
```
npm run build
npx cap sync ios
```
Then commit `ios/` changes and let Codemagic build.

## 7. Remaining iOS checklist
- [x] Apple Developer enrollment (individual — seller "Harel Sror")
- [ ] App ID + App Store Connect app (`com.muluwash.app`)
- [ ] Codemagic App Store Connect API key integration (`MULU ASC API Key`)
- [ ] Codemagic env group `mulu_env` (Supabase URL/key + flags)
- [ ] Codemagic distribution certificate + App Store provisioning profile
- [ ] First `ios-release` build → TestFlight, install + smoke-test on iPhone
- [ ] App Review risks: scaffold checkout placeholder ("כאן ייטען עמוד הסליקה המאובטח", Guideline 2.1) + demo video of the washer flow (reviewer is outside Holon) — see STORE_LISTING.md §7
- [ ] App Privacy form (STORE_LISTING.md §5), age rating, availability Israel-only, review notes (Apple version, §7)
- [ ] Later: Push Notifications capability + APNs key + FCM↔APNs bridging (§5) so iOS push delivers
- [x] iOS app icon set + launch screen + screenshots (`store-assets/`)
- [x] iPhone-only (`TARGETED_DEVICE_FAMILY = 1`)

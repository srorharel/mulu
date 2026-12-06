# LAUNCH_CHECKLIST.md — MULU main app → Google Play + App Store

Single ordered runbook for shipping the **consumer/washer app** (`com.muluwash.app`).
Support + admin apps stay on Vercel and are out of scope. Ordered by dependency — do the
sections top to bottom. `[x]` = done in the repo; `[ ]` = your action.

Companions: `STORE_COMPLIANCE.md` (policy reasoning), `STORE_LISTING.md` (copy),
`STORE_DATA_SAFETY.md` (console fill-in), `IOS_SETUP.md` (Apple/CI), `NOTIFICATIONS_TESTING.md`.

---

## 0. Repo readiness (DONE)

- [x] Capacitor 8, targetSdk 36 / minSdk 24 (clears Play's Aug-31-2026 rule)
- [x] Android upload keystore generated → `android/app/mulu-upload.jks` + `android/key.properties` (gitignored)
- [x] Release signing wired in `android/app/build.gradle`; `release-android.ps1` builds the AAB
- [x] iOS project (SPM), Info.plist usage strings, app icon, launch screen; `codemagic.yaml` iOS+Android workflows
- [x] iOS set to iPhone-only (no iPad screenshots needed); CI bumps build number per upload
- [x] Account-deletion flow + public `/account/delete`; UGC report/block; geofence (Holon); pricing safe
- [x] `npm run lint` clean; support email standardized to `support@muluwash.com`; friendly booking-error
- [x] `STORE_DATA_SAFETY.md` console fill-in guide written

---

## 1. Back up the signing key (DO NOW — irreversible if lost)

- [ ] Copy `android/app/mulu-upload.jks` + the password from `android/key.properties` to a
      password manager / offline backup. **Losing either = you can never update the app.**
- [x] (Codemagic) Upload the same `.jks` as Android signing identity `mulu_keystore` — done 2026-07-06
      (uploaded twice by accident; delete one duplicate in Settings → Code signing identities → Android keystores).

---

## 2. Build the upload artifacts

- [x] **Android signed AAB:** rebuilt 2026-07-06 → `Mulu-release.aab` (7.9 MB,
      versionCode 1321424, versionName 1.0.0) — under the NEW package id `com.muluwash.app`
      (renamed from com.sparklego.app pre-first-upload; Firebase apps re-registered).
      Rebuild any time with `./release-android.ps1` (versionCode auto-increments).
- [ ] **iOS build:** trigger Codemagic `ios-release` (needs §4 Apple setup first) → TestFlight.

---

## 3. Google Play Console

> Status 2026-07-06: account verified (MULU L.T.D, personal, id 9088155433857799255). App created
> (`com.muluwash.app`, Hebrew, free). AAB 1321424 LIVE on **Internal testing** with tester list
> "MULU internal testers" (srorharel26@ + muluwash@). Opt-in:
> https://play.google.com/apps/internaltest/4701566763001251966

- [x] Create the app — done 2026-07-06 (category set later in store settings).
- [x] **App signing:** enrolled in Play App Signing at app creation.
- [ ] **Data safety** form — use `STORE_DATA_SAFETY.md §A` (Payment-info row pending §6).
- [ ] **Content rating** (IARC) questionnaire — declare UGC + report/block (expect Teen).
- [ ] **Target audience**, **Ads = No**, **News = No**.
- [ ] **Data deletion** URL: `https://muluwash.com/account/delete`.
- [ ] **Privacy Policy** URL: `https://muluwash.com/legal/privacy`.
- [ ] Store listing copy from `STORE_LISTING.md`; upload graphics (§5).
- [ ] App access / testing instructions: review demo accounts (§7).
- [x] Upload AAB to **Internal testing** — done 2026-07-06 (`Mulu-release.aab` 1321424, published, testers attached).
- [x] **ALL console forms done (2026-07-06/07):** privacy policy, App access (demo accounts),
      Ads=No, content rating (IARC, submitted), target audience 18+, Data safety (via CSV import,
      all 10 data types, no sharing, deletion URLs), advertising ID=No, government=No,
      financial features=none, health=none, store settings (category **מכוניות וכלי רכב** + contact
      support@muluwash.com / +972523008350 / muluwash.com), listing text (he) saved as draft.
      **NB: the category silently reverted once and had to be re-saved 2026-07-07 — re-verify it stuck.**
- [ ] **User: upload 8 graphics** to the main store listing (staged in Downloads/mulu-store-assets):
      play-icon-512, play-feature-1024x500 (חולון removed), 5 screenshots (01-05, חולון removed from 01+02).
      Then שמירה on the listing.
- [x] **✅ GOOGLE REVIEW APPROVED — PUBLISHED 2026-07-09.** The Alpha closed-testing track is **פעיל /
      ACTIVE**: latest version 1321424 (1.0.0), 1 country (Israel). Submitted 2026-07-07 (13 changes:
      store listing + data safety + closed release), approved within ~2 days. No pending changes.
      Track id 4699526643500741399. Release notes needed `<iw-IL>...</iw-IL>` tags (not he-IL).
      Share/install link for testers: `https://play.google.com/store/apps/details?id=com.muluwash.app`
- [x] **Testers switched to Google Groups mode 2026-07-09** (was email-list, which required pasting each
      address). Group: **`mulu-testers@googlegroups.com`** (created under muluwash@gmail.com, "anyone can
      join"). Change submitted to review. Now anyone who joins the group gets tester access automatically —
      no console edits per person.
- [ ] **⚠ HARD GATE remaining — production access (personal account):** needs **≥12 testers × ≥14
      consecutive days** on the closed track. **USER: recruit 12 people** → they join the Google Group,
      then opt in at `https://play.google.com/apps/testing/com.muluwash.app` and keep the app installed
      14 days. Recruiting channels: r/AndroidClosedTesting, r/googleplaytesting, Telegram/Discord
      "closed testing exchange" groups, paid tester services (~$20-60), Israeli dev FB groups.
      ⚠ Do NOT use fake/self-created accounts — detectable, risks account termination.
      Alternative worth one support ticket: MULU L.T.D is a real registered company — **organization
      accounts are EXEMPT from this rule**; ask Play support whether the personal account can convert.

---

## 4. Apple — App Store Connect (hard blockers, account-side)

- [x] Apple Developer Program enrollment — **approved (Dec 2026), individual** (seller "Harel Sror").
      Codemagic app **`MULU`** (renamed from `sparklego`, repo URL synced to `github.com/srorharel/mulu`)
      is connected with `codemagic.yaml` detected.
- [ ] Codemagic env group **`mulu_env`** (VITE_SUPABASE_URL / _ANON_KEY, VITE_ENABLE_INAPP_CALLS=true,
      VITE_ENABLE_PAYMENTS=false) — `.env` is gitignored; without it the iOS build has no backend.
- [ ] Codemagic code signing: Apple Distribution certificate + App Store profile for `com.muluwash.app`.
- [ ] Create app in ASC with bundle id `com.muluwash.app`.
- [ ] Codemagic → add App Store Connect API key integration named exactly **`MULU ASC API Key`**.
- [ ] (For push later) Enable Push Notifications capability + APNs key on the App ID.
- [ ] **App Privacy** form — use `STORE_DATA_SAFETY.md §B`.
- [ ] Upload iPhone 6.7" + 6.5" screenshots (no iPad needed — iPhone-only).
- [ ] App Review notes: list native features (location/camera/calls) to avoid a 4.2 web-wrapper rejection; include demo accounts (§7).
- [ ] Submit a TestFlight build, then submit for review.

---

## 5. Store graphics (DONE — in `store-assets/`, dimensions verified 2026-07-06)

- [x] Play: `play-icon-512.png` (512×512), `play-feature-1024x500.png` (1024×500),
      5 phone screenshots `01-home` … `05-complete` (1290×2796).
- [x] Apple: `icon-1024.png` (1024×1024 marketing icon); the same 1290×2796 screenshots
      are the iPhone 6.7" size (ASC auto-scales for smaller displays — one size suffices).

---

## 6. Payment processor (blocks the Payment-info privacy rows)

- [ ] Choose the external card processor; confirm whether card data touches MULU servers.
- [ ] Update the Payment-info row in `STORE_DATA_SAFETY.md §A/§B` and the consoles accordingly.

---

## 7. Backend / data prep (live project `fpwshpvixtgaygkuxajy`)

- [x] **Re-seed review accounts** — done 2026-07-06 (`scripts/seed-review-accounts.mjs`):
      `review.consumer@muluwash.com` (+ default vehicle) + pre-approved `review.washer@muluwash.com` (`MuluReview!2026`).
- [x] Confirm legal docs are **published** (`is_current`) in prod — verified 2026-07-06:
      consumer_terms he v5, privacy_policy he v5, washer_terms he v2.
- [ ] Verify push backend secrets are set (`TRIGGER_SECRET`, `FCM_SERVICE_ACCOUNT_JSON`,
      `app.settings.*`) — a `TRIGGER_SECRET` mismatch silently drops all pushes. Run `NOTIFICATIONS_TESTING.md §1`.
- [ ] If masked calls stay ON: confirm `notify-call` + `send-notification` (with `incoming_call`) are deployed.

---

## 8. Final pre-submit verification

- [x] Open and confirm real content (not 404/homepage): `muluwash.com/legal/privacy`, `/legal/terms`,
      `/account/delete`, `/accessibility` — all 200 (2026-07-06); page content backed by the
      published legal docs verified in §7.
- [ ] Device-test runtime permission prompts (location/camera/notifications) on Android 13+ and 15 (edge-to-edge).
- [ ] Smoke-test the demo accounts end-to-end (book → accept → complete) on a real device.
- [ ] Confirm shipped binary permissions match the Data-safety/App-Privacy declarations.

---

## Known-deferred (OK to ship without — documented)

- iOS push (FCM↔APNs bridging) — no `GoogleService-Info.plist` yet; don't advertise push in the iOS listing.
- CallKit/full-screen lock-screen ring.
- SMS phone-verification (flag OFF, no SMS provider).
- **Accessibility-coordinator placeholders** in `mulu-site-src/src/lib/content.js` — Israeli legal
  requirement, intentionally left for you to fill (name/phone/email/address/date), then rebuild+redeploy the site.

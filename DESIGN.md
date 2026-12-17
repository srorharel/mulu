# DESIGN.md

Single source of truth for all visual and UX decisions in MULU. Every UI change must conform to this document. If a design request conflicts with a rule here, surface the conflict rather than silently complying — see §17.

> **MULU Fresh (Dec 2026).** The app was restyled from "glass over a green mesh" to a flat, high-contrast system: **Heebo** type (Hebrew + Latin), a **green / ink / white** palette (brand-green fills always carry **ink** text), a flat `#F2F5F3` canvas with solid white cards, a **floating ink tab bar**, and pill buttons. Approved by the owner from a design-canvas preview before implementation. The sections below reflect it.

---

## 1. Brand & voice

MULU is a utility: fast, practical, trustworthy. Think Wolt or Bolt, not Soho House. The visual language is clean and direct — the green is confident, not soft or pastel. Information is presented densely enough to be immediately scannable outdoors, in sunlight, one-handed.

What MULU is NOT: luxury, playful-childish, eco-preachy, or corporate-cold. No decorative flourishes that slow the user down.

---

## 2. Architecture: two visual modes

The app has two visual modes. Originally role-based (consumer always light, washer dark), the split was relaxed in ADR-023 (consumers can opt into dark) and then **defaulted to light for everyone in ADR-044** — dark is now opt-in only, with no role-based default.

| Mode | Who | Trigger | Palette style |
|------|-----|---------|---------------|
| **Light (default, all roles)** | Everyone unless they opt out | Default when `display_preference` unset | Consumer: concrete Tailwind classes (`neutral-*`, `primary-*`). Washer: semantic token classes (`text-ink`, `bg-surface`, `border-edge`) |
| **Consumer (dark, opt-in)** | Customers who enable dark mode | `display_preference = 'dark'` via Settings | Same concrete classes — `dark:` variants in progress (see ADR-023) |
| **Washer (dark, opt-in)** | Washers who prefer dark | `display_preference = 'dark'` via Washer Settings | Same semantic token classes |

As of ADR-044, `profile.display_preference` drives theme for both roles and the default is **light for every role** when `display_preference` is unset. Dark is only ever applied on an explicit `display_preference = 'dark'`.

**Rule:** Consumer pages use concrete palette classes. Washer pages use semantic token classes. Never mix the two systems on the same screen. Profile.jsx is the only shared page — it conditionally wraps in `.dark` based on role.

> **Note:** Consumer dark-mode `dark:` variant coverage is in progress. See "Consumer dark-mode completion" in DECISIONS.md open follow-ups.

### Consumer screen pattern (flat canvas, one bold card)

Consumer screens sit on `.bg-mesh`, which is now a **flat** `var(--color-surface)` canvas (`#F2F5F3`; the class name is kept so every page picks it up). Content is organized into solid white cards (`GlassCard`), one card per logical group. **Each screen gets at most one bold card**: the brand-green hero (Home booking CTA) or a dark ink card (live wash, History year summary). Home's header is avatar + greeting at the start and the `WashMark` logo tile at the end. The booking flow (`/book`) is a **focused flow**: back button + title, no tab bar, and a floating pay bar.

### Washer screen pattern (map + floating chrome)

The washer dashboard is a full-screen `WorkerMap` (Leaflet; tiles follow theme — CartoDB `dark_all` in dark, `light_all` in light). All UI floats above it:
- **Top-start:** `OnlinePill` — dark glass pill containing the washer avatar, online/offline status, and menu trigger.
- **Top-end:** Earnings widget — dark glass chip showing today's earnings (currently a placeholder; see §3 planned features).
- **Bottom:** `JobDrawer` — a draggable glass bottom sheet that collapses to 120px and expands to 80% of viewport height for the job list, or fully to 100% for the active-job panel.
- No `BottomNav` on washer routes. `--nav-height` is set to `env(safe-area-inset-bottom, 0px)` by `[data-layout="washer"]`.

### Screen inventory

| Screen | Route | Role | Visual mode | Layout shell |
|--------|-------|------|-------------|--------------|
| Landing | `/` | public | light | `bg-mesh`, `GlassCard` |
| Login | `/login` | public | light | `bg-mesh`, `GlassCard` |
| SignUp | `/signup` | public | light | `bg-mesh`, `GlassCard` |
| Consumer Home | `/home` | consumer | light | `PageShell`, `bg-mesh`, card-per-section |
| Order Tracking | `/order/:id` | consumer | light | Full-height, `MapBG` + bottom sheet (no `PageShell`) |
| Order History | `/history` | consumer | light | `PageShell`, `bg-mesh`, grouped list |
| Profile | `/profile` | consumer + washer | light / dark | `PageShell` |
| Washer Dashboard | `/washer` | washer | light / dark | `WasherMapShell`, full-screen `WorkerMap` |
| Active Job | (within Dashboard) | washer | light / dark | `JobDrawer` expanded, no separate route |
| Job Detail | `/washer/job/:id` | washer | light / dark | `WasherShell` |
| Earnings | `/washer/earnings` | washer | light / dark | `WasherShell` |
| Settings | `/washer/settings` | washer | light / dark | `WasherShell` |
| Support | `/support` | consumer + washer + agent | light / dark | `PageShell` |

---

## 3. Color system

### Theme resolution

Theme is resolved in this priority order (`src/lib/resolveTheme.js`):
1. **Explicit user preference** — `display_preference` field on the `profiles` table
2. **Default — light for every role** (ADR-044). No role-based dark default.
3. **System `prefers-color-scheme`** — fallback only in the brief window before a profile has loaded

Every component that conditionally applies theme styles must resolve through a single `useTheme()` hook (`src/hooks/useTheme.js`). Components never read `profile.role` to make visual decisions.

**`WasherMapShell`:** Resolves theme through `useTheme()` and applies `.dark` conditionally — the same canonical shell pattern as `WasherShell`. The tile source switches via `mapTiles(isDark)` in `src/lib/mapTheme.js` (CartoDB `dark_all` in dark, `light_all` / Positron in light). Floating overlays (JobDrawer, WasherMenu, OnlinePill, EarningsWidget) use semantic tokens and adapt automatically when `.dark` flips. The non-map shell (`WasherShell`) continues to respect `display_preference` for Earnings, Settings, Shop, and Support.

### Primary palette (green)

Defined in `tailwind.config.js`. `primary-500` is the logo green.

| Token | Hex | Allowed uses |
|-------|-----|-------------|
| `primary-50` | `#ECFAF1` | Icon tiles, soft buttons (`.btn-soft`), chip backgrounds, live-row tint |
| `primary-100` | `#D3F3DF` | Avatar circles, live status chip background |
| `primary-200` | `#A8E7C0` | Decorative borders only |
| `primary-300` | `#7DDBA1` | Decorative only, NOT for text |
| `primary-400` | `#4ED487` | Icons on dark ink surfaces |
| `primary-500` | `#2FC46C` | **Brand fill**: primary buttons, hero card, step dots, progress, map route (dark tiles). **Always with ink text (`text-onbrand`, 7.8:1).** Also green accents on ink surfaces (tab bar active state) |
| `primary-600` | `#1DA85A` | Hover/pressed fill for 500; map route on light tiles |
| `primary-700` | `#0F8544` | **Green text and icons on white** (4.7:1): links, "change" actions |
| `primary-800` | `#0A6A36` | Text on `primary-50`/`100` tints (6:1+) |
| `primary-900` | `#064A26` | Secondary text on the brand-green hero |

`onbrand` (`#0F1A14`) is a fixed ink for text/icons on a green fill; it does not flip in dark mode.

**Forbidden:** white text on `primary-500`/`600` (2.3–3.1:1, fails AA). `primary-500`/`600` as a text color on white (use 700). Gradient fills on buttons or cards.

### Semantic tokens (both modes)

Defined as CSS variables in `src/index.css`, mapped in `tailwind.config.js`. Use these on washer screens instead of concrete palette classes. Also used for theming shared components on consumer screens where dark support is needed.

| Token | Light value | Dark value | Use |
|-------|-------------|------------|-----|
| `bg-surface` | `#F2F5F3` | `#0B1410` | Page canvas |
| `bg-surface-elevated` | `#FFFFFF` | `#16211B` | Cards, sheets, nav surfaces |
| `bg-glass` | `#FFFFFF` (solid) | `#16211B` | `GlassCard` + inline card surfaces (no longer translucent) |
| `border-glass-border` | `#E3E9E5` | `rgba(255,255,255,0.08)` | Card borders |
| `text-ink` | `#0F1A14` | `#EEF3F0` | Primary text |
| `text-ink-muted` | `#4D5C54` (7:1) | `#A7B4AC` | Secondary text |
| `text-ink-subtle` | `#6B7A71` (4.5:1) | `#7D8C84` | Hints, captions, placeholders |
| `border-edge` | `#E3E9E5` | `#26332C` | Dividers, card borders, tracks |
| `text-accent` / `bg-accent` | `#2FC46C` | `#2FC46C` | Brand green (fills, dark-mode text). **Not** for text in light mode: use `text-primary-700 dark:text-accent` |
| `bg-accent-muted` | `rgba(47,196,108,0.12)` | `rgba(47,196,108,0.16)` | Tinted green backgrounds (pair with `text-primary-800`) |

**Washer light mode dimming:** washer light shells use dimmed green-grey surfaces (`--color-surface: #E2E7E4`, `--color-surface-elevated: #F4F6F5`, `--color-edge: #D5DDD8`, drawer glass `#EAEFEC`, one step below the cards so job cards read as raised) to cut outdoor glare. Scoped via `[data-layout="washer"]:not(.dark)` in `src/index.css`; the global `:root` values are untouched (pinned by `washerLightTheme.test.js`).

**Legacy alias:** `bg-surface-glass` (maps to `--color-surface-glass`) still exists in the Tailwind config but is not used by any current component. Do not use it; use `bg-glass` or `bg-surface-elevated`.

### Semantic status colors

Only for status communication — never decorative.

| Token | Hex | Use |
|-------|-----|-----|
| `success-500` | `#22c55e` | Completed states, checkmarks |
| `success-600` | `#16a34a` | Text on success-50 backgrounds |
| `success-50` | `#f0fdf4` | Completed order background tint |
| `warning-500` | `#f59e0b` | Pending order badge, warning icons, star ratings |
| `warning-600` | `#d97706` | Warning text on warning-50 |
| `warning-50` | `#fffbeb` | Warning banner background |
| `danger-500` | `#ef4444` | Error states, cancel actions, destructive buttons |
| `danger-600` | `#dc2626` | Danger text on danger-50 backgrounds |
| `danger-50` | `#fff1f2` | Error/cancelled state backgrounds |

All of `warning-200`, `warning-700`, `warning-800`, `danger-400` are defined in `tailwind.config.js`.

### Planned features not yet in the color system

- **Earnings widget** (Washer Dashboard top-right): currently shows `₪—`. Real value requires a `get_washer_today_earnings` RPC. See ADR-015.
- **ETA pill** (Order Tracking): currently shows `~15 min`. Real value requires a consumer-side realtime subscription to washer GPS + OSRM routing. See ADR-016.
- **Star ratings** (Order Tracking washer card, Active Job customer card): currently show `4.8` as a placeholder. Real values require `rating numeric` + `completed_jobs_count int` on `profiles`. See ADR-017.

---

## 4. Typography

**Font:** Heebo, **bundled** with the app as a variable font (`@fontsource-variable/heebo`, imported in `src/main.jsx`; family name `Heebo Variable`, weights 100–900; we use 400–800). The woff2 files ship in the build, split by `unicode-range`, so a Hebrew screen loads only the Hebrew + Latin subsets and the font works offline. No Google Fonts request.
Stack: `['"Heebo Variable"', 'Heebo', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif']`

**Why Heebo:** the original font, Inter, has **no Hebrew glyphs**, so every Hebrew string silently fell back to the device's system font (different on Android and iOS). The first fix used Rubik, but its rounded regular weight read soft and uneven in body text on device (owner feedback, Dec 2026). Heebo (the Hebrew companion to Roboto) is crisp and neutral at every size, covers Hebrew and Latin in one family, and is the de-facto Israeli app UI font. One family per screen.

### Size scale

Standard Tailwind classes in active use:

| Class | px | Use |
|-------|----|-----|
| `text-xs` / `text-[12px]` | 12px | **Minimum size.** Metadata, timestamps, chips, tab-bar labels |
| `text-sm` | 14px | Body text, button text (`.btn`), form labels (`.label`), most card content |
| `text-base` | 16px | Drawer section headers, dialog titles |
| `text-lg` | 18px | Sub-page headings (Shop, Support coming-soon cards) |
| `text-xl` | 20px | Page `h1` on standard pages (Earnings, Settings, JobDetail, etc.) |
| `text-2xl` | 24px | Form card headings (Login, SignUp), earnings figures |
| `text-3xl` | 30px | Landing hero brand name only |

**Arbitrary hero sizes:** The card-per-section consumer screens and washer active job use Tailwind arbitrary sizes for display numbers and primary headings. These are intentional departures from the standard scale — not violations:

| Usage | Class | px |
|-------|-------|----|
| Consumer screen `h1` (Home, History) | `text-[26–28px] font-extrabold` | 26–28px |
| Price heroes (Home CTA, Active Job earnings) | `text-[26px] font-extrabold` | 26px |
| Year-stat number (History summary card) | `text-[30px] font-extrabold` | 30px |
| Active wash title (JobDrawer header) | `text-[17px] font-extrabold` | 17px |

Do not introduce other arbitrary sizes without updating this table.

### Weight scale

| Weight | Tailwind | Use |
|--------|----------|-----|
| 400 | `font-normal` | Body prose, hint text |
| 500 | `font-medium` | Labels, badges, secondary UI chrome |
| 600 | `font-semibold` | Card subheadings, list item titles, nav labels |
| 700 | `font-bold` | Standard page h1, card section headers |
| **800** | **`font-extrabold`** | **Brand wordmark (WashMark), hero screen headings, price display numbers** |

### Specific rules

- Prices, distances, times, counts: add `tabular-nums` so they align in lists.
- **No all-caps micro labels.** Hebrew has no capitals, so `uppercase` + tracking did nothing in Hebrew and shouted in English. Section labels are sentence-case `text-[13px]`–`text-[14px] font-semibold text-ink-muted` headings. Nothing below 12px.
- `tracking-tight` (`-0.025em`): Landing hero only. Elsewhere, negative letter spacing is expressed with arbitrary values (`tracking-[-0.7px]`, etc.) on hero headings only.

---

## 5. Spacing scale

Base: 4px. The Tailwind scale values in active use:

`4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48`

(Tailwind: `p-1` / `p-2` / `p-3` / `p-4` / `p-5` / `p-6` / `p-8` / `p-10` / `p-12`)

### Component-level rules

| Context | Value | Class |
|---------|-------|-------|
| Screen edge padding — content sections | **16px** | `px-4` |
| Screen edge padding — page header chrome (WashMark row) | **20px** | `px-5` |
| Screen edge padding — auth / landing full-screen pages | **20px** | `px-5` |
| Inside standard `GlassCard` | **16px** | `p-4` |
| Inside site-resource pills, compact cards | **12px** | `p-3` |
| Between cards on a screen | **12px** | `gap-3` |
| Between form fields | **16px** | `gap-4` |
| Between sections within auth form cards | **24px** | `gap-6` |
| Page top padding | **16px** | `pt-4` |
| Bottom nav height | **56px** | `minHeight: 56` |
| Touch targets | **44×44px minimum** | `min-height: 44px` on interactive elements |

---

## 6. Component primitives

These are the ground-truth specs. Do not redefine these inline — extend or override by adding classes.

### Button

```css
.btn          → rounded-full px-5 py-3 text-[15px] font-semibold; min-height: 48px
.btn-primary  → bg-primary-500 text-onbrand font-bold (hover/active: primary-600)
.btn-ink      → bg #0F1A14 text-white font-bold (dark mode: green fill, ink text)
.btn-soft     → bg-primary-50 text-primary-800 font-bold (secondary affirmative)
.btn-outline  → border-edge bg-surface-elevated text-ink (neutral secondary)
.btn-danger   → bg-danger-500 text-white
.btn-ghost    → text-ink-muted, hover tint
```

**Hero CTAs** (Home booking card, booking pay bar, washer action/accept buttons): solid `bg-primary-500 text-onbrand rounded-full h-14`, no gradient, no colored glow. Inside the green hero card the CTA is an **ink** pill (`bg-onbrand text-white`) with a green arrow. Forward arrows use `ArrowLeft` + `ltr:rotate-180` (points left in Hebrew).

Rules:
- All interactive buttons use `MotionButton` for `whileTap` spring feedback at 0.97 scale. Exceptions: buttons inside Framer Motion already handling their own animation.
- Destructive actions use `btn-ghost text-danger-500 hover:bg-danger-500/10`. `btn-danger` is for final confirmations in dialogs only.
- Loading state: `<Loader2 className="h-4 w-4 animate-spin" />` + inline text. Preserve button width with `flex items-center gap-2`.
- Full-width: `w-full` only for primary page CTAs and bottom-of-sheet actions.

### Input / Textarea

```css
.input → rounded-2xl border border-edge bg-surface-elevated px-4 py-3 text-[15px];
         min-height: 48px; focus:border-primary-600 focus:ring-4 focus:ring-primary-500/15
```

- Label: always `.label` class (`text-sm font-medium text-neutral-700 mb-1`).
- Error: `.field-error` below the input (`text-danger-500 text-xs mt-1`).
- Never floating labels. Never placeholder-as-label.
- Textarea: `resize-none` + explicit `min-h-[N]`.

### Card surfaces

**`GlassCard` component** (`src/components/ui/GlassCard.jsx`). The name is historical; the card is solid:
```
bg-glass border border-glass-border rounded-glass shadow-glass dark:shadow-none
```
- `rounded-glass` = 24px (defined in `tailwind.config.js`); list rows and tiles use 20–22px, icon tiles 12–15px
- `shadow-glass` = `0 1px 2px rgba(16,26,20,0.04), 0 6px 18px rgba(16,26,20,0.05)`; `shadow-float` / `shadow-float-dark` for floating chrome (tab bar, pay bar, map pills)
- **No `backdrop-blur` on card surfaces** (Android WebView renders it unreliably). Blur is only allowed on modal scrims.
- Accepts `as` prop for polymorphic rendering (`<GlassCard as={Link} ...>`)
- Used on: all consumer pages, Login, SignUp, Landing, permission banners

**`.card` class**: the simpler card.
```
bg-surface-elevated rounded-glass border border-edge p-4 text-ink
```
Used in: `Skeleton` components only. Do not use `.card` for new UI — use `GlassCard` or the inline glass pattern.

**Inline glass** (washer pages that don't use the GlassCard component):
```
bg-glass border border-glass-border backdrop-blur-xl rounded-glass p-4
```
Use `rounded-glass` (22px) for consistency with the GlassCard component. Note: some older components in `JobDrawer.jsx` (`EvidenceCard`, `VehicleSection`) still use `rounded-2xl` (16px) — see §16 for the open fix.

**Rule:** Consumer pages → `GlassCard`. Washer pages → `GlassCard` or inline glass pattern. Never `.card` on washer pages.

### GlassCard shadow

`GlassCard` applies `shadow-glass` (warm green-tinted double shadow). Regular `.card` uses `shadow-sm`. All other UI elements have no shadow. Map markers are the only other shadow exception (they need depth cues on a textured map background).

### New shared primitives

**`WashMark`** (`src/components/ui/WashMark.jsx`)
The MULU logo tile (`public/logo.png`, the app icon). Used at the end of the Home header.

**`BottomNav`** (`src/components/ui/BottomNav.jsx`)
Consumer: a **floating ink pill** (`#0F1A14`, `rounded-[24px]`, `h-[68px]`, `inset-x-4`, 16px above the safe area). Active tab: `text-primary-500` with a `bg-primary-500/[0.16]` capsule behind the icon (framer `layoutId`). Washer non-map pages: a centered ink "back to jobs" pill. `--nav-height` = `84px + safe area` (total space the floating bar occupies); `PageShell` pads by `var(--page-bottom-pad, calc(var(--nav-height) + 12px))`, and washer layouts override `--page-bottom-pad`.

**`IsraeliPlate`** (`src/components/ui/IsraeliPlate.jsx`)  
Full visual license plate widget. `size="sm"` (26px tall, no IL label) for list rows; default `md`. Standard Israeli plate appearance: yellow `#FFE74A` body, `14px` blue `#1452AF` EU country strip labeled "IL", dark `#1a1a1a` plate digits in font-mono at `text-[20px] font-extrabold`. Fixed height `h-[38px]`. The `number` prop receives the formatted plate string (e.g. `"12-345-67"`). Always rendered `dir="ltr"` regardless of app locale. The 1.5px border uses a single inline style — no Tailwind equivalent for sub-2px borders.

**`MapBG`** (`src/components/ui/MapBG.jsx`)  
Static SVG map placeholder (390×600 viewBox, `preserveAspectRatio="xMidYMid slice"`). Renders a stylized city map with road network, park area, water body, and building blocks. Accepts `dark` boolean prop — switches palette between `#E9EEF2` land (light) and `#1a1d27` land (dark). Used as:
- **Consumer Order Tracking** — the 55vh map area (live map planned, ADR-013)
- **Washer Dashboard** — `<Suspense>` fallback while `WorkerMap` lazy-loads

### Bottom sheet / drawer

Map sheets (`JobDrawer`, Order Tracking) use `rounded-t-[32px]` with a soft upward shadow; modal bottom sheets use `rounded-t-[28px]`.

Common elements:
- Drag handle: `w-10 h-[5px] rounded-full` centered (`#D5DDD8` / `bg-ink-subtle/40`)
- Backdrop: `bg-black/50 backdrop-blur-sm`
- Primary action: full-width button in `px-4 pb-safe` footer

### Confirm dialog

From `ConfirmDialog.jsx`: `rounded-3xl p-6 max-w-sm`, spring scale animation.
- Cancel: `.btn-ghost flex-1`
- Destructive confirm: `.btn-ghost text-danger-500 flex-1`
- Non-destructive confirm: `.btn-primary flex-1`

### Badge

Small inline classification labels — not interactive.

| Variant | Radius | Padding | Font | Use |
|---------|--------|---------|------|-----|
| Default | `rounded-md` (6px) | `px-2 py-0.5` | `text-[13px] font-medium` | Status labels, category tags, add-on chips |
| Pill | `rounded-full` | `px-3 py-1` | `text-[13px] font-medium` | Status capsules with leading dot |
| Status band | `rounded-md` | `px-3 py-2` | `text-sm` | Full-width inline status banner inside a card |

**Forbidden:** `rounded` (4px) on any badge. A clickable `rounded-full` small element is a compact button, not a Badge — style it inline.

---

## 7. Iconography

**Library:** `lucide-react` exclusively.

**Sizes in use:** `h-3 w-3` (12px), `h-3.5 w-3.5` (14px), `h-4 w-4` (16px), `h-5 w-5` (20px), `h-6 w-6` (24px), `h-9 w-9` / `h-10 w-10` (empty-state illustrations)

**Color:** Every icon takes its color from `currentColor`. Never hardcoded fills or strokes.

**RTL-aware icons:** `ArrowLeft`, `ChevronRight`, `Navigation` — add `rtl:rotate-180`. Icons without directionality — do NOT flip.

**Reserved icons:**
- `Droplets` — water availability (site resource indicator)
- `Zap` — power availability (site resource indicator)
- `Home` — consumer BottomNav first tab
- `Car` — vehicle/job type throughout
- `Star` — rating display (static placeholder; real review system planned)

**Icon containers:**
- `rounded-full` — avatar circles, online status indicator, floating action buttons
- `rounded-[10–14px]` — icon containers inside detail cards
- Never mix shapes for the same semantic element type on one screen.

### Emoji rules

`lucide-react` only for functional UI. **Emojis are forbidden** in category labels, feature tags, status indicators, button labels, navigation items, form labels, or any interactive/state-indicating element. All previously documented emoji usages in `Home.jsx`, `JobDetail.jsx` have been replaced with Lucide icons in the redesign.

---

## 8. Motion

All motion uses Framer Motion. Standard spring:

```js
const SPRING = { type: 'spring', stiffness: 300, damping: 30 }
```

Heavier/faster variants:
- `stiffness: 350–500, damping: 28–40` — toggles, confirms
- `stiffness: 400, damping: 35` — swipe/drag (JobCard)

### Timings

| Interaction | Duration | Easing |
|------------|----------|--------|
| Fade in/out (backdrop, toast) | 200ms | `easeOut` |
| `whileTap` scale | Spring (instant feel) | SPRING |
| Page stagger (child items) | 250ms per item, 70–80ms stagger | `easeOut` |
| `layoutId` morphing pill (BottomNav active indicator) | Spring | SPRING |
| Drawer drag snap | Spring | SPRING |
| Map pan | 500–800ms | Leaflet default |

### Banned

- Bounce easing
- Animations over 400ms (map pans excepted)
- `whileTap` on disabled elements
- Slide-from-far-offscreen for panels wider than the viewport

### Prefers-reduced-motion

Currently not implemented. When added: replace `y` transitions with instant opacity-only transitions. Spring tap scales are acceptable to keep.

---

## 9. Map UI

### Consumer MapPicker (`MapPicker.jsx`)

- Tile: OpenStreetMap standard (light)
- Pin: SVG green drop pin, `fill="#2FC46C"` with an ink outline (keep in sync with `primary-500`)
- Container: `rounded-2xl overflow-hidden border border-neutral-200`
- Zoom controls: disabled

### Washer WorkerMap (`WorkerMap.jsx`)

- Tile: CartoDB Dark (`dark_all`) in dark mode, CartoDB Positron (`light_all`) in light mode — see `src/lib/mapTheme.js`. The `<TileLayer>` is `key`'d on the URL so Leaflet re-mounts it cleanly when the theme flips.
- Washer position: the **animated MULU washer pin** (`src/components/map/washerLiveIcon.js` + `WasherLiveMarker.css`, artwork `src/assets/washer-pin.webp` 216×276 @3x shown at 72×92, anchored on the pin tip). Shared with the consumer tracking map (`OrderTrackingMap`). CSS-only motion on inner elements: bob + landing squash and sway about the tip, a breathing ground shadow, two water ripples from the tip, drops from the spray; all off under `prefers-reduced-motion`. On WorkerMap it sits **below** the job pins (`zIndexOffset: -1000`) so a nearby payout pill is never hidden; `washer-marker-icon` adds the 1s GPS-glide transition.
- Job pins: `job-pin-dot` 12×12px CSS dots
- Route polyline: `color={routeColor(isDark)}`: `#2FC46C` (primary-500) on dark tiles, `#1DA85A` (primary-600) on light tiles. `weight=3`, `opacity=0.85`, `dashArray="6 8"` unchanged.
- **Job pins are payout pills** (`.job-pin-pill`: ink pill, white `₪50`) when `WorkerMap` gets a `payout` prop (Dashboard passes `payoutForTier(profile.current_tier)`); without it they fall back to `.job-pin-dot`.
- Marker contrast: the Leaflet container carries `map-light` / `map-dark` (`mapThemeClass(isDark)`). On `light_all` tiles, `.map-light` overrides in `WasherMarker.css` darken the job dots to `primary-700`; on `dark_all` tiles `.map-dark` brightens the washer pin's ripple to `primary-500`.
- Map chrome: the washer online pill is a fixed **ink** pill (avatar, status, switch, menu) in both themes; the earnings chip is a white `shadow-float` tile.
- Suspense fallback: `<MapBG dark={isDark} className="absolute inset-0 w-full h-full" />` while lazy chunk loads — light/dark to match.

### Consumer Order Tracking MapBG (static placeholder)

- Component: `MapBG` SVG (light mode, `dark={false}`)
- Height: `h-[55vh]` in the page layout
- Markers: SVG overlay — customer position (white dot + green ring) and a static washer position (green filled circle with initials)
- Decorative route line rendered in the same SVG overlay
- **Live map is planned (ADR-013):** will require a consumer-side realtime subscription to `profiles.current_location` for the assigned washer's GPS, plus a second Leaflet instance.

### Rules

- Never use red markers.
- Shadows allowed on map markers.
- `dir="ltr"` wrapper on `WorkerMap` is intentional — Leaflet must always be LTR.

---

## 10. RTL & internationalization

The app switches direction based on `i18next` locale. The `useDirection` hook in `App.jsx` sets `document.dir`.

**Directional CSS rules:**
- Use `ms-*` / `me-*`, NOT `ml-*` / `mr-*`
- Use `ps-*` / `pe-*`, NOT `pl-*` / `pr-*`
- Use `insetInlineStart` / `insetInlineEnd` for fixed/absolute positioning
- Use `start-0` / `end-0`, NOT `left-0` / `right-0`
- `text-start` / `text-end`, NOT `text-left` / `text-right`

**Exceptions:**
- `dir="ltr"` on map containers and `IsraeliPlate` — required, don't change.
- `rtl:rotate-180` on directional icons.

**Numbers and prices:** `₪` symbol and numeric values must render LTR even in Hebrew context. Wrap price displays with `dir="ltr"` where RTL context might reverse them.

**Date/time formatting:** `new Date().toLocaleDateString(i18n.language)` — already done consistently.

---

## 11. Mobile-specific

**Safe areas:**
- Bottom nav: `paddingBottom: 'env(safe-area-inset-bottom, 0px)'` in `BottomNav.jsx`.
- Fixed top elements: `top: 'max(1rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))'` — used on `OnlinePill` and map chrome.
- Bottom sheets: `safe-bottom` utility class on footer confirm buttons.

**Tap delay:** `body { -webkit-tap-highlight-color: transparent; }` set in `index.css`. Add `touch-action: manipulation` to onClick elements without drag behavior.

**One-handed reach:** Primary CTAs belong in the bottom 60% of the screen. The JobDrawer satisfies this for washers. Consumer booking CTA is the last card in the scroll area.

**Bottom nav:** floating 68px pill, 16px above the safe area; `PageShell` clears it via `--nav-height` (84px + safe area). The booking flow renders `PageShell noNav` and floats its own pay bar at `bottom: calc(16px + env(safe-area-inset-bottom))`.

**Layout height variables (CSS vars in `src/index.css`):**

```css
--nav-height: calc(84px + env(safe-area-inset-bottom, 0px));
--drawer-collapsed-height: 120px;
--stack-gap: 12px;
```

Never hardcode pixel offsets for floating elements that compose against these. Use `calc(var(--nav-height) + ...)`.

---

## 12. Outdoor / bright-light usage

**Contrast requirements:**
- Body text on white/light: minimum 4.5:1 (AA). Text on `primary-50`: use `primary-700` for AA.
- `text-ink-muted` on white: ~3.5:1 — hint text only.
- Never `text-neutral-300` on white for readable text.

**Status indicators:** Always combine color AND shape or text. Never color alone.

**Borders in sunlight:** For cards displaying critical outdoor information (JobCard, active job panel) use `border-glass-border` (washer) or `border-neutral-200` (consumer) minimum.

---

## 13. Information density

Target: Wolt-level, not Calm-level.

- Job list: 2-3 JobCards visible at the default drawer snap (40% viewport). Cards ~100px each, 12px gap.
- Consumer history: rows ~70px each at 12px gap — history list visible without scrolling down more than a screen.
- Do not increase card padding beyond `p-4` on washer-side cards.
- Section spacing `gap-3` (12px) between cards on consumer screens; `gap-4` (16px) between form fields; `gap-6` (24px) only in auth form cards.
- Empty states: centered icon + 2 lines of text + one CTA. No large decorative illustrations.

---

## 14. Background treatment

**Consumer pages:** `.bg-mesh` is a **flat** `var(--color-surface)` canvas (`#F2F5F3`), no gradients. White cards sit on it; contrast comes from the card border + soft shadow, and from the one bold (green or ink) card per screen.

**Washer dark screen surfaces (non-map):** `.bg-mesh-dark` is likewise flat `var(--color-surface)` (dark: `#0B1410`).

**Washer light screen surfaces (non-map):** Dimmed cool-neutral surfaces (`--color-surface: #e8eaee`, `--color-surface-elevated: #f3f4f7`) scoped via `[data-layout="washer"]:not(.dark)` — no `bg-mesh` pattern, no warm tint. See §3 "Washer light mode dimming".

**Washer map screens:** The `WorkerMap` is full-bleed. UI elements float above it; no surface class needed on the page root.

**Overlays/backdrops:** `bg-black/50 backdrop-blur-sm` for all modals, sheets, menu backdrops.

**Blur:** only on modal/sheet scrims (`backdrop-blur-sm`). Never on card or chrome surfaces.

---

## 15. Patterns banned project-wide

- Gradient text, gradient buttons, gradient card fills
- Frosted/translucent surfaces (`backdrop-blur` on anything but a scrim)
- White text on brand green (`primary-500`/`600`): use `text-onbrand`
- All-caps micro labels and any text below 12px
- Neumorphism
- More than one font family on a single screen
- Skeumorphic shadows on flat buttons
- Centered text in lists (empty states are the only exception)
- Pure `#000000` — use `neutral-900` or `ink` (`#171717`)
- Pure `#ffffff` in dark mode — use `surface-elevated` (`#1a1d27`)
- Skeleton loaders shaped differently from the content they represent
- Colored glow shadows on buttons; floating chrome uses the neutral `shadow-float` scale

---

## 16. Known inconsistencies to fix

These are places where the current code drifts from the rules above, in priority order:

| # | Issue | Location | Fix |
|---|-------|----------|-----|
| 1 | `.btn-outline` is used by a few older screens where `.btn-soft` reads better | various | Migrate case by case |
| 2 | `StatusTimeline` uses hardcoded neutral classes | `StatusTimeline.jsx`: `text-neutral-900`, `text-neutral-300` | Replace with `text-ink` / `text-edge` for dark compatibility |
| 3 | `bg-surface-glass` legacy alias still in the Tailwind config | `tailwind.config.js`, `src/index.css` | Remove once nothing references it |

(Resolved by MULU Fresh: card radii unified on `rounded-glass`, sheet radii unified on 32px, `Toast` themed, `JobDetail` buttons restyled.)

## 17. The disagreement protocol

If a design request conflicts with this document, do NOT silently comply. Surface the conflict, explain which rule it violates, and propose either (a) the closest in-rules alternative, or (b) the specific section of DESIGN.md that would need to be amended. Updating DESIGN.md is a deliberate decision, not an accident of following a one-off prompt.

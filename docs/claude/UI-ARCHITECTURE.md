# MyCareOS UI structure and architecture (source of truth)

This is PART B of the master prompt, copied in Phase A0 (2026-12-23) and checked against the repo and Figma.
**Figma wins for design; the code wins for what exists.** Lines marked ⚠ record where the original text disagreed and what was done.
Keep this file updated whenever structure changes.

Status tags: **[exists]** in the repo (verified) · **[new]** added by the PART C feature upgrades · **[target]** planned structure that does not exist yet.

---

## 1. Stack

| Layer | Expected | Actual (A0) |
| --- | --- | --- |
| Frontend | React + TypeScript (Next.js App Router or Vite), deployed on Cloudflare Pages | Next.js 16.5 App Router, React 19.3, TS 5, **static export** (`output: "export"`), `web/public/_headers` for Pages |
| Styling | Tailwind or CSS variables driven by design tokens | Tailwind 4 with `@theme` tokens in `docs/design/tokens.css`; default palette removed |
| Animation | `motion` (Framer Motion) | CSS keyframes only |
| 3D | `three` + `@react-three/fiber` + `@react-three/drei` (lazy) | none. 3D rack is an SVG string from `web/lib/tubes.js` |
| Data fetching | TanStack Query on a typed client generated from OpenAPI | hand-written typed client `web/lib/api.ts` + `useLoad` hook; sample-data client behind `NEXT_PUBLIC_USE_SAMPLE_DATA` |
| Forms | react-hook-form + zod | controlled inputs; server 422 `issues` shown inline |
| Charts | Recharts or visx (2D, accessible) | Recharts 3 with keyboard/tap tooltip and sr-only table |
| Auth | Supabase Auth (JWT to FastAPI) | Supabase JS optional; demo token fallback |
| Backend | FastAPI on Render · Supabase Postgres + Storage · scikit-learn · Groq | FastAPI in `backend/app` (audit in Part D0) |

## 2. Folder structure

Target (from the prompt):

```
src/
  app/ or routes/          screens (one folder per route)
  components/
    ui/                    primitives: Button, Input, Select, Chip, Card, Sheet, Dialog, Tabs, Tooltip, Skeleton, Toast
    depth/                 TiltCard, FlipCard, Elevation, ParallaxLayer, GlassSurface
    three/                 HealthOrb, TrendRibbon, Scene, WebGLFallback (lazy only)
    health/                MetricCard, ResultRow, StatusChip, RangeBar, TrendChart, ScoreRing, InsightCard, RedFlagBanner
    layout/                AppShell, TopBar, BottomNav, SideNav, PageHeader
  features/                feature modules (reports, vitals, trends, companion, goals, care-plan, family, settings)
    <feature>/api.ts       TanStack Query hooks only; components never call fetch directly
    <feature>/components/
    <feature>/types.ts
  lib/
    api/                   generated client (openapi-typescript) + fetch wrapper (auth, retries, errors)
    tokens/                tokens.css + tokens.ts (generated from Figma variables)
    motion/                motion presets (durations, springs) from tokens
    a11y/                  reduced-motion hook, focus helpers
    format/                units, numbers, dates, LOINC display names
  styles/
tests/
  e2e/                     Playwright: flows + visual regression
  unit/
```

⚠ Actual: the app lives in `web/`, not `src/`. Today it is flat:

- `web/app/(app)/*` (screens)
- `web/components/*` (all components)
- `web/lib/*` (api, sample, format, markers, insight, tubes.js, profile, useApi)
- Tokens: `docs/design/tokens.css` (imported by `web/app/globals.css`)

Moving to the target layout happens during A1/A2: `components/{ui,depth,three,health,layout}`, `features/*`, `lib/{api,tokens,motion,a11y,format}`. Keep `web/` as the root (`web/src` is not needed with the App Router).

## 3. Navigation

- ⚠ **Figma (wins):**
  - Mobile bottom nav has 5 tabs: **Home · Upload · Trends · Ask · More**, with a 150 ms dissolve between tabs. No FAB.
  - Prompt text was: Home · Results · Track · Companion · Me with a floating upload FAB.
- ⚠ **Desktop side nav** (Figma `5:339`, 248 px, tint):
  - Home, Add a report, Trends, Timeline, Ask, Alerts and medicines, Share.
  - Code also adds Family profiles and Privacy.
  - It appears from **900 px** in code; the prompt said ≥1024. The main column is max 1120 (`--container-page`).
- **New Part C screens** (Track, Goals, Care plan, Journal, Meds, Risk, Connect, Urgent help) go under **More** and in the side nav (pending confirmation, see PROGRESS Q6).
- ⚠ **Deep links:** static export has no dynamic segments, so these are query params:
  - `/report?id=`, `/result?code=`, `/trends?code=`, (new) `/goals?id=`
  - Share token is in the hash: `/shared#token`.

## 4. Screens

| # | Route (actual / planned) | Screen | Status | Figma | Key components | Main API calls (actual BUILD.md routes; prompt's names in brackets) |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `/` | Welcome / marketing + sign in | [exists] | 3:77, 7:74–7:127, 5:166 (v1 sections not built) | TubeRack, SignIn | Supabase Auth [`POST /me/consent` is new] |
| 2 | `/profiles` | Family profiles + add person (health basics) | [exists]/[new fields] | none | Field, SelectField | `GET/POST /profiles` [`PUT /me/profile`] |
| 3 | `/home` | Home dashboard | [exists] | 3:111, 5:339 | MarkerRow, AlertCard, TrendChart, MedicinesToday | profiles/alerts/results/trend routes [`GET /dashboard`] |
| 4 | `/upload` → `/upload/check` | Upload + check extraction | [exists] | 3:240, 3:290 | Field, review table | upload + confirm routes [`POST /reports`, status] |
| 5 | `/timeline` | Reports list + visits/notes | [exists] | 4:272 | ListRow | reports + events |
| 6 | `/report?id=` / `/result?code=` | Report detail / single result | [exists] | 3:333 | MarkerRow, RangeBar, StatusLabel | report + marker detail [`GET /reports/:id`, `PATCH /results/:id`] |
| 7 | `/trends?code=` | Metric trend | [exists] | 3:368 | TrendChart (2D), chips, table | trend route |
| 8 | `/ask` | Ask (companion) | [exists] | 4:346 | bubbles, source chips | ask route [`POST /companion/messages` streamed] |
| 9 | `/share`, `/shared#token` | Doctor summary + doctor page | [exists] | 4:467, 4:535 | preview, link, PDF | share routes [`POST /summaries`] |
| 10 | `/more`, `/privacy` | More + privacy/data | [exists] | 5:100 | ListRow, DataControls | export / delete |
| 11 | `/alerts` | Alerts, reminders, medicines, vitals | [exists] | 4:401 | AlertCard, MedicinesToday | alerts, meds, vitals |
| 12 | `/track` | Track hub | [new] | none | QuickLog tiles, Streaks, WeekStrip | `GET /track/today`, `POST /vitals`, `POST /habits/checkins` |
| 13 | `/track/vital?type=` | Vital detail | [new] | none | TrendChart, target band, log sheet | `GET /vitals?type=` |
| 14 | `/goals` | Goals and habit plans | [new] | none | GoalCard, ProgressRing, PlanSteps | `GET/POST /goals` |
| 15 | `/care-plan` | Preventive care calendar | [new] | none | TimelineList, DueChip | `GET /care-plan` |
| 16 | `/risk` | Risk check tools | [new] | none | Questionnaire, ScoreGauge | `POST /risk/:tool` |
| 17 | `/journal` | Symptom and mood journal | [new] | none | EntryCard, tags, red-flag check | `GET/POST /journal` |
| 18 | `/meds` | Medication list (own prescriptions) | [new] (partly in `/alerts`) | 4:401 (section) | MedCard, schedule, adherence | `GET/POST /meds` |
| 19 | `/connect` | Wearables and imports | [new] | none | ConnectorCard | `POST /imports` |
| 20 | `/help/urgent` | Urgent help (always reachable) | [new] | none | emergency numbers by region | static + region |
| — | loading / empty states | Waking server, No results yet | [exists] | 4:610, 4:655 | WakingCard, NoResults | none |

New screens have no Figma frames. They must be built from the existing components and tokens only (no new visual language), and ideally added to Figma afterwards.

## 5. Home dashboard layout (top to bottom)

Target from the prompt:

1. **TopBar**: greeting, profile switcher (family), notifications.
2. **RedFlagBanner**: shown only when the backend reports a safety flag. Highest priority; it can't be dismissed without acknowledging it.
3. **Hero**:
   - HealthOrb (3D) on the left / top.
   - Next to it, the **ScoreRing** "Wellness check-in" with 4 sub-scores (Heart, Metabolic, Body, Lifestyle), each tappable.
   - On mobile the orb is 240 px tall, with the ring below.
4. **Today**: TodayChecklist with streaks.
5. **Key results**: 4–6 MetricCards.
6. **Insights**: 2–3 InsightCards.
7. **Up next**: care-plan items and the next report reminder.

⚠ Figma (`3:111` phone, `5:339` desktop) shows a different Home today:

- Title "Asha's results" + Switch
- One combined alert card
- Marker rows grouped by area (Diabetes, Heart, Blood count)
- Desktop right column: the featured trend chart, then "Medicines today"

The cockpit layout above is a Part C change. Until then Figma's layout is the baseline. When it's added, the existing Figma sections stay as "Key results". The orb/score go above them, and only once the scoring backend (C2 #4) exists.

## 6. Core health components (contracts)

```ts
type Status = "in_range" | "watch" | "out_of_range" | "urgent" | "unknown";

interface MetricCardProps {
  loinc: string; label: string; value: number | null; unit: string;
  refLow?: number; refHigh?: number; status: Status;
  trend?: "up" | "down" | "flat"; trendIsGood?: boolean;
  takenAt: string; onOpen(): void;
}
interface RangeBarProps { value: number; low?: number; high?: number; unit: string; status: Status }
interface StatusChipProps { status: Status }        // colour + icon + word, always all three
interface InsightCardProps { title: string; body: string; source: "trend" | "rule" | "ai"; evidenceUrl?: string }
interface RedFlagBannerProps { level: "see_gp" | "urgent"; message: string; actions: { label: string; href: string }[] }
```

Prompt status words: in_range → "In range" · watch → "Keep an eye on" · out_of_range → "Outside range, talk to your doctor" · urgent → "Get medical help now" · unknown → "No range available".

⚠ Actual:

- **Status values:** the backend and the code use `in_range | borderline | out_of_range` (+ `unknown`).
- **Figma's words:** "In range" / "Borderline" / "Out of range". These are short labels in a 16 px chip with icons check / triangle / octagon.
- **Rule:** the chip keeps Figma's words. Longer guidance ("talk to your doctor") goes in the note or alert text, not the chip.
- **`urgent`:** exists only as an alert level, shown as a bad-tint card with the "Urgent" level word.
- **RangeBar:** the actual `RangeBar` takes `{ value, low, high, borderline band, status }` and computes its zones from the real numbers.
- **MetricCard:** the Figma equivalent is `MarkerRow` (`2:326`).

## 7. Design tokens

Prompt names (values from `get_variable_defs`):

- `color.brand.{50..900}`, `color.surface.{0..4}`, `color.text.{primary,secondary,muted,inverse}`, `color.status.{good,watch,high,urgent,unknown}` (each `bg`, `fg`, `border`), `color.chart.{1..6}`, `color.range.band`
- `font.family.{display,ui,numeric}`, `text.{display-xl, display, h1, h2, h3, body-lg, body, caption, numeric-xl, numeric}`
- `space.{0,1,2,3,4,5,6,8,10,12,16}` (4 px base), `radius.{sm,md,lg,xl,full}`, plus Figma corner smoothing
- `shadow.elevation.{0..4}`, `blur.{glass,overlay}`
- `motion.duration.{micro,standard,large}`, `motion.ease.{standard,emphasised,exit}`, `motion.spring.{gentle,snappy}`
- `depth.{perspective: 1000px, tiltMax: 7deg, lift.1..3, rotateSpeed: 6deg/s}`

⚠ What Figma actually defines:

- **Colours:** 18, in one Light mode.
  - Names: ink, muted, line, ground, tint, lavender, primary, primary-deep, good/-tint/-zone, warn/-tint/-zone, bad/-tint, cap-gold, cap-grey.
  - There is no 50–900 brand ramp, no surface levels and no chart series.
  - Code keeps the **Figma names**, so `bg-primary` is the Figma variable "primary". A TS export mirrors them.
- **Spacing:** space/4, 8, 12, 16, 20, 24, 32, 48, 64. **Corners:** small 6, control 12, panel 20.
- **Text styles:** Display 64/66, Display phone 40/42, H1 28/34, H2 20/26, Value 24/28, Body 16/24, Body strong, Small 14/20, Nav 13/16. Anek Latin only.
- **Not defined:** effect styles, shadows, blurs, dark mode.
  - Prototype durations: 150 ms dissolve, 250 ms push, 900 ms smart-animate. Easing: ease-out, ease-in-out.
  - Shadow, blur and depth tokens added in A3 are marked "not from Figma" in `tokens.css`.

## 8. Depth and 3D system

| Component | What it does | Where | Reduced-motion fallback |
| --- | --- | --- | --- |
| `TiltCard` | pointer tilt ≤ 7°, specular highlight, hover lift | MetricCard, ReportCard, feature tiles | flat card, shadow change on hover |
| `FlipCard` | rotateY 180° front ↔ back | ResultRow "what this means" | crossfade |
| `Elevation` | layered shadows per level, light and dark | all surfaces | same |
| `ParallaxLayer` | 2–3 layer depth on hero | Home hero, showcase page | static |
| `GlassSurface` | backdrop blur + border light | TopBar, sheets, dialogs | solid surface |
| `HealthOrb` (R3F) | rotating orb / body, one ring per metric group, click ring → metric | Home hero | static rendered PNG + same tappable rings in SVG |
| `TrendRibbon` (R3F) | 3D extruded series with range band | Metric trend (toggle) | 2D chart (default anyway) |
| `UploadToStack` | doc rotates into stack, values fly into cards | after report processed | simple progress → success |

⚠ **Figma's own 3D object is the tube rack.** `7:151` says:

> The website draws the real 3D scene live from tubes.js. Scrolling moves the camera from 1 to 3. Dragging turns the rack, and it settles back. With reduced motion on, nothing sways or eases. If 3D is not available, a flat version shows.

The rack (exact Figma gradients and blurred shadow) is therefore the primary 3D element. The orb, tilt, flip, glass and elevation items above are additions not in Figma and are pending your answer to PROGRESS Q2.

Performance budget: the 3D chunk is lazy-loaded after first paint, ≤ 250 KB gzip; frameloop `"demand"` when idle; rendering pauses off-screen.

## 9. State and data flow

Prompt target:

- **Server state:** TanStack Query, with query keys per feature (`["reports"]`, `["metric", code]`, `["dashboard"]`). The dashboard is invalidated after any log, upload or edit.
- **Client state:** a small Zustand (or context) store, only for the active profile (family), theme, reduce-motion and units.
- **API client:** generated from the backend's `/openapi.json` (`openapi-typescript` + a thin fetch wrapper). The Supabase JWT goes in `Authorization: Bearer`. Errors map to a typed `ApiError` with friendly copy.
- **Long jobs (report processing):** `POST` returns a `job_id`. The UI polls `GET /reports/:id/status` (or uses SSE) and shows ProcessingTimeline steps: Uploaded → Reading → Checking values → Done / Needs your review.
- **Quick logs** (vitals, habits) are optimistic, with rollback on error.

⚠ Actual:

- One typed client, `web/lib/api.ts`, used everywhere through the `useLoad(key, loader)` hook. There is no cache invalidation.
- Profile is held in context (`lib/profile.tsx`).
- The waking state ("Waking the server", after 4 s) is a global store in `api.ts`.
- `ApiError` already exists, with `issues` for 422s.
- Sample mode replaces the transport, never silently: it is env-flagged and shows a badge.

## 10. Accessibility and clarity rules

The prompt's rules:

- WCAG 2.2 AA, aiming for AAA on result numbers.
- Status = colour + icon + word.
- Charts have a table alternative.
- 44 px targets.
- Works at 200% zoom and at 320 px width.
- Visible focus.
- `aria-live` for processing.
- Reduce-motion respected and togglable.
- Plain-language copy at about a Year 8 reading level.
- Units always shown.
- Dates shown relative + absolute.

Figma adds two rules: "Minimum 48 px tall" for buttons, and "Announce value, range and status to screen readers" for the range bar.

## 11. Theming

Light is the default; dark is the target. Dark uses elevated surfaces that get lighter as they rise, not just inverted colours. Status colours are tuned per theme to keep contrast, and glass effects are reduced in dark mode.

⚠ Figma has only a Light mode, so dark is pending your answer to PROGRESS Q4. Values must not be invented without approval.

# MyCareOS version 3: progress

The brief is in `docs/claude/START-PROMPT.md` and `docs/claude/MASTER-PROMPT.md` (MASTER wins). Both were extracted from `MyCareOS_Version_3.pdf` on 2026-12-23, and MASTER-PROMPT section 0 answers the A0 questions.
Branch: `mycareos-upgrade`. `web/.git` was renamed to `web/.git-old` (starter commit only, no remote) and is ignored.
The mycareos agents in `.claude/agents/` were created mid-session, so they don't load as agent types yet. Their work runs as general-purpose agents that follow each role file.


## 27 December 2026: live, with the trained model

- **Live:** https://mycareos.pages.dev uses the real API, the Supabase Edge Function `api` (project `vzwtkubsrdsyivqtniqq`, Ireland). Publish the API with `scripts/deploy_api.sh` and the website with `npm run deploy` in `web/`. Accounts and the demo both work.
- **Model:** `ml/mycareos_ml.ipynb` trains on Kaggle data, reads reports and prescriptions, and answers questions from sources. `.github/workflows/ml.yml` runs it on GitHub. To use a new model in the app: `scripts/use_health_model.py`, then `scripts/export_edge_data.py`, then publish the API.
- **Scores in the app:** `GET /profiles/{pid}/risk/scores` (`backend/app/scores.py` and `supabase/functions/api/scores.ts`), shown on `/risk/`. Liver was too weak to use.
- **Not in the app yet:** the prescription reader and the source search (RAG). Report photos need a free Groq key.
- **Before real patients:** a clinician's review of the rules and scores, a test on Indian data, and an SMTP provider for sign-in emails.

## 26 December 2026: MyCareOS v2 update, speed and first deployment

- **Live website:** https://mycareos.pages.dev (Cloudflare Pages project `mycareos`, direct upload, production branch `main`). It was first published as a sample-data build (see 27 December above). It is published against the real API with `NEXT_PUBLIC_API_URL=https://vzwtkubsrdsyivqtniqq.supabase.co/functions/v1/api npm run deploy` from `web/`.
- **API: Supabase Edge Function** in `supabase/functions/api` (TypeScript port of `backend/app`, all 84 routes). Published on 27 December with `scripts/deploy_api.sh` (needs `npx supabase login`). Rules and texts are generated from Python (`scripts/export_edge_data.py`); `scripts/test_edge.sh` runs the Python HTTP tests against it. Migration 004 is applied to the live project. Render is now optional.
- **New from MyCareOS v2:** Today tiles, search, grouped navigation, diabetes risk score, heart rate and oxygen readings with "usual for you", compare two reports, chosen questions on the shared page.
- **One home per feature:** Today = tasks and tiles; Results = every result; Trends = chart, layers, compare; Track = logging; Alerts = results, medicines, vitals; Check-ups = all reminders; Privacy = export and delete; Share = link, PDF, copied text.
- **Speed** (production build, 4x slower CPU, 4G): first paint about 0.4 s, data at 1.1 to 1.8 s (Trends, with its compare section, 2.0 s), layout shift 0 (was 0.10 to 0.16).
- **Known gaps:** medicines cannot be stopped (no API route); the PDF font has no Hindi; health rules are not reviewed by a clinician.

## Stages

| Stage | State | Notes |
|---|---|---|
| 1 Foundation | **Done** (commit "Stage 1") | git, tokens + dark mode (Light / Dark / Match my phone), Figma Button states, tabular numbers, shadows and blur removed, new tabs (Today, Results, Track, Ask, More), side nav, transitions (tabs dissolve 150 ms, push 250 ms), component folders `components/{ui,health,layout,three}`, `features/`, `lib/three/`, Settings page (theme, 3D switch, reduce motion), offline outbox (`lib/offline.ts`), Urgent help page outside the sign-in shell plus a service worker that keeps only `/urgent/` and `/emergency-card/` offline |
| 2 Data | **Done** (commit "Stage 2") | `002_health_system.sql` adds 12 tables with RLS and extends profiles, vitals, medicines, reminders and events. `guidance.py` holds 29 rules (id, reason, source, review date, `clinician_reviewed: False`). About 40 new routes are listed in `docs/claude/API-V3.md`. Seed matches Figma. Types generated into `web/lib/api-schema.d.ts` |
| 3 3D | **Done** (commit "Stage 3 (part)") | `web/lib/three/tubes.js` is byte-identical to the prototype. Dumbbell and day tubes share its materials. React wrappers (`TubeRack3D`, `Dumbbell3D`, `DayTubes3D`) show the flat version when 3D is off, WebGL is missing or the device is slow. Lazy 3D chunks total 151,969 B gzip. Marketing page: 3D scroll story, then How it works, Safety, For doctors, Closing, Footer (5:166). Still to wire: Trends "See in 3D", Workout dumbbell, desktop Today day tubes (stages 4–5) |
| 4 Core screens | **Done** 2026-12-26, see "Version 3 screens and the v2 design" below | Earlier notes:  Done: Urgent help (static, offline), marketing page, `/results` (shows the existing results screen), `/track` (links to the existing trackers), Settings. Not built: Today redesign, Report explained, check-in, blood pressure week, symptoms, Emergency card, and the web data layer for the v3 routes (the backend routes exist and are tested). Work stopped early at the user's request ("finish fast") |
| 5 Help | **Done** 2026-12-26, except search and the Sunday review screen (its route exists; neither is in Figma) | Workout, goals, recovery, visit prep, check-ups, patterns, Ask |
| 6 Connect | **Done** 2026-12-26 | CSV import of daily totals, offline logging, family switch |
| 7 Finish | Partly done | Browser checks below. No Playwright tests in the repo yet |

### Version 3 screens and the v2 design (2026-12-26)
- **Figma page 15:99:** every screen is built and compared with its frame.
- **"MyCareOS v2" (the user's own claude.ai artifact):** its 3D scenes and layouts are on the marketing page, Results, Trends, Timeline, Check your report and Share. Its embedded demo became the "Try it" section plus the real demo.
- **Checked in Chrome, on production builds with a throwaway backend:** taps and saves on every new screen, report upload, share link on and off, offline logging, the emergency card with no network, sample mode, dark mode, 3D off, reduced motion, and widths 320 to 1440.
- **Known wording quirks from the backend:** "What is making my vitamin d low?" and "Triglycerides is better".
- **Next:** Playwright tests in the repo, search, the Sunday review screen, a clinician's review of the rules.

### Stage 1 checks (real results)
- `tsc --noEmit`: pass. `eslint .`: pass. `npm run build` (sample data on): pass, 18 static routes.
- The designer agent computed the contrast of every text and focus token pair in light and dark (table in `docs/design/figma-notes.md`).
- Not yet seen in a browser: dark mode. That check is part of the Stage 7 screen review.

### State on 2026-12-23 (session stopped early; superseded)
- `tsc`, `eslint` and `npm run build` (sample on): pass, 20 static routes.
- Chrome smoke test at 360 and 1440 px, light and dark, on 10 pages: no sideways scroll and no console errors.
- The side nav was cut back to screens that exist. Links to unbuilt screens were removed so nothing 404s.
- **Next session, in this order:**
  1. Web data layer: `lib/api.ts` and `lib/sample.ts` for the routes in `API-V3.md`, sample values updated to match Figma.
  2. The Stage 4 screens.
  3. Stage 5 (workout with `Dumbbell3D`, goals, recovery, visit prep, check-ups, patterns, Ask actions, Sunday review, search).
  4. Stage 6 (imports, offline sync wiring, family).
  5. Stage 7 (Playwright tests, checker review, README demo script).

### Stage 2 checks (real results)
- `ruff check .`: All checks passed. `pytest`: 326 passed (135 before).
- The backend agent also ran the suite on a temporary PostgreSQL 15 with migrations 001 and 002 applied: 325 passed. The last-added test ran on SQLite only.

### Stage 3 checks (real results)
- `tsc`, `eslint` and `npm run build`: pass.
- Fallback tested in Chrome: with WebGL, without WebGL (`--disable-webgl`), with 3D off in Settings, and with a slow-device profile. The three.js chunk never downloads when the flat version is used.
- Marketing page at 1440 and 360 px: no sideways scroll, no console errors.

### Decisions
- **Added libraries:** `three@0.187.0` and `@types/three` (required by the brief), `@tanstack/react-query` (allowed for caching and offline logs), and `openapi-typescript` as a dev dependency (`npm run gen:api`).
- **Focus ring:** stays a 3 px primary outline with a 2 px gap. Figma's lavender ring on white is only 1.57:1, so lavender is used only on coloured areas (`focus-on-colour`).
- **Urgent help** (`/urgent`) and **Emergency card** (`/emergency-card`) sit outside the signed-in shell so they work with no account and no network.
- **Backend notes from Stage 2:**
  - Recovery sheets are typed text; there is no photo upload yet (`original_path` exists).
  - Report explained uses templates only, with no AI rewording.
  - The emergency-word check isn't applied to workout notes or after-visit notes.
  - Asha shows 2 patterns, not Figma's 3.
  - Asha's low haemoglobin limits the workout plan to light exercises, per the rule.
  - `tzdata` was added to requirements.
  - Rule source URLs were written from memory and need checking by a clinician.
- **Dark scrim** `rgb(0 0 0 / .6)`, plus the `card` and `settings` icons, were drawn by the designer agent; they are not in Figma.

---

## Earlier audit (A0, superseded by MASTER-PROMPT section 0)

## Stack (detected 2026-12-23)

| Layer | Actual |
|---|---|
| Framework | Next.js 16.5.3 (App Router, Turbopack) with `output: "export"` and `trailingSlash`. Static files only, so there are no server components at runtime and no dynamic route segments: detail pages use `?id=` / `?code=` |
| Language | TypeScript 5, React 19.3 |
| Styling | Tailwind 4 (`@tailwindcss/turbopack`). Tokens are in `docs/design/tokens.css` (an `@theme` block), and the default palette is removed. Breakpoint `wide` = 900px |
| Font | Anek Latin variable (`@fontsource-variable/anek-latin`, weights 100–800, `font-display: swap`) |
| Components | Hand-built in `web/components/*` (no component library) |
| Animation | CSS keyframes only (`rise`, `pop`, `shimmer`). No `motion` |
| 3D | `web/lib/tubes.js`: a plain-JS SVG rack with fake perspective (yaw 0–1). No WebGL |
| Charts | Recharts 3 |
| Data | `web/lib/api.ts`: a typed hand-written client and a `useLoad` hook. No TanStack Query and no OpenAPI codegen. `NEXT_PUBLIC_USE_SAMPLE_DATA=true` switches to an in-browser sample client (`lib/sample.ts`) |
| Forms | Plain controlled inputs. No react-hook-form or zod |
| State | React context (`lib/profile.tsx`) and localStorage |
| Auth | Supabase JS (optional), or a demo token in localStorage |
| Tests (web) | None in the repo. Ad-hoc Playwright scripts (playwright-core + system Chrome) were used for checks. `web/scripts/check-screens.mjs` is older |
| Backend | FastAPI in `backend/app` (routes, services, rules.py, catalog.py, companion.py, seed.py) with pytest in `backend/tests`. Render (`render.yaml`), Supabase migrations, dbt `pipeline/`, Streamlit `dashboard/`. Not audited yet; that is Part D0 |
| Git | Was not a repo. I ran `git init` at the root with **no commits yet**. `web/` contains its own `.git` holding only Create Next App's first commit (see open questions) |

## Figma MCP

Connected (file `8VPq4FNEJqOVO7w1REXld1`, signed in as pratyush). There are four pages:

- Style and components (`2:45`)
- Phone screens (sections `3:454`, `4:689`)
- Desktop:
  - `5:166` Marketing page v1. **New: not in the earlier build list.**
  - `5:339` Home desktop
- Website v2, 3D:
  - `7:74`, `7:103`, `7:127` story frames
  - `7:151` "How the 3D scene works" notes. **New.**

Screenshots are in `docs/claude/figma-shots/`. Per-screen layout notes from the first build are in `docs/design/figma-notes.md`; frames were not re-read, as instructed in the first brief.

### What the file defines (variables and styles)

- **Colour variables** (collection "Colours", one mode: **Light**): 18 colours, all already in `tokens.css`.
- **Spacing and corners** ("Mode 1"):
  - `space/4, 8, 12, 16, 20, 24, 32, 48, 64`
  - `corner/small=6`, `corner/control=12`, `corner/panel=20`
  - Missing from `tokens.css`: space 24/32/64 as named tokens, and `corner/panel` 20.
- **Text styles:** 9 (table below).
- **Effect styles:** **none.** **Paint styles:** none.
- **Component sets / variants:** **none.** Components are drawn as single states (Status ×3, Button ×3, Range bar ×4, Marker row ×4, Field ×2, Bottom nav ×5 active states). Figma defines **no hover, pressed, focus, disabled or loading variants.** Every interactive state in code is a derived design decision and has to be recorded as one.
- **Dark mode:** not defined anywhere.

---

## Effects inventory

Every effect found by scanning all 2,531 nodes on the four pages.

| # | Node(s) | Effect | Exact values | Code matches? | Fix |
|---|---|---|---|---|---|
| E1 | Rack shadow `8:76`, `8:263`, `8:450` (desktop), `8:637` (phone) | Layer blur on an ellipse | Fill primary-deep #3A2160 at 30%. Blur 27.44 / 30.24 / 28 (desktop, varies with camera), 12.88 (phone). Size 648×88 at desktop | **Partly.** `tubes.js` draws a flat ellipse with no blur | SVG `feGaussianBlur`, stdDeviation ≈ blur/2, opacity 0.3 |
| E2 | Rack posts (Post left/right) | Linear gradient (horizontal) | #807894 0 → #FFFFFF 0.4 → #6B6180 1 | **No** (flat grey) | SVG `linearGradient` |
| E3 | Tube glass (every tube) | Linear gradient + alpha | #FFF@75% 0 → #FFF@25% 0.2 → #FFF@15% 0.8 → #8C78AE@60% 1 | **No** (flat white with opacity) | gradient defs in `tubes.js` |
| E4 | Blood liquid | Linear gradient (horizontal, cylinder shading) | #5C0509 0 → #C41E25 0.28 → #A3131A 0.55 → #4E0407 1 | **No** (flat `bad` + `brightness(1.25)` top ellipse) | gradient; the top ellipse stays lighter |
| E5 | Label paper | Linear gradient | #CFC6DE 0 → #FFF 0.25 → #FFF 0.7 → #BDB1D1 1 | **No** (flat white) | gradient |
| E6 | Caps | Linear gradient | #2F1750 0 → #7E5BB3 0.3 → #5B3A8C 0.6 → #28123F 1 | **No** (flat primary + `brightness(1.18)`) | gradient |
| E7 | Normal-limit shelf `8:821`, `8:260`, `8:447`, `8:634` | Layer opacity | 0.58 on good-zone fill | Partly (uses its own alpha) | set to 0.58 |
| E8 | Rack drawing strokes | Center strokes that scale with depth | 1.47–2.84 px at desktop, 0.69–1.33 at phone | Partly (fixed widths) | scale stroke by depth factor `k` |
| E9 | Tube glass / level | Individual corner radii | bottom 44/44 (desktop v1), 38/38 level; phone empty tube bottom 24/24 | Yes (Tube.tsx, EmptyTube) | none |
| E10 | Range bar track halves | Individual radii 0,0,5,5 | radius-track 5 | Yes | none |
| E11 | Desktop previews "Home preview" `5:281`, "Doctor page preview" `5:304` | Top-only radius 20,20,0,0 (`corner/panel`) | 20 | **No** (section not built) | build in Part E / landing |
| E12 | UI strokes | Inside 1 (cards, rows), 1.25 (tube glass), 1.5 (secondary button), 2 (needs-fix field), 3 (range dot white ring); center 2 (icons) | n/a | Yes | none |
| E13 | Dashed 1 px 10/5 | Only on the style-sheet showcase boxes, not UI | none |
| E14 | Drop shadow / inner shadow / background blur / noise / blend modes / rotation / corner smoothing | **None in the file** | n/a | n/a. Code **adds** `shadow-lg` (waking banner, chart tooltip) and `backdrop-blur` (bottom nav, landing header). None of these are in Figma | Decide: keep as documented additions or remove (see questions) |
| E15 | 3D transforms (`transform3d` / `scene3d`) | **None.** The perspective in the story frames is drawn by hand as vectors | n/a | n/a | none |

### Prototype interactions

| Trigger | Transition | Easing | Duration | Used on | Code |
|---|---|---|---|---|---|
| Click | Push → left | ease-out | 250 ms | Drill-in: marker row → Result, alert → Alerts, upload card → Check, "See the trend", timeline row | **No.** Content uses a `rise` fade (≈320 ms) on every route |
| Click | Push → right | ease-out | 250 ms | Back arrows | **No** |
| Click | Dissolve | ease-out | 150 ms | Bottom-nav tab switches (45 links) | **No** (instant) |
| After 0.15 s | Dissolve | ease-out | 150 ms | Waking → loaded | Partly |
| After 3.5 s | Smart Animate | ease-in-out | 900 ms | Story 1 → 2 → 3 → 1 loop (camera move) | **Partly.** Scroll-driven steps; there is no smooth camera tween and no drag |
| (spec text, `7:151`) | Scroll moves the camera 1→3. Dragging turns the rack and it settles back. Reduced motion: nothing sways or eases. No 3D: flat version | — | — | Landing | Scroll yes (step-wise); **drag/settle no**; reduced motion yes; flat fallback yes |

Spring mapping: Figma uses no springs here. Mapping for code: ease-out → `cubic-bezier(0, 0, 0.58, 1)`, ease-in-out → `cubic-bezier(0.42, 0, 0.58, 1)`. The current `--ease-out` token is `cubic-bezier(.2,.8,.2,1)`, which is not Figma's curve.

---

## Typography inventory

| Figma style | Family / weight | Size / line | Tracking | Case | Code |
|---|---|---|---|---|---|
| Display | Anek Latin Bold 700 | 64/66 | 0 | none | `text-display-lg` ✓ |
| Display phone | Bold 700 | 40/42 | 0 | none | `text-display` ✓ |
| Heading 1 | SemiBold 600 | 28/34 | 0 | none | `text-h1` ✓ |
| Heading 2 | SemiBold 600 | 20/26 | 0 | none | `text-h2` ✓ |
| Value | SemiBold 600 | 24/28 | 0 | none | `text-value` ✓ |
| Body | Regular 400 | 16/24 | 0 | none | `text-body` ✓ |
| Body strong | SemiBold 600 | 16/24 | 0 | none | `text-body font-semibold` ✓ |
| Small | Medium 500 | 14/20 | 0 | none | `text-small` ✓ |
| Nav | Medium 500 | 13/16 | 0 | none | `text-nav` ✓ |
| (no style) rack labels | SemiBold / Medium | 9.2–28.4, scaled with depth | 0 | none | drawn in `tubes.js` ✓ |

Code-only sizes **not in Figma**: `text-h1-lg` 40/44 and `text-value-lg` 40/44 (used on desktop and the result hero). They duplicate Display phone, so they should become aliases of it.

Checks:
- **Font file:** the self-hosted variable woff2 loads in Chrome (`document.fonts` reports Anek Latin Variable 100–800). There is no fallback-font bug. The family isn't preloaded yet, although fontsource does use `swap`.
- **Tabular figures:** Anek Latin supports `tnum`. Measured at 40 px, "1111111111" is 134 px wide and "0000000000" is 226 px with default proportional figures; with `tabular-nums` both are 217.5 px. **Only `MarkerRow` turns it on.** Result hero, trends table, vitals, check table, doctor page and the rack do not, so numbers there jitter and don't line up.
- **One family only.** The prompt says to propose a pairing (see questions). Body text is 16 px with 1.5 line height, which meets the rule. Display line height is 1.03–1.05, below the prompt's 1.1–1.2, but that is what Figma sets.

---

## Top 15 gaps, ranked by visual impact

1. **The 3D rack is flat compared with Figma.** Figma's racks use five gradients (glass sheen, blood cylinder shading, cap shading, label paper, metal posts) and a blurred 30% shadow (E1–E6). `tubes.js` uses flat fills, so the hero looks much flatter than the design. This is the single biggest visual difference.
2. **The desktop marketing page (`5:166`) was never built.** Missing:
   - nav links (How it works, Safety, For doctors, Sign in)
   - "From a lab page to a clear answer" (three cards showing real UI)
   - the primary-deep "AI explains. Rules alert. Doctors decide." band
   - "Walk in with one clear page" (phone and doctor-page previews, top radius 20)
   - the closing band, and a footer with "A student project at Guru Nanak College"
   - The current landing page has a generic four-card "What MyCareOS does" instead.
3. **The landing story has large empty gaps.** About 500 px of blank lavender sits between story steps at 1440, and the camera jumps between three yaw positions instead of moving smoothly (Figma: Smart Animate, 900 ms ease-in-out). There is no drag-to-turn with settle-back, which `7:151` describes.
4. **Screen transitions don't follow the prototype.** It specifies push-left/right 250 ms ease-out for drill-in and back, and a 150 ms dissolve between tabs. The code fades every route in the same way.
5. **Tabular figures are missing** on every number except the marker row (see the typography section).
6. **Shadows and blur that aren't in Figma:**
   - `shadow-lg` on the waking banner and chart tooltip
   - `backdrop-blur` on the bottom nav and landing header
   - Figma has no UI shadows at all.
7. **The phone Home alert differs.** Figma shows one combined card ("Haemoglobin is low / HbA1c is also rising…"); the code stacks two cards.
8. **The phone Check report screen** shows the bottom nav; Figma has none (it is a focused task screen).
9. **Sample values don't match Figma's examples.** Fasting glucose is 112 in code against Figma's 96, and creatinine is 0.88 against Figma's 0.8. This makes side-by-side review against the screenshots noisy.
10. **Token gaps:**
    - `corner/panel` 20 is missing.
    - space 24/32/64 aren't named.
    - `--ease-out` isn't Figma's curve.
    - There are no duration tokens; Figma uses 150, 250 and 900.
11. **Hard-coded px values:** about 45 arbitrary `[Npx]` classes. Most are in `Tube.tsx` (17), followed by layout widths (248, 560, 640, 1200) and min-heights (76, 88).
12. **Interactive states aren't in Figma.** Hover and pressed shades (`primary-hover`, `tint-hover`) were derived by me, so they need recording as decisions, or you can add variants in Figma.
13. **`text-h1-lg` / `text-value-lg`** are code-only styles (see the typography section). They should be aliased to Display phone.
14. **Story chips:** Figma places them bottom-right, overlapping the rack's base. In code they sit under the rack in normal flow, and on phone they become a wrapping row.
15. **The rack is missing on Home desktop and the doctor-page previews.** The v1 marketing page uses a front-on large rack ("Normal range, up to 5.6%" as a green band behind the tubes) that differs from the v2 shelf. If both pages are kept, both renderings are needed.

## Where PART B disagrees with Figma or the code

Figma wins for design and the code wins for what exists. Corrected in `UI-ARCHITECTURE.md`.

- **Navigation:**
  - Figma: Home · Upload · Trends · Ask · More, with no FAB, and a side nav from desktop.
  - Part B: Home · Results · Track · Companion · Me + FAB.
  - Figma kept; new screens go under More.
- **Routes:**
  - Static export can't serve `/results/:id`.
  - Existing routes: `/home`, `/upload`, `/upload/check`, `/report?id=`, `/result?code=`, `/trends?code=`, `/timeline`, `/ask`, `/alerts`, `/share`, `/more`, `/profiles`, `/privacy`, `/shared#token`.
- **Desktop breakpoint:** the code switches at 900 px (Figma frames are 360 and 1440). Part B says 1024.
- **Dark theme:** not in Figma.
- **Stack:** Part B expects TanStack Query, react-hook-form + zod, `motion`, R3F and openapi-typescript. None are installed.

## Open questions (need answers before A1)

1. **Gradients.** The first brief said "no gradients", but Figma's rack uses six. Proposal: allow gradients **only inside the 3D tube rack** (exact Figma stops) and nowhere else in the UI.
2. **Shadows, glass, tilt.** Figma has none in the UI, while Part A asks for elevation shadows, glass bars, TiltCard and FlipCard. Proposal: add them as subtle, token-driven additions, recorded as "not from Figma", with no change to Figma's flat look at rest. Alternatively, keep the UI flat and put depth only in the rack and hero.
3. **Fonts.** Figma defines only Anek Latin. Proposal: keep Anek Latin for all three roles, with the numeric role = Anek Latin plus `tabular-nums`. That is already verified and adds no download. The alternative is a pairing such as Space Grotesk / Inter / Inter tabular, which would move away from Figma.
4. **Dark theme.** Figma has a Light mode only, so dark values would have to be invented. Options: skip it, or have me propose a dark palette for you to approve (and ideally add to Figma as a mode).
5. **Git.** `web/.git` holds only Create Next App's first commit and has no remote. To branch and commit per phase from the repo root, I'd remove that nested `.git`. The alternative is to treat `web/` as its own repo and commit only there.
6. **Part B navigation.** OK to keep Figma's five tabs and add the new Part C screens (Track, Goals, Care plan, Journal, Meds, Risk, Connect, Urgent help) under More, plus the side nav?
7. **The two marketing designs.** Should `/` be the v2 3D story (`7:74`–`7:127`) followed by the v1 sections (`5:166`: How it works, Safety, For doctors, Closing, Footer) as one page, with Part E's `/showcase` built later on top of that?
8. **Master prompt file.** Save it as `docs/claude/MASTER-PROMPT.md`, so a new session can continue from `PROGRESS.md` alone?

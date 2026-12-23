# MyCareOS version 3: from blood reports to a whole health system

This is the master brief. It replaces earlier upgrade prompts. Keep `docs/claude/PROGRESS.md` and `docs/claude/UI-ARCHITECTURE.md` up to date as you work.

**Goal:** help people understand, track and act on their health, and save them time, without ever acting as a doctor.

## 0. Answers to your open questions
1. **Gradients:** only inside drawn 3D objects (tube rack, day tubes, dumbbell). None on surfaces, buttons or text.
2. **Shadows, glass, tilt:** keep the interface flat, as Figma is. Remove `shadow-lg` and `backdrop-blur`. Do not build TiltCard, FlipCard, GlassSurface, HealthOrb or TrendRibbon. Depth belongs to the 3D objects.
3. **Fonts:** Anek Latin only. Add `tabular-nums` to every number.
4. **Dark theme:** yes. Figma's "Colours" collection now has a **Dark** mode. Values are in `docs/design/tokens-v3.css`. Offer Light, Dark and Match my phone.
5. **Git:** use one repository at the root. First confirm `web/.git` has only the starter commit, no remote and no other branches. If so, rename it to `web/.git-old` (do not delete it), ignore it, commit everything, then commit after each phase. Never commit `.env` files.
6. **Navigation:** Figma has changed. Tabs are now **Today, Results, Track, Ask, More** (component `14:352`). Adding a report is a button on Today and Results.
7. **Marketing page:** one page: the 3D story, then How it works, Safety, For doctors, Closing and Footer (`5:166`). No separate showcase.
8. **This file** is the saved master prompt.

**Two corrections to the audit**
- `web/lib/tubes.js` is a flat SVG version. The real 3D scene (Three.js, drag to turn, scroll camera, liquid that moves) is `docs/prototype/tubes.js`. Use it unchanged with `three@0.187.0`. See section 3I for where 3D is used. Keep the SVG version as the fallback when WebGL fails.
- Figma does have component sets: Button `2:222` (3 types × 5 states), Status label `2:212`, Range bar `2:246`, Marker row `2:326`, Field `2:339`, Day tube `14:191`, Task row `14:206`, Choice `14:240`. Use the Button states instead of invented hover and pressed colours.

## 1. What the system may and may not do
**It may:** explain what a test measures, compare with the lab's range and past results, show patterns, remind, organise, prepare questions, repeat published public guidance with its source, repeat instructions the person's own clinician gave them, and tell people when to seek care.

**It must never:** diagnose, name a likely disease from symptoms, start, stop or change a medicine or dose, create a rehab or treatment plan, say someone is safe to delay care, set calorie or weight-loss targets, or give one overall "health score".

Rules for every feature:
- Alerts and suggestions come from written rules in code with tests. Never from an LLM or ML model.
- Every rule lives in `backend/app/guidance.py` with an id, a plain reason, a source URL, a review date and `clinician_reviewed: false`. The app shows the reason and source.
- The most serious item always comes first. Urgent items cannot be hidden without opening them.
- AI only rewords facts that the backend supplies. Reject any answer containing a number that was not supplied.
- Chest pain, trouble breathing, fainting, stroke signs, severe bleeding or severe allergy opens Urgent help at once, before anything is saved and without AI.
- Mentions of wanting to die or self-harm open Urgent help with Tele-MANAS 14416 and 112 (India), Lifeline 13 11 14 and 000 (Australia).
- No streak loss, guilt or red marks for missed days. Every tracker is optional and can be hidden, weight included.
- People under 18, pregnant people, and anyone who says they have a heart condition or recent surgery get no workout suggestions, only "ask your clinician first".
- Status always has an icon and words, never colour alone.

## 2. Figma
File `8VPq4FNEJqOVO7w1REXld1`, page **Health system v3**. Images are in `docs/design/v3/`. Read a frame only when its image is not clear enough, one at a time, and save notes to `docs/design/figma-notes.md`.

| Screen | node-id | Route |
|---|---|---|
| Today (phone / desktop / dark / desktop dark) | 15:100 / 16:1065 / 16:1008 / 16:1294 | `/home` |
| Results | 16:358 | `/results` |
| Report in plain words | 15:503 | `/report?id=` |
| Track | 15:234 | `/track` |
| Daily check-in | 15:347 | `/track/check-in` |
| Blood pressure week | 16:473 | `/track/blood-pressure` |
| Symptoms | 16:566 | `/track/symptoms` |
| Workout | 15:394 | `/workout` |
| Recovery | 15:445 | `/recovery` |
| Goals | 15:552 | `/goals` |
| Check-ups | 16:691 | `/check-ups` |
| Your patterns | 16:779 | `/patterns` |
| Visit prep | 16:623 | `/visit` |
| Emergency card | 16:823 | `/emergency-card` |
| Urgent help | 16:854 | `/urgent` |
| More | 16:884 | `/more` |
| New components | 14:97 | |

Existing screens keep their designs and routes. Results replaces the results part of the old Home. Transitions: tabs dissolve 150 ms, opening a screen pushes left 250 ms, going back pushes right 250 ms, all ease-out, and off for reduced motion. Urgent help must be reachable in one tap from Today, Track, Ask and Symptoms, and must work offline.

## 3. Features and their rules

### A. Understand
- **Report explained:** three things to know (most serious first, then biggest change, then best news), what can affect results, and questions to ask. Text comes from templates in `guidance.py`; AI may reword it.
- **More from the same data:** estimated average glucose = 28.7 × HbA1c − 46.7 (mg/dL); non-HDL cholesterol = total − HDL. Show the formula and "calculated by MyCareOS, not your lab".
- **eGFR** (CKD-EPI 2021, from creatinine, age, sex): doctor summary only, adults only, marked as calculated.
- **Save a repeat test:** if a test was confirmed in the last 30 days, say so before the user books another. Never say a repeat is unnecessary, because their doctor may want one.
- **Compare labs:** show converted units, and say when a change may come from using a different lab.

### B. Track
- One-tap logs: blood pressure, heart rate, weight, blood sugar, sleep, workouts, mood, symptoms, medicines. Save works offline and syncs later without duplicates (client-made id).
- **Daily check-in:** sleep, energy, soreness and three warning signs.
- **Blood pressure week:** two readings, one minute apart, morning and evening for 7 days. Leave out day 1 and average the rest. Give an average only after at least 12 readings following day 1. Existing urgent limits still apply to every single reading.
- **Day tubes:** one step each for check-in, movement, sleep and medicines logged. They show logging, not health. If no medicine is due that day, use three steps.

### C. Move
- Weekly target from WHO: 150 to 300 minutes of moderate activity, or 75 to 150 vigorous, plus strength on 2 or more days. Vigorous minutes count double. The user can set less.
- Workout builder: choose equipment, time and level from a fixed exercise library written in the repo. Log sets, repeats, weight and effort. Suggest a small increase only after two sessions completed comfortably.
- **Readiness**, a simple product rule that is not medically validated and must say so. One point each: slept under 6 hours, very sore, low energy, resting heart rate 10 or more above their usual (needs 7 readings). 0 or 1 = as planned, 2 = go lighter, 3 or 4 = rest or gentle walk.
- If haemoglobin or potassium is out of range, or a blood pressure alert is open, never suggest more than light activity and say "ask your doctor before hard workouts".
- Always show when to stop: chest pain, dizziness, unusual breathlessness.

### D. Recover
- The person enters or photographs instructions from their own clinician, and confirms each step. The app schedules them, logs pain from 0 to 10, and shows the original.
- Never add, remove or progress an exercise. If pain rises for 2 days in a row, or a warning sign from the sheet is ticked, show "call your clinic" with their number.

### E. Plan and save time
- **Goals:** at most 3 active, small and specific, with an optional reason linked to a result.
- **Check-ups:** due items from the person's own reminders, plus "ask at your next visit" items. India's national programme screens people over 30 for high blood pressure, diabetes, and oral, breast and cervical cancer. Do not state how often unless a source is stored with the rule.
- **Visit prep:** chosen questions, what changed, blood pressure average, symptoms and medicines on one page. After the visit, record what the doctor said and turn it into reminders the user confirms.
- **Emergency card:** details typed by the user, works offline, printable, with a reminder every 6 months. No public link.
- **Family:** all of the above per profile, with the person's name always visible so nothing is logged for the wrong person. Each profile needs its own consent.
- **Find anything:** one search across reports, visits, notes and medicines.

### F. Your patterns
- Compare only the user's own days: walking and sleep, sleep and resting heart rate, time of day and missed doses.
- Show one only with at least 14 logged days, 5 or more in each group, and a difference larger than normal day-to-day change (use a permutation test, p < 0.05). Limit to 3 at a time.
- Always say how many days were used and "this shows a link, not a cause". Never compare medicines with results.

### G. Ask
- Answers from all of the user's records, with a link to every source, plus actions: "add to visit notes", "set a reminder", "log this". Actions always need a tap to confirm.
- A **Sunday review**: what was logged, what changed, one suggestion, and what is coming up.

### H. Connect
- Import Apple Health export and CSV files for steps, sleep, heart rate and workouts. Read only the chosen types, in the browser, and send only daily totals. No live sync: a web app cannot read Apple Health or Health Connect directly.

### I. 3D objects
All plain Three.js in `web/lib/three/`, sharing the materials and lights from `docs/prototype/tubes.js`.
- **Blood tube rack:** marketing page story, and a "See in 3D" button on Trends that shows the user's last four results against their real limit.
- **Dumbbell:** Workout. Plates change with the chosen weight. Drag to turn.
- **Day tubes:** the week panel on desktop Today, filling when something is logged. Phones use the flat component to save battery.
- Every scene has a flat version and the same values as text. The app must be fully usable with 3D off, and Settings has a switch for it.

### J. What each kind of data unlocks
| When the user adds | MyCareOS can |
|---|---|
| One report | Explain it, flag what is out of range, write doctor questions |
| Three or more reports | Show trends and when a result crossed its limit |
| Blood pressure for a week | Give a fair average for the doctor |
| Sleep and check-ins | Adjust workouts and find patterns |
| Medicines | Remind, show missed doses, fill the emergency card |
| Symptoms | Show when they started and add them to visit notes |
| Clinic instructions | Run a recovery checklist and track pain |
| Visit notes | Turn the doctor's advice into reminders |
| Family profiles | Let a carer do all of this for a parent |

Show locked features as "Add 2 more reports to see your trend", never as an empty screen.

## 4. Backend and data
- Add migration `002_health_system.sql`. New tables: `daily_logs`, `workouts`, `workout_sets`, `recovery_plans`, `recovery_steps`, `pain_logs`, `symptoms`, `goals`, `check_ups`, `visits`, `visit_questions`, `emergency_cards`. Extend existing tables instead of duplicating vitals, medicines, reminders or events. Row-level security on all, and the same 404 rule for other people's data.
- Dates belong to the user's time zone. Store it on the profile.
- Free-tier limits: keep daily totals, not raw sensor data. Compress photos before upload.
- Include every new table in export and delete. Encrypt nothing yourself; use Supabase's features.
- Regenerate TypeScript types from `/openapi.json` with `openapi-typescript`. Add TanStack Query only for caching and offline logs. Do not add other libraries without a reason in PROGRESS.md.
- Sample data: Asha Raman, 52, matching Figma exactly (HbA1c 6.2, haemoglobin 11.4, LDL 118, fasting glucose 96, creatinine 0.8), plus her father Raman with a knee recovery plan. Dates relative to today.

## 5. Order of work
Commit after each phase. A phase is finished only when its checks pass.

1. **Foundation:** git, tokens, dark mode, tabular numbers, Button states, new navigation, transitions, remove shadows and blur, component folders.
2. **Marketing page:** real 3D scene, all sections, gaps closed.
3. **Existing screens:** match Figma, fix the 15 audit gaps that still apply.
4. **Backend for tracking:** migration, `guidance.py`, routes, tests.
5. **Today, Results, Report explained, Track, check-in, blood pressure, symptoms, Urgent help, Emergency card.**
6. **Workout, readiness, Goals, Recovery.**
7. **Visit prep, Check-ups, Patterns, Ask actions, Sunday review, search.**
8. **Imports, offline logging, family.**
9. **Final check:** everything below, plus README and a demo script for the viva.

## 6. Checks
- Backend: `ruff check .` and `pytest`. Test every rule just below, at and above its limit, the emergency words, wrong-profile access, time zones, and that no AI output can create an alert.
- Web: type check, lint, build, and Playwright tests for: add report to visit page; check-in with chest pain to Urgent help; low haemoglobin limiting a workout; offline log then sync; share then revoke.
- Look at every screen at 360, 900 and 1440 px in light and dark, next to its Figma image. No sideways scroll, no console errors, text contrast at least 4.5:1, targets at least 44 px, works by keyboard and at 200% zoom.
- 3D: under 250 KB compressed, loaded only on the screens in section 3I, and still when off screen or with reduced motion.

## 7. How to work
- Agents are in `.claude/agents/`. The main session plans, gives out work, merges and commits. Run backend and designer together, then 3d and frontend together, then checker alone. Each agent stays in its own folders.
- Give each agent one clear task with the section numbers it needs. If agents are unavailable, do the same work yourself in the same order.
- Work through the phases without waiting for approval. Stop only for something that cannot be undone, costs money, needs a password or key, or conflicts with section 1.
- If you cannot test something, say so. Never report a check you did not run, skip a failing test or fake data.
- Update PROGRESS.md after each phase: done, not done, decisions, next step.
- Use synthetic data only. Show "MyCareOS explains and organises. It does not diagnose." on every results screen.

## 8. Before real patients use it
This is a student project. Real use would need a clinician to review `guidance.py` and `catalog.py`, testing on real anonymised reports, a check of whether India's CDSCO treats it as medical device software, compliance with the Digital Personal Data Protection Act, and paid hosting with backups. Put this list in the README.

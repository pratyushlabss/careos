# MyCareOS API, version 3 (for the front end)

The source of truth is `GET /openapi.json` (every new route has a typed response model; generate types with
`openapi-typescript`). This page is the short version: routes, bodies, response shapes and the exact text the
UI must show. All `/profiles/{pid}/...` routes need `Authorization: Bearer <token>` and return **404** for a
profile (or any row) that is not the signed-in user's. Errors are always `{ detail: string }`, one plain sentence.

Dates (`YYYY-MM-DD`) are in the **profile's time zone** (`profile.time_zone`, default `Asia/Kolkata`).
Times are ISO 8601 in UTC; use `local_text` where the API gives it.

## Offline logging
Every log a phone can create offline accepts `client_id` (8 to 80 characters, `[A-Za-z0-9_.:-]`, made by the
client, unique per profile): vitals, check-in, daily logs, symptoms, workouts, workout sets, pain logs.
First save: **201**. Re-sending the same `client_id`: **200** with the row already saved (never a duplicate,
never overwritten). Queue offline writes and replay them; treat 200 and 201 as success.

## Shared types
```ts
type RuleRef = { id: string; reason: string; source_name: string; source_url: string;
                 review_date: string; clinician_reviewed: false };   // show reason + source next to a suggestion
type Call = { label: string; number: string; region: "IN" | "AU"; note: string };
type Urgent = { kind: "emergency" | "self_harm"; title: string; text: string; call_now_for: string;
                matched: string[]; calls: Call[]; rule: RuleRef };   // open Urgent help at once
type ReadingUrgent = { title: string; text: string; rule: RuleRef }; // a single reading over a limit
type Notice = { title?: string | null; text: string; labs?: string[] | null; days_ago?: number | null; rule: RuleRef };
type ComingUp = { kind: "visit" | "reminder" | "check_up" | "emergency_card"; id: string | null;
                  title: string; subtitle: string | null; date: string };
type AlertBrief = { level: "urgent" | "attention" | "watch"; rule: string; title: string; text: string };
```
Existing alerts (`GET /profiles/{pid}/alerts`, dashboard) now also carry `guidance: RuleRef`; `rule` is the
guidance id.

## Routes

### Profile
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/profiles`, `/profiles/{pid}` | | `Profile[]`, `Profile` |
| POST | `/profiles` | `{name, relation?, sex?, birth_year?, consent: true, time_zone?}` | `Profile` (422 bad time zone) |
| PATCH | `/profiles/{pid}` | `{name?, sex?, birth_year?, time_zone?, pregnant?, heart_condition?, recent_surgery?}` | `Profile` |

`Profile = {id, name, relation, sex, birth_year, age, is_demo, created_at, time_zone, pregnant, heart_condition, recent_surgery}`

### Today and tracking
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/profiles/{pid}/today` | | `Today` |
| POST | `/profiles/{pid}/check-in` | `{client_id?, date?, sleep_hours?, sleep_quality?: "badly"\|"okay"\|"well", energy?: "low"\|"okay"\|"high", soreness?: "no"\|"a_little"\|"very", mood?: "low"\|"okay"\|"good", warning_signs?: {chest_pain, fainting, breathing}, notes?}` | `CheckInResult` (201 new day, 200 same day merged or retry) |
| GET | `/profiles/{pid}/daily-logs?days=30` | | `DailyLog[]` newest first |
| POST | `/profiles/{pid}/daily-logs` | `{client_id?, date?, sleep_hours?, mood?, steps?, active_minutes?, resting_hr?}` | `DailyLog` (one-tap sleep, mood, steps, resting heart rate) |
| GET | `/profiles/{pid}/vitals?limit=60` | | `Vital[]` |
| POST | `/profiles/{pid}/vitals` | `{client_id?, taken_at?, heart_rate?, systolic?, diastolic?, spo2?, weight_kg?, blood_sugar? (mg/dL), blood_sugar_timing?: "fasting"\|"before_meal"\|"after_meal"\|"random", bp_session?: "morning"\|"evening"}` | `Vital` |
| GET | `/profiles/{pid}/vitals/bp-week` | | `BpWeek` |
| GET | `/profiles/{pid}/symptoms` | | `Symptom[]` |
| POST | `/profiles/{pid}/symptoms` | `{client_id?, description, severity?: "mild"\|"medium"\|"severe", started?: "today"\|"this_week"\|"longer", started_on?, add_to_visit?}` | `SymptomResult` |
| PATCH | `/profiles/{pid}/symptoms/{sid}` | `{ended_on?, add_to_visit?, severity?}` | `Symptom` |
| POST | `/profiles/{pid}/imports` | `{source: "apple_health"\|"health_connect"\|"csv"\|..., totals: {date, type: "steps"\|"sleep"\|"heart_rate"\|"workout", value, intensity?}[]}` | `{added, updated, duplicates, kept_existing, days}` |

```ts
type TubeStep = { key: "check_in" | "movement" | "sleep" | "medicines"; label: string; done: boolean };
type Today = { date: string; time_zone: string; greeting: string; profile_name: string;
  steps: TubeStep[];                       // 4 steps, or 3 when no medicine is due today
  week: { date: string; weekday: "Mon"|...; done: number; total: number; is_today: boolean }[];  // Mon..Sun
  week_done: number; week_total: number; week_text: string;   // "You logged 9 of 12 things this week"
  tasks: { kind: "medicine"|"check_in"|"workout"|"recovery"|"bp_week"|"reminder"; id: string|null;
           title: string; subtitle: string|null; done: boolean }[];
  coming_up: ComingUp[]; top_alert: AlertBrief | null; footer: string };
type DailyLog = { id; date; client_id; sleep_hours; sleep_quality; energy; soreness; mood; steps;
                  active_minutes; resting_hr; checked_in: boolean; sources: Record<string,string>; notes };
type CheckInResult = { saved: boolean; urgent: Urgent | null; log: DailyLog | null };
type Vital = { id; taken_at; heart_rate; systolic; diastolic; spo2; weight_kg; blood_sugar; blood_sugar_timing;
               bp_session; bp_week_start; source; client_id; assessment: "usual"|"unusual"|"learning"|null;
               unusual: object; urgent: ReadingUrgent | null };
type BpWeek = { started: boolean; start: string|null; day: number /*1-7*/; days: {day; date; morning: number; evening: number}[];
                readings_after_day1: number; needed: number; average: {systolic; diastolic; readings} | null;
                complete: boolean; ready_on: string|null; text: string; intro: string; how: string; grid: string;
                readings: Vital[]; rule: RuleRef };
type Symptom = { id; client_id; description; severity; started_label; started_on; ended_on; add_to_visit;
                 created_at; notice: Notice | null };
type SymptomResult = { saved: boolean; urgent: Urgent | null; symptom: Symptom | null };
```
Rules for these routes:
- **Check-in and symptoms check emergency words and ticked warning signs before anything is saved.** If
  `urgent` is not null, `saved` is false: open Urgent help at once. Nothing was stored.
- Every vital reading is checked against the urgent limits: show `urgent` whenever it is not null, also during
  a blood pressure week.
- A reading with `bp_session` joins the current blood pressure week (a new week starts if none is running).
- Day tubes show logging, not health: check-in done, movement (workout, steps or active minutes logged),
  sleep logged, and at least one due medicine dose logged.
- Imports accept **daily totals only** (extra fields such as timestamps are refused with 422; one total per
  date and type). Re-importing the same date + type + source is a duplicate; a value typed by hand or from
  another source is kept. Imported workouts become one workout per day per source.
- Sleep is a daily total on the daily log (`sleep_hours` on date D = the night before D), not a vital.

### Move
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/exercises?equipment=&level=&max_minutes=` | | `Exercise[]` (fixed library, sign-in needed) |
| GET | `/profiles/{pid}/workouts?days=28` | | `Workout[]` |
| POST | `/profiles/{pid}/workouts` | `{client_id?, date?, kind: "strength"\|"walk"\|"cardio"\|"mobility"\|"sport"\|"other", title, minutes, intensity?: "light"\|"moderate"\|"vigorous", effort? 1-10, notes?, sets?: SetIn[]}` | `Workout` |
| POST | `/profiles/{pid}/workouts/{wid}/sets` | `SetIn = {client_id?, exercise_id (library id or "custom:..."), set_no?, reps?, weight_kg?, seconds?, effort? 1-10, completed?}` | `WorkoutSet` |
| GET | `/profiles/{pid}/workouts/week?day=` | | `Activity` |
| GET | `/profiles/{pid}/readiness` | | `ReadinessView` |
| GET | `/profiles/{pid}/workouts/plan?equipment=chair,dumbbells&minutes=25&level=beginner` | | `WorkoutPlan` |
| GET | `/profiles/{pid}/goals` | | `{goals: Goal[], active_count, max_active: 3, why, rule}` |
| POST | `/profiles/{pid}/goals` | `{title, kind?: "activity_minutes"\|"sleep_nights"\|"custom", target?, per_week?, reason?, linked_marker?}` | `Goal` (409 when 3 are active) |
| PATCH | `/profiles/{pid}/goals/{gid}` | `{title?, target?, reason?, active?}` | `Goal` (409 reactivating a 4th) |
| DELETE | `/profiles/{pid}/goals/{gid}` | | 204 |

```ts
type Exercise = { id; name; kind: "strength"|"cardio"|"mobility"; equipment: "none"|"chair"|"wall"|"dumbbells"|"band";
                  level: "beginner"|"intermediate"; intensity: "light"|"moderate"|"vigorous"; minutes; sets; reps; seconds; how };
type Activity = { week_start; moderate_minutes; vigorous_minutes; counted_minutes; target_minutes; who_range: [150,300];
                  met; strength_days; strength_target: 2; strength_met; text /* "95 of 150 minutes this week" */; why; rule };
type Limits = { mode: "none"|"light"|"normal"; reasons: string[]; text: string|null; stop_signs: string; rule: RuleRef };
type Readiness = { points: 0|1|2|3|4; level: "as_planned"|"go_lighter"|"rest"; title; reasons: string[];
                   usual_resting_hr: number|null; disclaimer: string; rule: RuleRef };
type ReadinessView = { date; readiness: Readiness; limits: Limits; headline: string /* "Go lighter today" */;
                       text: string /* "You slept 5 h 40 min and your haemoglobin is low. Ask your doctor before hard workouts." */;
                       stop_signs: string; progressions: {exercise_id; suggest: {weight_kg?: number; reps?: number}; text; rule}[] };
type WorkoutPlan = { allowed: boolean; title; minutes; level; equipment: string[];
                     items: {exercise: Exercise; sets; reps; seconds; weight_kg; note /* "Planned 8 kg, lowered for today." */}[];
                     limits: Limits; readiness: Readiness; stop_signs: string };
type Goal = { id; title; kind; target; per_week; reason; linked_marker; active; progress: number|null;
              progress_text: string|null /* "95 minutes so far", "1 of 3 nights so far" */; week: boolean[7]|null };
```
- `limits.mode === "none"` (under 18, pregnant, heart condition, recent surgery, or no birth year): show only
  "Ask your clinician first." and no workout suggestions; `plan.allowed` is false.
- `limits.mode === "light"` (haemoglobin or potassium outside the lab range, or an open blood pressure alert):
  plans contain light exercises only; show "Ask your doctor before hard workouts."
- Always show `stop_signs`. Always show `readiness.disclaimer` with readiness.
- Light minutes do not count towards the WHO minutes; vigorous minutes count double. An active
  `activity_minutes` goal with a lower target becomes the weekly target.

### Recovery
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/profiles/{pid}/recovery-plans` | | `RecoveryPlan[]` |
| POST | `/profiles/{pid}/recovery-plans` | `{title, clinic_name?, clinic_phone?, clinician_name?, starts_on?, days, original_text?, source_note?, warning_signs: string[], steps: {title, detail?, slot?: "morning"\|"afternoon"\|"evening"\|"any"}[]}` | `RecoveryPlan` (steps start unconfirmed) |
| GET | `/profiles/{pid}/recovery-plans/{plan_id}` | | `RecoveryPlan` |
| POST | `.../recovery-plans/{plan_id}/steps` | `{title, detail?, slot?}` | `RecoveryStep` (unconfirmed) |
| POST | `.../recovery-plans/{plan_id}/steps/{step_id}/confirm` | | `RecoveryPlan` |
| POST | `.../recovery-plans/{plan_id}/steps/{step_id}/done` | `{done?: true, date?}` | `RecoveryPlan` (409 if not confirmed) |
| POST | `.../recovery-plans/{plan_id}/pain` | `{client_id?, date?, pain? 0-10, warning_signs?: string[] (from the plan), notes?}` | `{saved, urgent: Urgent\|null, plan: RecoveryPlan\|null}` |

```ts
type RecoveryPlan = { id; title; clinic_name; clinic_phone; clinician_name; starts_on; days; day /* "day 6 of 14" */; status;
  original_text /* show the original */; source_note; warning_signs: string[];
  steps: {id; title; detail; slot; position; confirmed; done_today}[];
  pain_logs: {id; client_id; date; pain; warning_signs: string[]; steps_done: string[]; notes}[];
  check: { call_clinic: boolean; pain_trend: "easing"|"rising"|"steady"|null; reasons: string[];
           title: "Call your clinic"|null; text: string|null; clinic_phone; never_change: string; rule: RuleRef } };
```
Show `check.title`/`check.text` with a call button when `call_clinic` (pain rose two days in a row, or a
warning sign was ticked in the last two days). Show `never_change` near the steps.

### Plan: check-ups, visits, emergency card
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/profiles/{pid}/check-ups` | | `{due_now, ask_next_visit, done, upcoming: CheckUp[], intro}` |
| POST | `/profiles/{pid}/check-ups` | `{title, kind?: "test"\|"visit"\|"screening"\|"vaccine"\|"other", due_on?, done_on?, note?}` | `CheckUp` |
| PATCH | `/profiles/{pid}/check-ups/{cid}` | `{title?, due_on?, done_on?, note?}` | `CheckUp` |
| GET | `/profiles/{pid}/visits` | | `Visit[]` |
| POST | `/profiles/{pid}/visits` | `{title, clinician?, place?, starts_at}` (no zone = profile's zone) | `Visit` |
| GET | `/profiles/{pid}/visits/{vid}/prep` | | `VisitPrep` |
| POST | `/profiles/{pid}/visits/{vid}/questions` | `{text, source?: "report"\|"workout"\|"symptom"\|"ask"\|"user", chosen?}` | `VisitQuestion` |
| PATCH | `/profiles/{pid}/visits/{vid}/questions/{qid}` | `{text?, chosen?, position?}` | `VisitQuestion` |
| DELETE | `/profiles/{pid}/visits/{vid}/questions/{qid}` | | 204 |
| POST | `/profiles/{pid}/visits/{vid}/after` | `{notes}` | `Visit` with `proposed_reminders` (nothing created) |
| POST | `/profiles/{pid}/visits/{vid}/reminders` | `{reminders: {title, due_on}[]}` (what the user confirmed, edited) | `Reminder[]` (201) |
| GET | `/profiles/{pid}/emergency-card` | | `EmergencyCard` |
| PUT | `/profiles/{pid}/emergency-card` | `{blood_group?, allergies?, conditions?, medicines?, contacts?: {name, relation?, phone?}[] (max 3), notes?}` | `EmergencyCard` |
| POST | `/profiles/{pid}/emergency-card/reviewed` | | `EmergencyCard` (404 if none) |

```ts
type CheckUp = { id: string|null; title; subtitle /* "Was due 15 December", "No visit recorded yet", "15 December 2026" */;
                 kind; due_on; done_on; source: "user"|"programme"|"reminder"; rule: RuleRef|null };
type VisitQuestion = { id; text; source; source_label /* "From your report" */; chosen; position };
type Visit = { id; title; clinician; place; starts_at; local_text /* "Tuesday 29 December, 10:30" */; upcoming;
               after_notes; after_recorded_at; proposed_reminders: {title; due_on}[]; questions: VisitQuestion[] /* chosen first */ };
type VisitPrep = { visit: Visit; intro; suggested_questions: VisitQuestion[] /* id "suggested-N": POST them to add */;
                   packed: {key: "what_changed"|"bp_week"|"symptoms"|"medicines"; title; subtitle}[];
                   what_changed: AlertBrief[]; bp_week: BpWeek; symptoms: Symptom[]; medicines: Medicine[] };
type Reminder = { id; title; due_on; done; done_at; overdue; note; source: "user"|"visit"|"check_up"|"ask"; visit_id };
type EmergencyCard = { exists; profile_name; age; blood_group; allergies; conditions; medicines;
                       medicines_suggestion /* from their medicine list, to prefill */; contacts; notes; reviewed_at;
                       review: {due_on; due: boolean; text; rule} | null; note; privacy; calls: Call[] };
```
- After a visit, show `proposed_reminders` as editable rows with tick boxes; send only the ticked ones.
  Proposals come from sentences with "in 3 months", "after 2 weeks", "next month" (rule, not AI).
- The emergency card has **no share or public link**. Cache it on the device so it works offline; printable.

### Patterns, review, search, report explained, Ask, guidance
| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/profiles/{pid}/patterns` | | `{patterns: Pattern[] (max 3), logged_days, min_days: 14, locked_text: string\|null, footer, rule}` |
| GET | `/profiles/{pid}/sunday-review?day=` | | `SundayReview` (the Monday-to-Sunday week containing `day`, default today) |
| GET | `/profiles/{pid}/search?q=` (2-100 chars) | | `{query, hits: {kind: "report"\|"result"\|"visit"\|"visit_question"\|"note"\|"medicine"\|"symptom"; id; title; snippet; date; link}[]}` |
| GET | `/profiles/{pid}/reports/{rid}/explained` | | `Explained` (409 if the report is not confirmed) |
| POST | `/profiles/{pid}/ask` | `{question}` | `{answer, sources, mode, urgent: Urgent\|null, actions: AskAction[]}` |
| GET | `/guidance` | | every rule: `{id, area, reason, source_name, source_url, review_date, clinician_reviewed, texts}[]` (public) |
| GET | `/shared/{token}` | | doctor summary now has `calculated: Derived[]` (eGFR adults only, eAG, non-HDL) |

```ts
type Pattern = { kind: "walking_sleep"|"sleep_resting_hr"|"time_of_day_missed_doses"; title;
                 groups: {label; days; average; average_text /* "6 h 42 min", "80 bpm" */}[]; days_used; p_value;
                 text /* "From 23 days you logged. This shows a link, not a cause." */; caveat; detail: string|null; rule };
type SundayReview = { week_start; week_end;
  logged: {check_ins; workouts; counted_minutes; bp_readings; doses_taken; doses_expected; symptoms; nights_7h};
  changed: {title; text}[]; suggestion: Notice /* title "One suggestion" */; coming_up: ComingUp[] };
type Derived = { name; value; unit; formula; label: "Calculated by MyCareOS, not your lab."; rule: RuleRef };
type Explained = { report_id; lab_name; taken_on;
  three_things: {kind: "most_serious"|"biggest_change"|"best_news"; code; headline; text; status}[];
  affect: string; questions: string[]; derived: Derived[]; repeat_notices: Notice[]; different_lab: Notice|null;
  footer: string; rule: RuleRef; mode: "template" };
type AskAction = { type: "add_to_visit_notes"|"set_reminder"|"log_this"; label: string; payload: object };
```
- `patterns`: when `locked_text` is set show it instead of an empty screen. Always show each pattern's `text`
  (days used + "This shows a link, not a cause.") and the `footer`.
- `repeat_notices`: show the first one on Results as "Save a repeat test". Never say a repeat is unnecessary.
- Ask actions run **only after a tap**: `add_to_visit_notes` → `POST .../visits/{payload.visit_id}/questions
  {text: payload.text, source: "ask"}` (if `visit_id` is null, offer to create a visit first);
  `set_reminder` → `POST .../reminders {title: payload.title, due_on}` (user picks the date);
  `log_this` → open the logger for `payload.kind` (`blood_pressure | sleep | weight | heart_rate | blood_sugar |
  workout | symptom`). Emergency and medicine answers have no actions; `urgent` is set for emergencies.

### Existing routes that changed
- `GET/POST /profiles/{pid}/vitals`: new fields and `urgent` (above); typed response.
- `GET/POST /profiles/{pid}/medicines`, doses: `time_of_day` (`morning|afternoon|evening|night`) in body and
  response; doses default to today in the profile's time zone and record `taken_at`.
- `GET/POST/PATCH /profiles/{pid}/reminders`: `note`, `source`, `visit_id`; POST accepts `note`.
- `POST /profiles/{pid}/ask`: adds `urgent` and `actions`.
- `GET /me/export`: each profile now includes `daily_logs, workouts (with sets), recovery_plans (with steps and
  pain_logs), symptoms, goals, check_ups, visits (with questions), emergency_cards`. `DELETE /me/data` removes
  them all.

## Exact texts the UI must show
Urgent help (from `Urgent`, and offline as a fixed copy):
- Title: "Call 112". Text: "This could be an emergency. Call 112 (India) or 000 (Australia) now, or go to the
  nearest emergency department. MyCareOS cannot help in an emergency."
- Call now for: "Chest pain, trouble breathing, fainting, weakness or a drooping face, heavy bleeding, or a
  severe allergic reaction."
- Self-harm adds: "You do not have to face this alone. In India, call Tele-MANAS on 14416. In Australia, call
  Lifeline on 13 11 14. If you might act on these thoughts now, call 112 (India) or 000 (Australia)."
- Calls: Tele-MANAS, India 14416 "Free mental health support, any time"; Lifeline, Australia 13 11 14 "Crisis
  support, any time"; 112 India; 000 Australia.

Check-in: warning signs "Chest pain or tightness", "Fainting or severe dizziness", "Trouble breathing at
rest"; note "Ticking any of these opens urgent help."

Blood pressure week: "Two readings each morning and evening give your doctor a truer picture than one." ·
"Sit quietly for 5 minutes, feet flat and arm at heart level. Then take two readings, one minute apart." ·
"Top row morning, bottom row evening" · progress text from `BpWeek.text`.

Move: "Go as planned" / "Go lighter today" / "Rest or take a gentle walk" · "This is a simple product rule,
not a medical test. It is not medically validated." · "Ask your doctor before hard workouts." · "Ask your
clinician first." · "Stop if you feel chest pain, dizziness or unusual breathlessness." · "WHO suggests 150 to
300 minutes of moderate activity a week for adults, plus strength work on 2 days." · "You can set a smaller
target. Some activity is better than none."

Recovery: "Call your clinic" · "These steps are from your clinician's sheet. MyCareOS does not add, remove or
change them."

Report explained: "Recent illness, blood loss, what you ate and which lab you used can all change results.
Tell your doctor about them." · "Calculated by MyCareOS, not your lab." (formulas "28.7 x HbA1c - 46.7",
"Total cholesterol - HDL") · "Save a repeat test" · "These results come from different labs. Part of the change
may come from the lab, not from you."

Symptoms: "Tell your doctor about this" + `notice.text`.

Check-ups intro: "Reminders based on your age, sex and results. Your clinic decides what you need."

Emergency card: "You entered these details. Check them every six months." · "Anyone holding your phone can
read this. Include only what a helper would need."

Patterns: "This shows a link, not a cause." · "Patterns need at least 14 logged days. They never replace
medical advice."

Every results screen: "MyCareOS explains and organises. It does not diagnose." (`Today.footer`,
`Explained.footer`).

## Rules (all in `backend/app/guidance.py`, `clinician_reviewed: false`, review by 2027-06-30)
`GET /guidance` returns all of them. Ids: `critical_recent, out_of_range, borderline_worsening, bp_very_high,
spo2_low, reminder_overdue, emergency_words, self_harm, checkin_warning_signs, bp_week_average, readiness,
workout_light_only, workout_screen, workout_stop_signs, who_weekly_activity, progression, recovery_call_clinic,
report_explained, eag, non_hdl, egfr_ckd_epi_2021, repeat_test, different_lab, symptom_lasting,
npcdcs_screening, vaccines, emergency_card_review, patterns, sunday_review`. Product rules have the source
`docs/claude/MASTER-PROMPT.md` (a path in this repo, not a web page).

## Sample data (demo sign-in)
Asha Raman (sample), 52, Asia/Kolkata: latest report City Lab 8 days ago (HbA1c 6.2, haemoglobin 11.4 was
12.1, LDL 118 was 127, fasting glucose 96, creatinine 0.8); blood pressure week day 4 of 7 (10 readings after
day 1); 95 of 150 minutes this week; goals "Move 150 minutes a week" and "Sleep 7 hours or more"; family doctor
visit in 6 days at 10:30 with 3 questions; check-ups; 3 symptoms; emergency card; 24 days of logs (two
patterns show). Raman Krishnan (sample), 79: knee recovery day 6 of 14, pain 7, 6, 6, 5, 4, 3.

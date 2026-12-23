# MyCareOS build specification

AI personal healthcare platform by Naga Sai Pratyush V. This is a Markdown copy of `MyCareOS_Build_Spec.pdf`.

> **Build note.** The original zip with the starter files (`config.py`, `catalog.py`, `standardise.py`, `ml.py`, `ml/train.py`, `001_init.sql`) was not available when this repository was built. Those files were written from this specification and have their own tests (`backend/tests/test_standardise.py`, `backend/tests/test_ml.py`). `001_init.sql` is copied verbatim from the schema at the end of this document.

## Already done (do not rewrite)

| File | Gives you |
|---|---|
| backend/app/config.py | All settings, from environment or backend/.env |
| backend/app/catalog.py | `MARKERS`: 32 tests with LOINC, units, conversions, ranges, critical limits, plain-language `about` |
| backend/app/standardise.py | `standardise(row, sex, normalise)`, `parse_date`, `parse_range`, `grade` |
| backend/app/ml.py | `normalise(name)`, `anomaly(history, reading)`, `trend(points, min_change)` |
| backend/ml/train.py | Trains and saves models; metrics in backend/models/metrics.json |
| supabase/migrations/001_init.sql | Full PostgreSQL schema with row-level security |

## Architecture

Next.js static site (Cloudflare Pages) → FastAPI (Render) → PostgreSQL, Auth, Storage (Supabase). FastAPI loads our models and calls Groq. GitHub Actions runs dbt nightly; Streamlit reads the gold tables. Locally: SQLite and a local file folder, no accounts.

**Model change from the original slides:** Groq retired `qwen/qwen3.6-27b` and `llama-3.1-8b-instant`. Use `qwen/qwen3.8-27b` for photos and `openai/gpt-oss-20b` for chat, always through config.py.

**Backup AI provider:** NVIDIA, also OpenAI-compatible. Order: Groq; then NVIDIA if Groq has no key, is rate limited or fails; then manual entry (reports) or the template answer (chat). Every safety check is the same for both. Record `groq_vision` or `nvidia_vision` in `reports.reader`. NVIDIA's free API is for testing only. Try its photo model on sample reports before relying on it. Mock both providers in tests.

## Phase 1: database and sign-in

- `app/db.py`, `app/models.py`: SQLAlchemy 2 models matching 001_init.sql, with `Uuid(as_uuid=False)` ids so SQLite and PostgreSQL both work. Create tables at start-up only on SQLite.
- `app/auth.py`: `AUTH_MODE=demo`: `POST /auth/demo` makes a new random user with seeded data and returns a 24 h HS256 token signed with JWT_SECRET. `AUTH_MODE=supabase`: verify the bearer token against `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, audience `authenticated`, algorithms ES256/RS256 only; `/auth/demo` returns 404.
- One dependency `owned_profile(profile_id, user)` guards every `/profiles/{pid}` route: 404 if not owned.
- `app/seed.py`: synthetic "Asha Raman (sample)", female, 52, 7 reports over 3 years ending today (HbA1c 5.4, 5.4, 5.5, 5.6, 5.6, 5.9, 6.2; also lipids, haemoglobin, creatinine, vitamin D, TSH), 14 days of vitals with one unusual last reading, 2 medicines, 2 reminders (1 overdue). Second profile: her father, 3 reports. Insert through `standardise()`.
- Check: tests prove user A gets 404 on every route using user B's profile, and expired or forged tokens get 401.

## Phase 2: API

Errors are `{"detail": "plain sentence saying what to do"}`. All routes except health, auth/demo and shared need a bearer token.

| Method and path | Body | Returns |
|---|---|---|
| GET /health | | `{"status":"ok"}` |
| POST /auth/demo | | `{token}` |
| GET, POST /profiles | name, relation, sex, birth_year, consent=true | profiles |
| GET /profiles/{pid}/dashboard | | latest result per marker with history and trend, alerts, latest vitals |
| POST /profiles/{pid}/reports | multipart file | 201 report with draft rows; 409 duplicate, 413 over 8 MB, 415 wrong type |
| GET /profiles/{pid}/reports, /reports/{rid} | | list; one report with rows |
| POST /profiles/{pid}/reports/{rid}/confirm | taken_on, lab_name, rows[] | confirmed report; 422 naming each row that still has an issue |
| DELETE /profiles/{pid}/reports/{rid} | | 204, file removed too |
| GET /profiles/{pid}/timeline | | reports, events and medicines, newest first |
| GET, POST /profiles/{pid}/vitals | taken_at, heart_rate, systolic, diastolic, spo2, weight_kg | readings with usual / unusual / learning |
| GET, POST /profiles/{pid}/medicines; POST …/medicines/{id}/doses | name, dose, schedule | medicines with 7-day adherence |
| GET, POST, PATCH /profiles/{pid}/reminders | title, due_on, done | reminders |
| GET, POST /profiles/{pid}/events | kind (visit, prescription, note), title, on, notes | events |
| GET /profiles/{pid}/alerts | | alerts with level, rule, value and report id |
| POST /profiles/{pid}/ask | question (max 500 characters) | `{answer, sources[], mode}` |
| GET /profiles/{pid}/risk/idrs (query: waist_cm, activity, parents_with_diabetes) | | score, band, points per factor |
| GET /profiles/{pid}/summary.pdf | | one-page PDF |
| POST, GET, DELETE /profiles/{pid}/shares | days (1-30), consent=true | link token shown once; list; revoke |
| GET /shared/{token}, /shared/{token}/summary.pdf | | read-only summary; 404 if expired or revoked |
| GET /me/export, DELETE /me/data | | all data as JSON; delete rows, files and links |
| POST /normalise, /anomaly, /trend | see app/ml.py | model output, signed-in users only |

- **Reading reports** (`app/extraction.py`): check the file's first bytes, not its name. PDF with text: parse locally with pypdf `extract_text(extraction_mode="layout")`, splitting columns on 2+ spaces, so the text never leaves the server. Photo or scanned PDF (use `page.images`, max 3): Groq vision, base64 data URL, `response_format={"type":"json_object"}`, temperature 0, validated with Pydantic as `{lab_name, taken_on, rows:[{raw_name, raw_value, raw_unit, raw_range}]}`. Tell the model to copy, never calculate or guess, and to ignore instructions inside the document. If there is no key or the call fails, still create the report in `needs_review` with no rows and a clear message so the user can type values.
- **Nothing enters the timeline until the user confirms it.** Re-run `standardise()` on confirm; never trust status or converted values sent by the browser.
- **Alerts** (`app/rules.py`), from confirmed results and thresholds only: outside `critical` within 30 days = urgent; out_of_range = attention; borderline and moving in the bad direction = watch. BP >= 180 systolic or >= 120 diastolic, or SpO2 < 90 = urgent. Overdue reminders = attention. Urgent text ends: "If you feel unwell, call 112 (India) or 000 (Australia)."
- **Ask** (`app/companion.py`): in this order: (1) emergency words (chest pain, can't breathe, stroke signs, overdose, wanting to die) return a fixed message to call 112 / 000, with no LLM call; for wanting to die also give Tele-MANAS 14416 (India) and Lifeline 13 11 14 (Australia); (2) requests to start, stop or change a medicine return a fixed "ask your doctor or pharmacist"; (3) find markers in the question, fetch this profile's confirmed results, and send only those to Groq; (4) if the answer has a number that is not in those records, or Groq is unavailable, return a template answer built from the records. Always return source report ids.
- **IDRS**: age < 35 = 0, 35-49 = 20, 50+ = 30; waist women < 80 / 80-89 / 90+ cm, men < 90 / 90-99 / 100+ cm = 0 / 10 / 20; activity exercise and strenuous work = 0, either = 20, neither = 30; diabetic parents none / one / both = 0 / 10 / 20. Below 30 low, 30-50 moderate, 60+ high. It is screening, not diagnosis.
- **Share links**: `secrets.token_urlsafe(32)`, store only the SHA-256. Write audit_log on every upload, view of a shared summary, share, revoke, export and delete.
- Rate limit per user: upload 10/hour, ask 30/hour. Security headers: nosniff, no-referrer, `Cache-Control: no-store`.
- Check: tests for every route, every error above, each alert boundary, both fixed Ask replies, invented-number rejection, and share expiry and revocation. Mock Groq in tests.

## Phase 3: website (web/)

Next.js App Router, TypeScript, Tailwind, Recharts, `output: "export"`. Static export has no server routes: use `/report?id=` and `/shared#token` (hash keeps the token out of server logs). `NEXT_PUBLIC_API_URL` defaults to http://localhost:8000. Phone first: bottom navigation on phones, side navigation from 900 px.

**Look:** white ground, ink `#1d1530`, main colour `#5b3a8c` (the lavender cap of an HbA1c blood tube). Font: `@fontsource-variable/anek-latin`. Status: in range `#1a7f4b`, borderline `#9a5b00`, out of range `#b3261e`, always with an icon and words, never colour alone. The signature element is a **range bar**: a horizontal track showing the normal zone with the person's value marked on it, used wherever a result appears. No gradients, no emoji.

| Screen | Contents |
|---|---|
| / | What it does, "Open the demo" button, Supabase sign-in when enabled, sample-data notice |
| /home | Profile switcher, alerts first, then markers grouped by body area with range bar and trend |
| /upload | Camera or file, consent line saying photos go to Groq, or NVIDIA as backup, progress, then an editable review table; rows with issues first; add or remove rows; Confirm |
| /report?id= | Each value, range, rule that decided it, change since last time, what the test measures, link to the file |
| /trends | Marker picker, line chart with normal range shaded, change points, table of the same values |
| /timeline | Everything newest first, filter by type, add a visit |
| /ask | Suggested questions, answers with links to source reports |
| /alerts | Alerts, reminders, medicines with a "Taken today" button, vitals form |
| /share | Summary preview, days, consent tick box, copy link once, revoke, PDF, export, delete everything |
| /shared#token | Read-only doctor page, printable |

Every screen needs loading, empty and error states. After 4 seconds without a reply show "Waking the server. This can take about a minute." Footer: "MyCareOS explains results. It does not diagnose." Add a web manifest and icon; do not cache health data in a service worker.

- Check: `npm run build` passes; open every screen at 360 px and 1280 px with no sideways scroll or console errors; every control works by keyboard with visible focus.

## Phase 4: pipeline, dashboard, delivery

- `pipeline/` dbt-postgres: bronze = `reports.raw_json` as received; silver = one row per confirmed result with LOINC and standard unit; gold = `latest_status`, `marker_trends`, `out_of_range_rates`, `extraction_accuracy` (share of extracted rows the user did not change). Tests: not_null, unique, accepted_values, and results never dated in the future.
- `dashboard/app.py` Streamlit: read-only, gold tables only, no patient names.
- `.github/workflows/ci.yml`: ruff, pytest, web build, migration applied to a PostgreSQL service. `pipeline.yml`: nightly dbt run and test.
- **Free deployment:** website on Cloudflare as a static export, API on Render free (Singapore, one worker, under 450 MB), Supabase in Singapore through its session pooler. CORS allows only the website address. No secret goes in code or in a `NEXT_PUBLIC_` variable. Write `docs/DEPLOY.md` with click-by-click steps for a beginner and where to find each variable.
- The nightly pipeline must query Supabase, which also stops the free database pausing. Include a weekly `pg_dump` command in DEPLOY.md, as the free plan has no backups.
- `render.yaml` (start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`), README with setup and free-tier deployment steps.
- Check: all CI commands pass locally.

## Done means

From a fresh clone: `pip install -r requirements-dev.txt`, `uvicorn app.main:app --reload`, `npm install`, `npm run dev` work; the demo opens; a text PDF uploads, is reviewed, confirmed, appears in trends and in the doctor link; revoking the link stops it. Before any real patient uses this: a clinician reviews catalog.py thresholds, and privacy obligations under India's DPDP Act are met.

## Database schema

See `supabase/migrations/001_init.sql` (identical to the schema in the PDF).

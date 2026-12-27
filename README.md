# MyCareOS

A personal healthcare app that explains lab results in plain language. Upload a lab report (text PDF or photo), check every value, then see each result against its usual range, follow trends, track medicines, reminders and home readings, ask questions about your own results, and share a read-only summary with a doctor.

MyCareOS explains results. It does not diagnose.

```
Next.js static site (Cloudflare Pages) → API (Supabase Edge Function; FastAPI locally) → PostgreSQL, Auth, Storage (Supabase)
                                            ↕ Groq first, NVIDIA as backup (photos and chat)
GitHub Actions runs dbt nightly (bronze → silver → gold) → Streamlit reads the gold tables
Locally: SQLite and a local file folder, no accounts.
```

## Run it locally

You need Python 3.11 or newer and Node.js 20.9 or newer.

```bash
# API: http://localhost:8000 (interactive docs at /docs)
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload

# Website: http://localhost:3000   (second terminal)
cd web
npm install
npm run dev
```

Open http://localhost:3000 and click **Open the demo**. You get a private sample account: Asha Raman (sample) with 7 reports over 3 years, 14 days of home readings, 2 medicines and 2 reminders, plus her father with 3 reports. All of it is made up.

Nothing else is needed: the API uses SQLite (`backend/mycareos.db`) and stores files in `backend/storage/`. To read photos, add `GROQ_API_KEY` (and optionally `NVIDIA_API_KEY`) to `backend/.env`; see `backend/.env.example`. Without keys, photos still upload and you type the values yourself. Text PDFs never need a key and never leave the server.

## What is where

| Path | What it is |
|---|---|
| `backend/app/catalog.py` | the 32 tests: LOINC, units, conversions, ranges, critical limits, plain-language descriptions |
| `backend/app/standardise.py` | raw row → standard unit, graded status and the rule that decided it |
| `backend/app/ml.py`, `backend/ml/train.py` | test-name classifier, personal vitals baseline, trend and change-point detection; `python -m ml.train` retrains and writes `backend/models/metrics.json` |
| `backend/app/extraction.py` | reads reports: file type from bytes; text PDFs locally; photos through Groq, then NVIDIA, then manual entry |
| `backend/app/rules.py` | the only source of alerts |
| `backend/app/companion.py` | Ask: fixed emergency and medicine replies, answers only from the profile's confirmed results, rejects invented numbers |
| `backend/app/routes/` | the API |
| `web/` | the website (Next.js App Router, static export) |
| `supabase/migrations/001_init.sql` | PostgreSQL schema with row-level security |
| `supabase/migrations/002_health_system.sql` | Version 3 tables (daily logs, workouts, recovery, symptoms, goals, check-ups, visits, emergency card), all with row-level security |
| `supabase/migrations/003_speed_and_cleanup.sql` | Indexes, no table access without sign-in, nightly removal of old demo data |
| `pipeline/` | dbt: bronze, silver, gold and data tests |
| `dashboard/app.py` | Streamlit dashboard of the gold tables |
| `docs/DEPLOY.md` | click-by-click free deployment |

## Tests and checks

```bash
cd backend && .venv/bin/pytest          # 135 tests: every route and error, alert boundaries, auth, sharing
scripts/ci-local.sh                     # every CI command: ruff, pytest on SQLite and PostgreSQL,
                                        # migration, dbt build, dashboard, web lint and build
```

`web/scripts/check-screens.mjs` opens every screen at 360 px and 1280 px in headless Chrome. It checks for sideways scroll, console errors and visible keyboard focus, then runs the full flow: upload a text PDF, confirm it, see it in Trends and through the doctor link, revoke the link. Run it with the API on port 8000 and the built site served on port 3000.

Model metrics (synthetic data, from `backend/models/metrics.json`): test-name classifier 99.7 % on held-out typo variants and 100 % on 45 hand-written lab names; vitals anomaly F1 0.97; change-point F1 1.0 on simulated series.

## Deploy for free

Website on Cloudflare Pages, API, database, files and sign-in on Supabase, nightly dbt on GitHub Actions. Follow **[docs/DEPLOY.md](docs/DEPLOY.md)**. In short:

1. Push to GitHub.
2. Supabase: new project, fill in `backend/.env`, then run `backend/.venv/bin/python scripts/setup_supabase.py` (tables, private `reports` bucket, nightly clean-up).
3. API: `npx supabase login` once, then `scripts/deploy_api.sh`.
4. Cloudflare Pages: root `web`, build `npm run build`, output `out`, `NEXT_PUBLIC_API_URL` = the address the last step printed.
5. If the website is not `mycareos.pages.dev`, set `CORS_ORIGINS` in Supabase to its address.
6. Add the `PG*` secrets on GitHub so the nightly pipeline runs (this also stops the free database from pausing).
7. Back up weekly with `pg_dump` (the command is in DEPLOY.md), as the free plan has no backups.

## Safety and privacy

- Nothing enters a person's history until they confirm it. Values are re-standardised on the server at confirmation; status or converted values sent by the browser are ignored.
- Alerts come only from fixed thresholds on confirmed results. Urgent alerts end with "If you feel unwell, call 112 (India) or 000 (Australia)."
- Ask never calls an AI for emergency words or medicine changes, and falls back to a template answer if the AI uses any number not in the person's records.
- Share links are random 256-bit tokens. Only their SHA-256 is stored, and they expire within 30 days or when revoked. Uploads, shared views, shares, revocations, exports and deletions are written to the audit log.
- **Before any real patient uses this:** a clinician must review the thresholds in `catalog.py`, and you must meet your privacy obligations under India's DPDP Act.

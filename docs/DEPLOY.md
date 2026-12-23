# Deploying MyCareOS for free

This guide puts MyCareOS online using free plans only:

| Part | Service | Free plan limits that matter |
|---|---|---|
| Website | Cloudflare Pages | none for this app |
| API | Render, Singapore | sleeps after 15 minutes without visits; the first visit after that takes about a minute (the website shows "Waking the server") |
| Database, sign-in, report files | Supabase, Singapore | pauses after a week without use (the nightly pipeline prevents this); **no backups** (see step 9) |
| Nightly pipeline | GitHub Actions | none for this app |
| Pipeline dashboard (optional) | Streamlit Community Cloud | public apps only; it shows aggregates, never names |

Set aside about an hour. You need a GitHub account and an email address. Menus on these websites change from time to time: if a button has moved, look for the same words nearby.

> **Before any real patient uses this:** a clinician must review the thresholds in `backend/app/catalog.py`, and you must meet your obligations under India's Digital Personal Data Protection Act, 2023 (and Australia's Privacy Act if you serve Australians). Until then, use only the demo and sample data.

## Where each setting comes from

| Setting | Goes into | Where to find it |
|---|---|---|
| `DATABASE_URL` | Render | Supabase: **Connect** (top bar) → **Session pooler** → URI. Replace `[YOUR-PASSWORD]` with your database password |
| `SUPABASE_URL` | Render; also `NEXT_PUBLIC_SUPABASE_URL` in Cloudflare | Supabase: **Project Settings → Data API** → Project URL |
| `SUPABASE_SERVICE_KEY` | Render only (secret) | Supabase: **Project Settings → API Keys** → `service_role` (or "secret") key |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cloudflare | Supabase: **Project Settings → API Keys** → `anon` (or "publishable") key. This one is public by design |
| `GROQ_API_KEY` | Render only (secret) | console.groq.com → **API Keys** → **Create API Key** |
| `NVIDIA_API_KEY` | Render only (secret) | build.nvidia.com → sign in → any model page → **Get API Key** |
| `JWT_SECRET` | Render | Render creates it for you (`generateValue` in `render.yaml`) |
| `CORS_ORIGINS` | Render | your Cloudflare Pages address from step 6, for example `https://mycareos.pages.dev` |
| `NEXT_PUBLIC_API_URL` | Cloudflare | your Render address from step 5, for example `https://mycareos-api.onrender.com` |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` | GitHub secrets | Supabase: **Connect → Session pooler** → "View parameters": host, port (5432), user (`postgres.<project-ref>`), your database password |

**Rule:** no secret ever goes in the code or in a `NEXT_PUBLIC_` variable. Everything starting with `NEXT_PUBLIC_` is visible to anyone who opens the website.

## 1. Put the code on GitHub

1. Go to github.com and sign in. Click **+** (top right) → **New repository**.
2. Name it `mycareos`. Choose **Private**. Do not add a README. Click **Create repository**.
3. In a terminal, in the `mycareos` folder:
   ```bash
   git init
   git add .
   git commit -m "MyCareOS"
   git branch -M main
   git remote add origin https://github.com/<your-username>/mycareos.git
   git push -u origin main
   ```
4. On GitHub, open the **Actions** tab. The **CI** workflow runs and should go green.

## 2. Create the Supabase project

1. Go to supabase.com → **Start your project** → sign in with GitHub.
2. Click **New project**. Name: `mycareos`. Set a strong **Database password** and save it in a password manager. **Region: Southeast Asia (Singapore)**. Plan: **Free**. Click **Create new project** and wait about two minutes.
3. Left menu → **SQL Editor** → **New query**. Open `supabase/migrations/001_init.sql` from this repo, copy all of it, paste it in, and click **Run**. You should see "Success. No rows returned". Then do the same with `supabase/migrations/002_health_system.sql` (the version 3 tables for tracking, workouts, recovery, visits and the emergency card).
4. Left menu → **Storage** → **New bucket**. Name: `reports`. Leave **Public bucket** OFF. Click **Create**.
5. Left menu → **Authentication** → **Sign In / Providers** → make sure **Email** is enabled.
6. **Authentication → JWT Keys** (sometimes under **Project Settings → JWT Keys**): MyCareOS checks sign-in tokens with your project's public signing keys (ES256 or RS256). New projects use these already. If the page says you are on the legacy JWT secret, click **Migrate to JWT signing keys** and follow the steps.
7. Collect the values in the table above: Project URL, anon key, service_role key, and the **Session pooler** connection string.

## 3. Get the AI keys

1. **Groq:** go to console.groq.com → sign in → **API Keys** → **Create API Key** → copy it.
2. **NVIDIA (backup):** go to build.nvidia.com → sign in → open any model → **Get API Key** → copy it. NVIDIA's free API is for testing only. Before relying on it, try its photo model on a few sample report photos: run the API locally with `NVIDIA_API_KEY` set and `GROQ_API_KEY` empty, upload a photo, and check every value. The model is set by `NVIDIA_VISION_MODEL` in `backend/app/config.py`.

Photos of reports are sent to these providers. Text PDFs are never sent anywhere: they are read on your server.

## 4. Choose how people sign in

- **Supabase sign-in (real accounts):** keep `AUTH_MODE=supabase` in `render.yaml`. People get an email link to sign in.
- **Public demo only:** change it to `AUTH_MODE=demo`. Anyone can open a private sample account; demo data is deleted after two days. Use this for a portfolio. Tell visitors not to upload real reports.

## 5. Deploy the API on Render

1. Go to render.com → sign in with GitHub.
2. Click **New** → **Blueprint**. Pick your `mycareos` repository. Render reads `render.yaml` and shows one service, `mycareos-api`, on the **Free** plan in **Singapore**.
3. Fill in the values marked "sync: false": `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GROQ_API_KEY`, `NVIDIA_API_KEY`. For `CORS_ORIGINS`, type `https://example.com` for now: you will fix it in step 7.
4. Click **Apply**. The first build takes about five minutes (it installs packages and trains the models).
5. When it says **Live**, copy the address at the top, for example `https://mycareos-api.onrender.com`. Open `<that address>/health`: you should see `{"status":"ok"}`.

The API runs one worker and uses about 100 MB of memory, well under the free plan's 512 MB.

## 6. Deploy the website on Cloudflare Pages

1. Go to dash.cloudflare.com → sign up or sign in.
2. Left menu → **Workers & Pages** → **Create** → **Pages** tab → **Connect to Git** → pick `mycareos`.
3. Build settings:
   - Framework preset: **Next.js (Static HTML Export)**
   - Build command: `npm run build`
   - Build output directory: `out`
   - Root directory (advanced): `web`
4. **Environment variables** (Production):
   - `NODE_VERSION` = `22`
   - `NEXT_PUBLIC_API_URL` = your Render address from step 5
   - Only with Supabase sign-in: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Click **Save and Deploy**. When done, copy your address, for example `https://mycareos.pages.dev`.

## 7. Connect the pieces

1. **Render** → `mycareos-api` → **Environment** → set `CORS_ORIGINS` to your exact Cloudflare address (no slash at the end). **Save changes**. Render redeploys. Only this address can now call the API.
2. With Supabase sign-in: **Supabase → Authentication → URL Configuration** → **Site URL** = your Cloudflare address. Under **Redirect URLs** add `https://<your-site>/home/`.
3. Open your website. Click **Open the demo** (demo mode) or sign in with your email (Supabase mode).

## 8. Turn on the nightly pipeline

The pipeline builds the bronze, silver and gold tables every night. Its query also stops the free Supabase project from pausing.

1. GitHub → your repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add:
   - `PGHOST` – the session pooler host, for example `aws-0-ap-southeast-1.pooler.supabase.com`
   - `PGPORT` – `5432`
   - `PGUSER` – `postgres.<your-project-ref>`
   - `PGPASSWORD` – your database password
2. **Actions** tab → **Nightly pipeline** → **Run workflow**. It should go green. After that it runs every night at 02:00 India time.

## 9. Weekly backup (the free plan has none)

Once a week, on your own computer (needs the PostgreSQL client tools, version 15 or newer):

```bash
pg_dump "postgresql://postgres.<project-ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres" \
  --format=custom --no-owner --no-privileges --schema=public \
  --file="mycareos-$(date +%F).dump"
gpg --symmetric --cipher-algo AES256 "mycareos-$(date +%F).dump" && rm "mycareos-$(date +%F).dump"
```

This is health data: keep only the encrypted `.gpg` file, somewhere private. To restore into an empty database that already has the migration applied:

```bash
gpg --decrypt mycareos-YYYY-MM-DD.dump.gpg > restore.dump
pg_restore --data-only --no-owner --dbname "<connection string>" restore.dump
```

Report files in Supabase Storage are not in the dump. Download the `reports` bucket from **Storage** too if you need the original files.

## 10. Optional: the pipeline dashboard on Streamlit

1. In **Supabase → SQL Editor**, create a role that can only read the gold tables:
   ```sql
   create role dashboard_reader login password '<a new strong password>';
   create schema if not exists gold;
   grant usage on schema gold to dashboard_reader;
   grant select on all tables in schema gold to dashboard_reader;
   alter default privileges for role postgres in schema gold grant select on tables to dashboard_reader;
   ```
2. Go to share.streamlit.io → sign in with GitHub → **Create app** → pick the repo, branch `main`, main file `dashboard/app.py`.
3. **Advanced settings → Secrets**:
   ```toml
   DASHBOARD_DATABASE_URL = "postgresql://dashboard_reader.<project-ref>:<password>@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
   ```
4. **Deploy**. The dashboard shows counts, rates and extraction accuracy. People appear only as anonymous keys.

## When something goes wrong

- **Website says "We could not reach the server":** check `NEXT_PUBLIC_API_URL` in Cloudflare (then redeploy), and that `CORS_ORIGINS` on Render exactly matches the website address.
- **"Your session has expired or is not valid" right after signing in (Supabase mode):** step 2.6 (JWT signing keys), and that `SUPABASE_URL` on Render has no slash at the end.
- **Render build runs out of memory:** make sure the plan is Free with one instance and `WEB_CONCURRENCY=1`.
- **Supabase says the project is paused:** open the Supabase dashboard and click **Restore**, then check that the Nightly pipeline is running.

"""Sets up a Supabase project for MyCareOS, or brings an existing one up to date. Safe to run again.

Fill in DATABASE_URL, SUPABASE_URL and SUPABASE_SERVICE_KEY in backend/.env, then from the repo root:

    backend/.venv/bin/python scripts/setup_supabase.py

It applies the migrations that are missing, creates or updates the private bucket for report files, and checks
the result. Each migration is all or nothing. Nothing is dropped.
"""

from __future__ import annotations

import statistics
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import httpx  # noqa: E402
import psycopg  # noqa: E402

from app.config import get_settings  # noqa: E402
from app.extraction import EXTENSIONS  # noqa: E402

# Projects set up before this script existed have the tables but no record of them.
MADE_BY = {"001": "public.profiles", "002": "public.daily_logs"}


def migrate(conn: psycopg.Connection) -> None:
    # The table the Supabase command line tool uses, so the two agree on what has been applied.
    conn.execute("create schema if not exists supabase_migrations")
    conn.execute("create table if not exists supabase_migrations.schema_migrations "
                 "(version text primary key, statements text[], name text)")
    done = {v for (v,) in conn.execute("select version from supabase_migrations.schema_migrations")}
    record = "insert into supabase_migrations.schema_migrations (version, name, statements) values (%s, %s, %s)"
    for path in sorted((ROOT / "supabase" / "migrations").glob("*.sql")):
        version, _, name = path.stem.partition("_")
        if version in done:
            print(f"  {path.name}: already applied")
            continue
        sql = path.read_text()
        made = version in MADE_BY and conn.execute("select to_regclass(%s)", (MADE_BY[version],)).fetchone()[0]
        with conn.transaction():
            if not made:
                conn.execute(sql)
            conn.execute(record, (version, name, [sql]))
        print(f"  {path.name}: {'already applied, now recorded' if made else 'applied'}")


def bucket(url: str, key: str, name: str, max_mb: int) -> None:
    rules = {"public": False, "file_size_limit": max_mb * 1024 * 1024, "allowed_mime_types": list(EXTENSIONS)}
    with httpx.Client(base_url=f"{url.rstrip('/')}/storage/v1", timeout=30,
                      headers={"apikey": key, "Authorization": f"Bearer {key}"}) as c:
        existing = c.get("/bucket")
        existing.raise_for_status()
        if any(b["id"] == name for b in existing.json()):
            c.put(f"/bucket/{name}", json=rules).raise_for_status()
        else:
            c.post("/bucket", json={"id": name, "name": name, **rules}).raise_for_status()
        b = c.get(f"/bucket/{name}").json()
    if b["public"]:
        sys.exit("The bucket is public. Make it private in Supabase before using it.")
    print(f"  {name}: private, up to {b['file_size_limit'] // 1024 // 1024} MB, {', '.join(b['allowed_mime_types'])}")


def check(conn: psycopg.Connection) -> None:
    tables = conn.execute("select relname, relrowsecurity from pg_class where relkind = 'r' "
                          "and relnamespace = 'public'::regnamespace").fetchall()
    open_tables = [t for t, rls in tables if not rls]
    if open_tables:
        sys.exit(f"Row-level security is off for: {', '.join(open_tables)}")
    print(f"  {len(tables)} tables, row-level security on for all of them")
    times = []
    for _ in range(15):
        t = time.perf_counter()
        conn.execute("select 1")
        times.append((time.perf_counter() - t) * 1000)
    print(f"  one database round trip from this computer: {statistics.median(times):.0f} ms")


def main() -> None:
    s = get_settings()
    if s.is_sqlite or not s.supabase_url or not s.supabase_service_key:
        sys.exit("Set DATABASE_URL, SUPABASE_URL and SUPABASE_SERVICE_KEY in backend/.env first.")
    with psycopg.connect(s.database_url, autocommit=True, connect_timeout=15) as conn:
        print("Migrations")
        migrate(conn)
        print("Report files")
        bucket(s.supabase_url, s.supabase_service_key, s.supabase_bucket, s.max_upload_mb)
        print("Checks")
        check(conn)
    print("Ready.")


if __name__ == "__main__":
    main()

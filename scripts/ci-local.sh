#!/usr/bin/env bash
# Runs every CI command on this machine. Needs PostgreSQL client tools (initdb, pg_ctl, psql).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
TMP="$(mktemp -d)"
PORT=55433
trap 'pg_ctl -D "$TMP/pg" stop -m fast >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT

echo "== ruff"
backend/.venv/bin/ruff check backend
backend/.venv/bin/ruff check dashboard pipeline/scripts

echo "== pytest (SQLite)"
(cd backend && .venv/bin/pytest)

echo "== migration on a fresh PostgreSQL"
initdb -D "$TMP/pg" -U postgres --auth=trust >/dev/null
pg_ctl -D "$TMP/pg" -o "-p $PORT -k $TMP" -l "$TMP/pg.log" start >/dev/null
sleep 2
export PGHOST=localhost PGPORT=$PORT PGUSER=postgres PGDATABASE=mycareos
psql -q -d postgres -c "create database mycareos"
psql -q -v ON_ERROR_STOP=1 -f supabase/ci_shim.sql $(printf -- "-f %s " supabase/migrations/*.sql)
DB_URL="postgresql://postgres@localhost:$PORT/mycareos"

echo "== pytest (PostgreSQL)"
(cd backend && TEST_DATABASE_URL=$DB_URL .venv/bin/pytest)

echo "== Edge Function"
(unset PGHOST PGPORT PGUSER PGDATABASE; scripts/test_edge.sh)

echo "== sample data, dbt build"
DATABASE_URL=$DB_URL STORAGE_DIR="$TMP/storage" backend/.venv/bin/python pipeline/scripts/sample_data.py
backend/.venv/bin/python pipeline/scripts/export_markers.py
(cd pipeline && .venv/bin/dbt build --profiles-dir .)

echo "== dashboard"
DASHBOARD_DATABASE_URL=$DB_URL dashboard/.venv/bin/pytest -q dashboard/tests

echo "== web"
(cd web && npm run lint && npm run build)

echo "All CI commands passed."

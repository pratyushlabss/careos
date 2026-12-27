#!/usr/bin/env bash
# Runs the API's own HTTP tests against the Supabase Edge Function, on a throwaway PostgreSQL.
# Needs initdb, pg_ctl, psql, and Deno 2 (or npx, which fetches it). Extra arguments go to pytest.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
PORT="${EDGE_TEST_PG_PORT:-55441}"
API_PORT="${EDGE_TEST_PORT:-8041}"
KEYS_PORT="${EDGE_TEST_KEYS_PORT:-8042}"
FN="$ROOT/supabase/functions/api"
API_PID=""
trap '[ -n "$API_PID" ] && kill "$API_PID" 2>/dev/null; pg_ctl -D "$TMP/pg" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
if command -v deno >/dev/null; then DENO=(deno); else DENO=(npx --yes deno@2); fi

echo "== rules and texts match the Python ones"
(cd "$ROOT/backend" && .venv/bin/python ../scripts/export_edge_data.py --check)
echo "== types"
(cd "$FN" && "${DENO[@]}" check --quiet --no-lock ./*.ts)

initdb -D "$TMP/pg" -U postgres --auth=trust >/dev/null
pg_ctl -D "$TMP/pg" -o "-p $PORT -k $TMP -c fsync=off" -l "$TMP/pg.log" -w start >/dev/null
export PGHOST=localhost PGPORT=$PORT PGUSER=postgres
psql -q -d postgres -c "create database mycareos"
# shellcheck disable=SC2046
psql -q -d mycareos -v ON_ERROR_STOP=1 -f "$ROOT/supabase/ci_shim.sql" $(printf -- "-f %s " "$ROOT"/supabase/migrations/*.sql)
DB_URL="postgresql://postgres@localhost:$PORT/mycareos"
SECRET=test-secret-test-secret-test-secret-1234

mkdir "$TMP/files"
(cd "$FN" && SUPABASE_DB_URL=$DB_URL JWT_SECRET=$SECRET STORAGE_DIR="$TMP/files" PORT=$API_PORT DEMO_PER_HOUR=100000 \
  AUTH_MODE=both SUPABASE_URL="http://127.0.0.1:$KEYS_PORT" exec "${DENO[@]}" run -A --quiet --no-lock index.ts) >"$TMP/api.log" 2>&1 &
API_PID=$!
for _ in $(seq 60); do curl -sf "localhost:$API_PORT/health" >/dev/null && break; sleep 0.5; done

echo "== the API's tests against the Edge Function"
if ! (cd "$ROOT/backend" && EDGE_URL="http://localhost:$API_PORT" EDGE_STORAGE_DIR="$TMP/files" EDGE_SUPABASE_URL="http://127.0.0.1:$KEYS_PORT" TEST_DATABASE_URL=$DB_URL \
  JWT_SECRET=$SECRET .venv/bin/pytest -q "$@"); then
  echo "== what the function logged"; tail -40 "$TMP/api.log"; exit 1
fi

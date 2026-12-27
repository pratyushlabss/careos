#!/bin/sh
# Publishes the API to Supabase as the Edge Function "api". Run from anywhere: scripts/deploy_api.sh
# Needs, once: npx supabase login
set -eu
cd "$(dirname "$0")/.."
REF="$(sed -n 's/^project_id = "\(.*\)"/\1/p' supabase/config.toml)"
(cd backend && .venv/bin/python ../scripts/export_edge_data.py --check)
npx --yes supabase@latest functions deploy api --project-ref "$REF" --use-api
URL="https://$REF.supabase.co/functions/v1/api"
curl -fsS -m 60 -H "x-region: eu-west-1" "$URL/health" && echo && echo "The API is live at $URL"

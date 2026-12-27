#!/bin/sh
# Builds the website and uploads it to Cloudflare Pages. Run from web/ with: npm run deploy
# Needs: npx wrangler login (once), and NEXT_PUBLIC_API_URL set to the public address of the API.
set -eu
cd "$(dirname "$0")/../web"

if [ "${NEXT_PUBLIC_USE_SAMPLE_DATA:-}" != "true" ]; then
  case "${NEXT_PUBLIC_API_URL:-}" in
    https://*) ;;
    *) echo "Set NEXT_PUBLIC_API_URL to the public address of the API, for example:"
       echo "  NEXT_PUBLIC_API_URL=https://mycareos-api.onrender.com npm run deploy"
       exit 1 ;;
  esac
  curl -fsS -m 90 "${NEXT_PUBLIC_API_URL%/}/health" >/dev/null || { echo "The API did not answer at ${NEXT_PUBLIC_API_URL}/health. Deploy it first."; exit 1; }
fi
# Settings given on the command line win over .env.local.
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-}" NEXT_PUBLIC_USE_SAMPLE_DATA="${NEXT_PUBLIC_USE_SAMPLE_DATA:-false}"

npm run build
if grep -rqE "sb_secret_[A-Za-z0-9]{8}" out; then echo "Stopped: a secret key is in the built site."; exit 1; fi
if [ "$NEXT_PUBLIC_USE_SAMPLE_DATA" != "true" ] && ! grep -rqF "$NEXT_PUBLIC_API_URL" out; then echo "Stopped: the built site does not use ${NEXT_PUBLIC_API_URL}."; exit 1; fi

# --branch main: publish to the main address, whatever git branch this is.
npx wrangler@latest pages deploy out --project-name "${PAGES_PROJECT:-mycareos}" --branch main --commit-dirty=true

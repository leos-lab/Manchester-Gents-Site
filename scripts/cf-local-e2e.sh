#!/usr/bin/env bash
# Run the e2e tests against the built Worker in local workerd (wrangler dev),
# on the dev database from .env (Hyperdrive's local mode), with the repo's
# chat server on :8090. Build first: npm run cf:build:dev
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .open-next/worker.js ] || { echo "Build first: npm run cf:build:dev" >&2; exit 1; }
if lsof -nP -iTCP:8787 -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 8787 or 8090 is already in use." >&2; exit 1
fi
DIRECT_URL=$(grep -E '^DIRECT_URL=' .env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
case "$DIRECT_URL" in *_dev*|*_uat*) ;; *) echo "Refusing: .env is not a dev/UAT database." >&2; exit 1 ;; esac
SECRET=$(openssl rand -base64 48)
LOGS=$(mktemp -d)
cleanup() {
  lsof -ti tcp:8787 -ti tcp:8090 -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true
  rm -f .dev.vars
}
trap cleanup EXIT

# Throwaway runtime settings for this run only (wrangler dev reads .dev.vars).
umask 077
cat > .dev.vars <<VARS
NEXTAUTH_URL=http://localhost:8787
NEXTAUTH_SECRET=$(openssl rand -base64 32)
CHAT_TOKEN_SECRET=$SECRET
CHAT_SERVER_URL=ws://localhost:8090/ws
SMTP_HOST=smtp.disabled.invalid
VARS

(cd chat-server && DATABASE_URL="${DIRECT_URL/sslmode=require/sslmode=no-verify}" \
  DIRECT_DATABASE_URL="${DIRECT_URL/sslmode=require/sslmode=no-verify}" \
  CHAT_TOKEN_SECRET="$SECRET" PORT=8090 exec node src/server.js) > "$LOGS/chat.log" 2>&1 &

CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE="$DIRECT_URL" \
  npx wrangler dev --port 8787 --local > "$LOGS/worker.log" 2>&1 &

for _ in $(seq 1 90); do curl -s -o /dev/null http://localhost:8787/api/health && break; sleep 1; done
echo "Logs: $LOGS"
E2E_BASE_URL=http://localhost:8787 node --test --test-concurrency=1 e2e/*.e2e.test.mjs

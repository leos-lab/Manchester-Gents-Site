#!/usr/bin/env bash
# Run the e2e tests against this checkout: `next dev` on :3000 and the repo's
# chat server on :8090, both on the database in .env (dev). A throwaway chat
# secret is made for the run, email is switched off, and both servers stop at
# the end. Usage: npm run test:e2e:local
# With --serve, keep both servers running (for the app in the simulator,
# built with EXPO_PUBLIC_API_URL=http://localhost:3000) until Ctrl-C.
set -euo pipefail
cd "$(dirname "$0")/.."

DIRECT_URL=$(grep -E '^DIRECT_URL=' .env | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
DB_NAME=$(node -e 'console.log(new URL(process.argv[1]).pathname.slice(1))' "$DIRECT_URL")
case "$DB_NAME" in
  *_dev|*_dev_direct|*_uat|*_uat_direct) ;;
  *) echo "Refusing: .env points at $DB_NAME, not a dev or UAT database." >&2; exit 1 ;;
esac

SECRET=$(openssl rand -base64 48)
# node-pg verifies the DB certificate under sslmode=require; the DB uses a self-signed one.
CHAT_DB_URL=${DIRECT_URL/sslmode=require/sslmode=no-verify}
LOGS=$(mktemp -d)
if lsof -nP -iTCP:3000 -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port 3000 or 8090 is already in use; stop that server first." >&2; exit 1
fi
# Stop whatever this run started on the two ports (npx and the subshell spawn children).
cleanup() { lsof -ti tcp:3000 -ti tcp:8090 -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true; }
trap cleanup EXIT

[ -d chat-server/node_modules ] || (cd chat-server && npm install --silent)
(cd chat-server && DATABASE_URL="$CHAT_DB_URL" DIRECT_DATABASE_URL="$CHAT_DB_URL" \
  CHAT_TOKEN_SECRET="$SECRET" ALLOWED_ORIGINS="http://localhost:3000" PORT=8090 \
  exec node src/server.js) > "$LOGS/chat.log" 2>&1 &
CHAT_PID=$!

CHAT_TOKEN_SECRET="$SECRET" CHAT_SERVER_URL="ws://localhost:8090/ws" \
  NEXTAUTH_URL="http://localhost:3000" NEXT_PUBLIC_APP_URL="http://localhost:3000" \
  SMTP_HOST="smtp.disabled.invalid" SMTP_USER="" SMTP_PASS="" EMAIL_REDIRECT_TO="dev@manchestergents.com" \
  npx next dev -p 3000 > "$LOGS/web.log" 2>&1 &
WEB_PID=$!

for _ in $(seq 1 90); do
  curl -s -o /dev/null http://localhost:3000/api/v1/content && break
  sleep 1
done

echo "Server logs: $LOGS"
if [ "${1:-}" = "--serve" ]; then
  echo "Site on http://localhost:3000, chat on ws://localhost:8090/ws. Ctrl-C to stop."
  wait
fi
E2E_BASE_URL=http://localhost:3000 node --test --test-concurrency=1 e2e/*.e2e.test.mjs


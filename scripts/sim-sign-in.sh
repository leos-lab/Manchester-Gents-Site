#!/usr/bin/env bash
# Signs the development build of the app (MCR Gents, com.manchestergents.app.dev)
# in on the booted iOS simulator as an e2e test member, without typing a password.
#
#   bash scripts/sim-sign-in.sh            # test member A (E2E_A_EMAIL / E2E_A_PASSWORD)
#   bash scripts/sim-sign-in.sh --admin    # admin test member (E2E_ADMIN_*)
#   bash scripts/sim-sign-in.sh --b        # test member B (E2E_B_*)
#   SIM_PLATFORM=android bash scripts/sim-sign-in.sh --b
#                                           # the Android emulator, through adb
#                                           # (source /Volumes/externalMac/Android/env.sh first)
#
# Reads the test members from /Volumes/claude/tests/mg-dev-e2e.env (override
# with E2E_ENV_FILE), signs in at ${E2E_BASE_URL:-https://dev.manchestergents.com}
# (POST /api/v1/auth/login), then opens mcrgents.dev://dev-sign-in?token=… in
# the simulator (SIM_DEVICE, default "booted"). The app's dev-sign-in route
# only exists in development builds; UAT and store builds ignore the link.
# Never prints the password or the token.
set -euo pipefail

ENV_FILE="${E2E_ENV_FILE:-/Volumes/claude/tests/mg-dev-e2e.env}"
WHO="A"
case "${1:-}" in
  --admin) WHO="ADMIN" ;;
  --b) WHO="B" ;;
  "") ;;
  *) echo "Usage: $0 [--admin|--b]" >&2; exit 2 ;;
esac

if [[ ! -r "$ENV_FILE" ]]; then
  echo "Can't read $ENV_FILE" >&2
  exit 1
fi

# One value from the env file, without sourcing it (no other variables leak in).
env_value() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/"
}

EMAIL="$(env_value "E2E_${WHO}_EMAIL")"
PASSWORD="$(env_value "E2E_${WHO}_PASSWORD")"
BASE_URL="${E2E_BASE_URL:-$(env_value E2E_BASE_URL)}"
BASE_URL="${BASE_URL:-https://dev.manchestergents.com}"
DEVICE="${SIM_DEVICE:-booted}"

if [[ -z "$EMAIL" || -z "$PASSWORD" ]]; then
  echo "E2E_${WHO}_EMAIL or E2E_${WHO}_PASSWORD is missing from $ENV_FILE" >&2
  exit 1
fi

# Node builds the JSON and reads the token, so neither value is ever echoed
# or put on a command line here.
TOKEN="$(
  MG_EMAIL="$EMAIL" MG_PASSWORD="$PASSWORD" MG_BASE_URL="$BASE_URL" node -e '
    const url = process.env.MG_BASE_URL.replace(/\/+$/, "") + "/api/v1/auth/login";
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-MG-Client": "app" },
      body: JSON.stringify({ identifier: process.env.MG_EMAIL, password: process.env.MG_PASSWORD })
    })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.token) {
          console.error(`Sign-in failed (${res.status}): ${json.error || "no token in the reply"}`);
          process.exit(1);
        }
        process.stdout.write(json.token);
      })
      .catch((error) => {
        console.error(`Can’t reach ${url}: ${error.message}`);
        process.exit(1);
      });
  '
)"
unset PASSWORD

ENCODED="$(MG_TOKEN="$TOKEN" node -e 'process.stdout.write(encodeURIComponent(process.env.MG_TOKEN))')"
if [[ "${SIM_PLATFORM:-ios}" == "android" ]]; then
  # Quoted twice: adb hands the command to the emulator's shell.
  adb shell "am start -a android.intent.action.VIEW -d 'mcrgents.dev://dev-sign-in?token=${ENCODED}'" >/dev/null
  DEVICE="Android"
else
  xcrun simctl openurl "$DEVICE" "mcrgents.dev://dev-sign-in?token=${ENCODED}"
fi
unset TOKEN ENCODED
echo "Sent a sign-in link for test member ${WHO} (${BASE_URL}) to the ${DEVICE} simulator."

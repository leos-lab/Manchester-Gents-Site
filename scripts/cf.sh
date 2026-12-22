#!/usr/bin/env bash
# Build or deploy the website to Cloudflare Workers for one environment.
#   bash scripts/cf.sh build  dev|uat|prod
#   bash scripts/cf.sh deploy dev|uat|prod
# Public build settings come from cloudflare/<env>.build.env; runtime vars and
# bindings from wrangler.jsonc; secrets are Worker secrets.
#
# Only committed code is built: the script stops if the working tree has
# changes. Local .env files are moved aside during the build, because OpenNext
# bundles .env values into the Worker; they are put back when it finishes.
set -euo pipefail
cd "$(dirname "$0")/.."
ACTION=${1:?build|deploy}; STAGE=${2:?dev|uat|prod}
ENV_FILE="cloudflare/$STAGE.build.env"
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE" >&2; exit 1; }
# Deploying prod takes over www.manchestergents.com: only on purpose, at the cutover.
if [ "$STAGE" = prod ] && [ "$ACTION" = deploy ] && [ "${CF_PROD_GO_LIVE:-}" != www.manchestergents.com ]; then
  echo "This would put the new site live on www.manchestergents.com. With Leo's go-ahead: CF_PROD_GO_LIVE=www.manchestergents.com npm run cf:deploy:prod" >&2; exit 1
fi
if [ "$STAGE" = prod ] && [ "$ACTION" = deploy ] && ! npx wrangler secret list --env prod 2>/dev/null | grep -q '"APP_TOKEN_SECRET"'; then
  echo "The prod Worker has no APP_TOKEN_SECRET: set it first (app sign-in is off without it)." >&2; exit 1
fi
if [ -n "$(git status --porcelain)" ] && [ "${CF_ALLOW_DIRTY:-}" != 1 ]; then
  echo "Uncommitted changes: commit them first (or CF_ALLOW_DIRTY=1 for a local test build)." >&2
  git status --short >&2; exit 1
fi

HIDDEN=()
restore() { for f in "${HIDDEN[@]:-}"; do [ -n "$f" ] && [ -f "$f.cf-hidden" ] && mv "$f.cf-hidden" "$f"; done; return 0; }
trap restore EXIT
for f in .env .env.local .env.production .env.production.local .dev.vars; do
  if [ -f "$f" ]; then mv "$f" "$f.cf-hidden"; HIDDEN+=("$f"); fi
done

set -a; . "$ENV_FILE"; set +a
export DATABASE_URL="postgresql://unused@localhost/unused" # Workers use the HYPERDRIVE binding
ENV_ARG=(); [ "$STAGE" != dev ] && ENV_ARG=(--env "$STAGE")

echo "Building $(git rev-parse --short HEAD) for $STAGE"
npx opennextjs-cloudflare build
case "$ACTION" in
  build) ;;
  deploy) npx opennextjs-cloudflare deploy -- ${ENV_ARG[@]+"${ENV_ARG[@]}"} ;;
  *) echo "Unknown action $ACTION" >&2; exit 1 ;;
esac

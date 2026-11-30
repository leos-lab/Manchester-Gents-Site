#!/usr/bin/env bash
# Build or deploy the website to Cloudflare Workers for one environment.
#   bash scripts/cf.sh build  dev|uat|prod
#   bash scripts/cf.sh deploy dev|uat|prod
#   bash scripts/cf.sh preview dev            (local workerd, needs a local DB)
# Public build settings come from cloudflare/<env>.build.env; runtime vars and
# bindings from wrangler.jsonc; secrets are Worker secrets.
#
# Builds the COMMITTED code (HEAD, or CF_REF) in a temporary git worktree, so
# local .env files (OpenNext would bundle them) and uncommitted edits never
# reach Cloudflare.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO=$PWD
ACTION=${1:?build|deploy|preview}; STAGE=${2:?dev|uat|prod}
ENV_FILE="cloudflare/$STAGE.build.env"
[ -f "$ENV_FILE" ] || { echo "No $ENV_FILE" >&2; exit 1; }
set -a; . "$ENV_FILE"; set +a
export DATABASE_URL="postgresql://unused@localhost/unused" # Workers use the HYPERDRIVE binding
ENV_ARG=(); [ "$STAGE" != dev ] && ENV_ARG=(--env "$STAGE")

REF=${CF_REF:-HEAD}
BUILD_DIR=$(mktemp -d)/site
git worktree add --detach --quiet "$BUILD_DIR" "$REF"
cleanup() { cd "$REPO"; git worktree remove --force "$BUILD_DIR" 2>/dev/null || true; }
trap cleanup EXIT
ln -s "$REPO/node_modules" "$BUILD_DIR/node_modules"
cd "$BUILD_DIR"
echo "Building $(git rev-parse --short HEAD) for $STAGE in $BUILD_DIR"

npx opennextjs-cloudflare build
case "$ACTION" in
  build) ;;
  deploy) npx opennextjs-cloudflare deploy -- "${ENV_ARG[@]}" ;;
  preview) npx opennextjs-cloudflare preview -- "${ENV_ARG[@]}" ;;
  *) echo "Unknown action $ACTION" >&2; exit 1 ;;
esac

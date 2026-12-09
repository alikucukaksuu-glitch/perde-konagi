#!/usr/bin/env bash
set -euo pipefail

export WRANGLER_OUTPUT_FILE_PATH
WRANGLER_OUTPUT_FILE_PATH=$(mktemp)
worker=perde-konagi-guvenli-1406783
api="https://api.cloudflare.com/client/v4/accounts/e3918bd4e95503f146aa1046238e7290/workers/scripts/$worker"
api_get() { curl -fsS --max-time 15 -H "Authorization: Bearer ${CLOUDFLARE_API_TOKEN:?}" "$api/$1"; }
active() {
  api_get deployments | jq -er '.result.deployments[0].versions | select(length == 1 and .[0].percentage == 100) | .[0].version_id'
}
activate() {
  npx --yes wrangler@4.172.1 versions deploy "$1@100" --message "$2" --yes
}
previous=$(active)
armed=0
cleanup() {
  result=$?
  trap - EXIT
  if [[ "$armed" == 1 ]]; then
    current=$(active || true)
    if [[ "$current" == "$version" ]]; then
      activate "$previous" "Restore last healthy storefront" &&
        test "$(active)" = "$previous" || {
          echo "Automatic rollback failed. Restore $previous in Cloudflare." >&2
          exit 1
        }
    fi
  fi
  rm -f "$WRANGLER_OUTPUT_FILE_PATH"
  exit "$result"
}
trap cleanup EXIT

npx --yes wrangler@4.172.1 versions upload
version=$(jq -ser --arg w "$worker" '[.[] | select(.type == "version-upload" and .worker_name == $w)] | last | .version_id' "$WRANGLER_OUTPUT_FILE_PATH")
[[ "$version" =~ ^[0-9a-f-]{36}$ ]]
test "$(active)" = "$previous"
armed=1
activate "$version" "Publish verified GitHub main build"
for attempt in {1..8}; do
  if node .github/cloudflare/smoke.mjs https://www.perdekonagi.com &&
     [[ "$(active)" == "$version" ]]; then
    armed=0
    exit 0
  fi
  sleep 4
done
exit 1

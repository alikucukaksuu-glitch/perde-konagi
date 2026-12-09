#!/usr/bin/env bash
set -euo pipefail

export WRANGLER_OUTPUT_FILE_PATH
WRANGLER_OUTPUT_FILE_PATH=$(mktemp)
worker=perde-konagi-guvenli-1406783
active() {
  npx --yes wrangler@4.172.1 deployments list --json |
    node --input-type=module -e 'import fs from "node:fs"; const d=JSON.parse(fs.readFileSync(0,"utf8")).at(-1); if(d?.versions.length!==1 || d.versions[0].percentage!==100) process.exit(1); console.log(d.versions[0].version_id);'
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
version=$(node --input-type=module -e 'import fs from "node:fs"; const records=fs.readFileSync(process.env.WRANGLER_OUTPUT_FILE_PATH,"utf8").trim().split("\n").map(line=>JSON.parse(line)); const version=records.findLast(record=>record.type==="version-upload" && record.worker_name===process.argv[1]); if(!version?.version_id) process.exit(1); console.log(version.version_id);' "$worker")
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

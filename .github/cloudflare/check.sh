#!/usr/bin/env bash
set -euo pipefail

node .github/cloudflare/build.mjs
node --test .github/tests/*.test.mjs

log=$(mktemp)
npx --yes wrangler@4.172.1 dev --local --ip 127.0.0.1 --port 18877 >"$log" 2>&1 &
server=$!
cleanup() {
  kill "$server" 2>/dev/null || true
  rm -f "$log"
}
trap cleanup EXIT
for attempt in {1..45}; do
  if curl -fsS --max-time 1 http://127.0.0.1:18877/ >/dev/null 2>&1; then
    node .github/cloudflare/smoke.mjs http://127.0.0.1:18877/
    exit 0
  fi
  if ! kill -0 "$server" 2>/dev/null; then break; fi
  sleep 2
done
cat "$log"
exit 1

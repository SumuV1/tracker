#!/usr/bin/env bash
# Testy Śledzika.
#
#   scripts/test.sh          — jednostkowe (sekundy, sam Node; odpala je też deploy.sh)
#   scripts/test.sh --full   — + API i przeglądarka na izolowanym środowisku
#                              (scripts/test-env.sh) i Chrome w kontenerze;
#                              środowisko jest sprzątane także po porażce.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "▶ testy jednostkowe"
node --test "tests/unit/*.test.mjs"

[ "${1:-}" = "--full" ] || exit 0

CHROME=sledzik-test-chrome
export CHROME_PORT="${CHROME_PORT:-9233}" TEST_PORT="${TEST_PORT:-3199}"
export TEST_URL="http://127.0.0.1:$TEST_PORT" TEST_APP_CONTAINER=sledzik-test-app
cleanup() { podman rm -f "$CHROME" >/dev/null 2>&1 || true; ./scripts/test-env.sh down >/dev/null; }
trap cleanup EXIT

./scripts/test-env.sh up

echo "▶ testy API"
node --test "tests/api/*.test.mjs"

echo "▶ testy w przeglądarce"
[ -d tests/node_modules/puppeteer-core ] || (cd tests && npm install --silent --no-audit --no-fund)
podman run --rm -d --name "$CHROME" --network host docker.io/zenika/alpine-chrome \
  --no-sandbox --headless --remote-debugging-port="$CHROME_PORT" about:blank >/dev/null
for _ in $(seq 20); do curl -sf "http://127.0.0.1:$CHROME_PORT/json/version" >/dev/null && break; sleep 0.5; done
node --test --test-concurrency=1 tests/e2e/*.test.cjs
echo "✓ wszystkie testy przeszły"

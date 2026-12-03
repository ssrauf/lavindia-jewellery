#!/usr/bin/env bash
# Requires a built dist, Node 22, Python Playwright + its Chromium. Never uses a remote D1.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=${QA_ARTIFACT_DIR:-$(mktemp -d)}
mkdir -p "$OUT"; OUT=$(cd "$OUT" && pwd)
TMP=$(mktemp -d); chmod 700 "$TMP"
PID=''
cleanup() { if [[ -n "$PID" ]]; then kill -- "-$PID" 2>/dev/null || true; wait "$PID" 2>/dev/null || true; fi; rm -rf "$TMP"; }
trap cleanup EXIT
# Isolate Wrangler's config, credentials, DB, logs and static app from the developer's checkout.
cd "$TMP"; umask 077
cp -a "$ROOT/dist" dist
cat > wrangler.toml <<'TOML'
name = "lavindia-local-qa"
pages_build_output_dir = "dist"
compatibility_date = "2025-09-01"
[[d1_databases]]
binding = "DB"
database_name = "local-qa"
database_id = "00000000-0000-4000-8000-000000000001"
TOML
PORT=${QA_LOCAL_PORT:-$(python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()')}
[[ "$PORT" =~ ^[0-9]+$ ]] || exit 2
# Refuse an occupied port: never run a write test against an existing developer instance.
python3 -c 'import socket,sys; s=socket.socket(); s.bind(("127.0.0.1", int(sys.argv[1]))); s.close()' "$PORT"
export LJ_QA_ADMIN_PASS; LJ_QA_ADMIN_PASS=$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))")
HASH=$(node "$ROOT/scripts/hash-password.mjs" "$LJ_QA_ADMIN_PASS")
printf 'ADMIN_EMAIL=qa@example.invalid\nADMIN_PASSWORD_HASH="%s"\n' "$HASH" > .dev.vars
unset HASH
export WRANGLER_SEND_METRICS=false
WR="$ROOT/node_modules/.bin/wrangler"
for sql in "$ROOT"/db/migrations/*.sql "$ROOT"/db/seed.sql; do "$WR" d1 execute local-qa --local --persist-to "$TMP/state" --file "$sql" > "$TMP/migrate.log"; done
setsid "$WR" pages dev dist --ip 127.0.0.1 --port "$PORT" --persist-to "$TMP/state" --show-interactive-dev-session=false > "$TMP/worker.log" 2>&1 & PID=$!
BASE="http://127.0.0.1:$PORT"
for _ in {1..50}; do kill -0 "$PID" || exit 1; if curl -fsS "$BASE/shop" > "$TMP/shop.html" 2>/dev/null && grep -q '/p/' "$TMP/shop.html"; then break; fi; sleep 1; done
grep -q '/p/' "$TMP/shop.html" || { echo 'No seeded catalogue on isolated Worker.' >&2; exit 1; }
cd "$ROOT"
python3 tests/qa/http-policy.py --base-url "$BASE" --output "$OUT/http-policy.json"
P3_QA_ARTIFACT_DIR="$OUT/storefront" python3 tests/e2e/storefront.py --base-url "$BASE"
P4_P7_QA_ARTIFACT_DIR="$OUT/checkout" python3 tests/e2e/checkout.py --base-url "$BASE" --all-widths
python3 tests/e2e/merchant.py --base-url "$BASE" --email qa@example.invalid --credential-env LJ_QA_ADMIN_PASS --evidence-dir "$OUT/merchant"
if [[ -n "${QA_TOOL_DIR:-}" ]]; then QA_BASE_URL="$BASE" QA_OUTPUT="$OUT/axe.json" node tests/qa/accessibility.mjs; fi
printf 'Browser gate passed. Synthetic evidence: %s\n' "$OUT"

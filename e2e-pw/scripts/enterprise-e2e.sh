#!/bin/bash
# Runs the enterprise e2e against the local GES stand (scripts/enterprise/test-local).
#
#   e2e-pw/scripts/enterprise-e2e.sh [playwright args...]
#
# Takes the machine-wide stand lock (the stand binds 443 and 3001, so one runs per machine), starts
# Caddy and GES from source, serves the web app built by `bun run web:enterprise:build` on
# GX_E2E_WEB_PORT, runs `playwright test --project=$GES_E2E_PROJECT <args>`, and stops everything it
# started whatever the outcome. For the project docportal-enterprise it serves no web app and builds the
# DocPortal (`docportal:build-git`, `docportal:build`) first, every time: a `dist` left from other code would
# run the specs against that code. The web build talks to the stand's GES and has no git CORS proxy: a
# public proxy cannot resolve enterprise.gramax.local, and GES answers git itself. Sign-in is the
# GES test one (AUTH_METHOD=test): the users are in scripts/enterprise/test-e2e/test-auth-users.json.
#
# Variables come from test-local/enterprise.env and test-local/.env.private. On top of them:
#   GX_E2E_WEB_PORT        port of the web app (default 6001).
#   GX_E2E_DOCPORTAL_PORT  port the DocPortal specs start their server on (default web port + 1).
#   GES_E2E_PROJECT        playwright project (default web-enterprise; docportal-enterprise for DocPortal).
#   GES_E2E_ENV            optional file sourced last, to override stand variables for one run. The
#                          broadcast and share notification specs need GES on Postgres: ENTERPRISE_DB_* and GES_E2E_BUILD=1 there.
#   GES_E2E_MAILPIT_URL    Mailpit HTTP API for share notification specs (e.g. http://127.0.0.1:8025).
#   GES_E2E_SMTP_PORT      local Mailpit SMTP port used by GES (default 1025).
#   GES_E2E_LOG            where the stand writes its output (default: a temp file, printed at the end).
# Both ports join ALLOWED_GRAMAX_URLS, so GES lets them sign in.
# 443, 3001 and GX_E2E_WEB_PORT must be free: a taken one fails the run before anything is tested.
set -o pipefail

E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(cd "$E2E_DIR/.." && pwd)"
STAND="$ROOT/scripts/enterprise/test-local"
LOCK=/tmp/gramax-ges-stand.lock

if [ -z "${GES_STAND_LOCKED:-}" ]; then
	# lockf is BSD/macOS, flock is Linux; -o keeps the lock out of the servers, as lockf does.
	if command -v lockf >/dev/null 2>&1; then
		exec lockf -t 7200 "$LOCK" env GES_STAND_LOCKED=1 "$0" "$@"
	elif command -v flock >/dev/null 2>&1; then
		exec flock -o -w 7200 "$LOCK" env GES_STAND_LOCKED=1 "$0" "$@"
	fi
	echo "cannot take the stand lock $LOCK: neither lockf nor flock is installed" >&2
	exit 1
fi

docportal_service_url="${DOCPORTAL_SERVICE_URL:-}"
set -a
# shellcheck disable=SC1091
source "$STAND/enterprise.env"
DOCPORTAL_SERVICE_URL="$docportal_service_url"
# shellcheck disable=SC1091
[ -f "$STAND/.env.private" ] && source "$STAND/.env.private"
ENTERPRISE_STORAGE_TYPE=local
NODE_TLS_REJECT_UNAUTHORIZED=0
GX_E2E_WEB_PORT="${GX_E2E_WEB_PORT:-6001}"
GX_E2E_DOCPORTAL_PORT="${GX_E2E_DOCPORTAL_PORT:-$((GX_E2E_WEB_PORT + 1))}"
WEB_EDITOR_URL="${WEB_EDITOR_URL:-http://localhost:$GX_E2E_WEB_PORT}"
DOCPORTAL_SERVICE_URL="${DOCPORTAL_SERVICE_URL:-http://localhost:$GX_E2E_DOCPORTAL_PORT}"
GES_E2E_PROJECT="${GES_E2E_PROJECT:-web-enterprise}"
for port in "$GX_E2E_WEB_PORT" "$GX_E2E_DOCPORTAL_PORT"; do
	ALLOWED_GRAMAX_URLS="$ALLOWED_GRAMAX_URLS,http://localhost:$port,http://127.0.0.1:$port"
done
ENTERPRISE_CONFIG_PATH="$STAND/data"
ENTERPRISE_UPSTREAM=http://localhost:3001
TEST_AUTH_USERS="$(cat "$ROOT/scripts/enterprise/test-e2e/test-auth-users.json")"
# shellcheck disable=SC1090
[ -n "${GES_E2E_ENV:-}" ] && source "$GES_E2E_ENV"
set +a

# A full path template: `mktemp -t` means different things to GNU and BSD.
TMP_DIR="${TMPDIR:-/tmp}"
LOG="${GES_E2E_LOG:-$(mktemp "${TMP_DIR%/}/ges-e2e-stand.XXXXXX")}"
# The same file the CI jobs that need GES over https use; the upstream comes from `ENTERPRISE_UPSTREAM` above.
CADDYFILE="$ROOT/scripts/enterprise/test-e2e/Caddyfile"

kill_tree() {
	local pid="$1" child
	for child in $(pgrep -P "$pid" 2>/dev/null); do
		kill_tree "$child"
	done
	kill -TERM "$pid" 2>/dev/null
}

cleanup() {
	local pid
	# `jobs -pr` is this shell's own live background jobs: no foreign server, no reused PID.
	for pid in $(jobs -pr); do
		kill_tree "$pid"
	done
	echo "stand log: $LOG"
}
trap cleanup EXIT INT TERM

# Empty when the port is free, and when its holder belongs to another user.
port_holders() {
	if command -v lsof >/dev/null 2>&1; then
		lsof -nP -ti "tcp:$1" -sTCP:LISTEN 2>/dev/null
	elif command -v ss >/dev/null 2>&1; then
		ss -ltnp "sport = :$1" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2
	fi
}

# On a taken port our server fails to bind, and the tests would run against the one already there.
require_free_port() {
	local what="$1" port="$2" holders
	holders="$(port_holders "$port" | sort -u | xargs)"
	if [ -n "$holders" ] || (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
		echo "port $port is taken (PID ${holders:-unknown}): $what cannot start on it" >&2
		exit 1
	fi
}

wait_for() {
	local what="$1" url="$2" budget="$3"
	for _ in $(seq "$budget"); do
		curl -ksf -o /dev/null "$url" && return 0
		sleep 1
	done
	echo "$what did not come up at $url in ${budget}s" >&2
	tail -40 "$LOG" >&2
	exit 1
}

if [ "$GES_E2E_PROJECT" = docportal-enterprise ]; then
	(cd "$E2E_DIR" && bun run docportal:build-git && bun run docportal:build) || {
		echo "the DocPortal did not build" >&2
		exit 1
	}
else
	require_free_port "the web app" "$GX_E2E_WEB_PORT"
	(cd "$ROOT/apps/web" && IP=127.0.0.1 PORT="$GX_E2E_WEB_PORT" exec spa static -d dist -f index.html) >>"$LOG" 2>&1 &
fi
require_free_port "Caddy" 443
caddy run --adapter caddyfile --config "$CADDYFILE" >>"$LOG" 2>&1 &
require_free_port "GES" 3001
if [ -n "${GES_E2E_BUILD:-}" ]; then
	# From source GES finds no database migrations: they are put next to the bundle by `build`, see start-enterprise.sh.
	(cd "$ROOT/services/target/enterprise" && bun run build && cd dist && PORT=3001 exec bun run index.js) >>"$LOG" 2>&1 &
else
	(cd "$ROOT/services/target/enterprise" && PORT=3001 exec bun run ./src/index.ts --target=bun) >>"$LOG" 2>&1 &
fi
# The specs start DocPortal themselves, detached: one left by an aborted run would answer for the new one.
require_free_port "the DocPortal of the specs" "$GX_E2E_DOCPORTAL_PORT"

[ "$GES_E2E_PROJECT" = docportal-enterprise ] || wait_for "web app" "http://127.0.0.1:$GX_E2E_WEB_PORT/" 60
wait_for "GES" "https://enterprise.gramax.local/health/liveness" 120

# The DocPortal specs share one port (GES lets only that one sign in), so their files must not run side by side.
WORKERS_ARGS=()
[ "$GES_E2E_PROJECT" = docportal-enterprise ] && WORKERS_ARGS=(--workers=1)

cd "$E2E_DIR" && bunx playwright test --project="$GES_E2E_PROJECT" "${WORKERS_ARGS[@]}" "$@"

#!/bin/bash
# Runs the GES Cloud e2e against a local stand on app.gramax.com and *.gramax.com.
#
#   e2e-pw/scripts/ges-cloud-e2e.sh [playwright args...]
#
# Takes the machine-wide stand lock (the stand binds 443 and 3001, as the enterprise one does), creates a database and
# a GitLab group of its own, prepares an organization there for each Playwright worker and puts its token into Vault,
# starts Caddy, GES Cloud from source and, unless an external one is given, Mailpit, runs
# `playwright test --project=ges-cloud --workers=<GES_E2E_WORKERS> <args>`, and stops everything and deletes the
# database and the group whatever the outcome.
# GES serves the web app itself, from the build of `bun run web:cloud:build`.
#
# Variables come from scripts/enterprise/test-local-cloud: enterprise.env, then .env.private, then .env.e2e, each
# overriding the one before; in CI from the job's environment. They name Postgres (GES_CLOUD_DB_*, the user needs
# CREATEDB), Vault (VAULT_*, GES_CLOUD_VAULT_MOUNT_PATH), GitLab (GES_CLOUD_GITLAB_*, with the root group the run's own
# group is created in) and ENTERPRISE_CLOUD_COOKIE_SECRET. Mail always goes to Mailpit, payments to the fake YooKassa
# of scripts/fake-yookassa.ts, the AI agent's chat to the fake ges-ai of scripts/fake-ges-ai.ts. On top of them:
#   GES_E2E_MAILPIT_URL  API of an external Mailpit (http://<host>:8025); its SMTP is <host>:GES_E2E_SMTP_PORT
#                        (default 1025). Unset, the script starts a Mailpit of its own on 127.0.0.1.
#   GES_E2E_YOOKASSA_PORT  port of the fake YooKassa the script starts (default 8090); payments never reach the real
#                        one, whatever the env files say.
#   GES_E2E_AI_PORT      port of the fake ges-ai the script starts (default 8091); the chat never reaches a real
#                        AI server.
#   GES_E2E_ENV         optional file sourced last, to override stand variables for one run.
#   GES_E2E_LOG          where the stand writes its output (default: a temp file, printed at the end).
#   GES_E2E_KEEP_DB      1 keeps the run's database for a look after the run.
#   GES_E2E_WORKERS      Playwright workers, and the organizations prepared for them (default PLAYWRIGHT_WORKERS, else 2):
#                        worker i signs in as owner-e2e-<i+1>@example.com to e2e0<i+1>, workspace ws<i+1>.
#   GES_E2E_ORGANIZATION_NAME  prepared organizations' name (default GES Cloud E2E)
set -o pipefail

E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(cd "$E2E_DIR/.." && pwd)"
STAND="$ROOT/scripts/enterprise/test-local-cloud"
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

set -a
# shellcheck disable=SC1091
source "$STAND/enterprise.env"
# shellcheck disable=SC1091
[ -f "$STAND/.env.private" ] && source "$STAND/.env.private"
# shellcheck disable=SC1091
[ -f "$STAND/.env.e2e" ] && source "$STAND/.env.e2e"
NODE_TLS_REJECT_UNAUTHORIZED=0
WEB_DIST_PATH="$ROOT/apps/web/ges-cloud-e2e/dist"
GES_CLOUD_UPSTREAM=http://localhost:3001
# GES reads them on start although the T-Bank jobs are off and no spec looks a company up in DaData.
T_BANK_BASE_URL="${T_BANK_BASE_URL:-http://127.0.0.1:9}"
T_BANK_API_TOKEN="${T_BANK_API_TOKEN:-e2e}"
T_BANK_ACCOUNT_NUMBER="${T_BANK_ACCOUNT_NUMBER:-40702810000000000000}"
DADATA_API_URL="${DADATA_API_URL:-http://127.0.0.1:9}"
DADATA_API_KEY="${DADATA_API_KEY:-e2e}"
# shellcheck disable=SC1090
[ -n "${GES_E2E_ENV:-}" ] && source "$GES_E2E_ENV"

if [ -n "${GES_E2E_WIDGET_PROXY_URL:-}" ]; then
	GES_CLOUD_WIDGETS_S3_ENDPOINT="$GES_E2E_WIDGET_PROXY_URL"
fi

# Set after the env files: their mail, YooKassa and AI server settings point at real services.
if [ -n "${GES_E2E_MAILPIT_URL:-}" ]; then
	LOCAL_MAILPIT=0
	mailpit_host="${GES_E2E_MAILPIT_URL#*://}"
	ENTERPRISE_CLOUD_MAIL_HOST="${mailpit_host%%[:/]*}"
else
	LOCAL_MAILPIT=1
	GES_E2E_MAILPIT_URL=http://127.0.0.1:8025
	ENTERPRISE_CLOUD_MAIL_HOST=127.0.0.1
fi
ENTERPRISE_CLOUD_MAIL_PORT="${GES_E2E_SMTP_PORT:-1025}"
ENTERPRISE_CLOUD_MAIL_USER=e2e
ENTERPRISE_CLOUD_MAIL_PASSWORD=e2e
ENTERPRISE_CLOUD_MAIL_SENDER=e2e@gramax.com
GES_E2E_YOOKASSA_PORT="${GES_E2E_YOOKASSA_PORT:-8090}"
GES_E2E_YOOKASSA_WEBHOOK_URL="$GES_CLOUD_UPSTREAM/enterprise-cloud/webhooks/yookassa"
YOOKASSA_API_URL="http://127.0.0.1:$GES_E2E_YOOKASSA_PORT/v3"
YOOKASSA_SHOP_ID=e2e
YOOKASSA_SECRET_KEY=e2e
YOOKASSA_RECURRING_PAYMENTS_ENABLED=true
GES_E2E_AI_PORT="${GES_E2E_AI_PORT:-8091}"
AI_SERVER_URL="http://127.0.0.1:$GES_E2E_AI_PORT"
AI_TOKEN=e2e
AI_INSTANCE_NAME=e2e
GES_E2E_WORKERS="${GES_E2E_WORKERS:-${PLAYWRIGHT_WORKERS:-2}}"
set +a
# The dev stand's database from .env.private: cleanup must only ever drop the one this run creates.
unset GES_CLOUD_DB_NAME

missing=()
for name in GES_CLOUD_DB_HOST GES_CLOUD_DB_USER GES_CLOUD_DB_PASSWORD VAULT_ENDPOINT VAULT_TOKEN_FILE_PATH \
	GES_CLOUD_GITLAB_SERVER_URL GES_CLOUD_GITLAB_ADMIN_TOKEN GES_CLOUD_GITLAB_ROOT_GROUP ENTERPRISE_CLOUD_COOKIE_SECRET; do
	[ -z "${!name:-}" ] && missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
	echo "set in $STAND/.env.e2e or the environment: ${missing[*]}" >&2
	exit 1
fi
tools=(caddy)
[ "$LOCAL_MAILPIT" = 1 ] && tools+=(mailpit)
for tool in "${tools[@]}"; do
	command -v "$tool" >/dev/null 2>&1 || { echo "$tool is not installed: brew install $tool" >&2; exit 1; }
done
if [ ! -f "$WEB_DIST_PATH/index.html" ]; then
	echo "no web build at $WEB_DIST_PATH: bun run --cwd e2e-pw web:cloud:build" >&2
	exit 1
fi

# A full path template: `mktemp -t` means different things to GNU and BSD.
TMP_DIR="${TMPDIR:-/tmp}"
LOG="${GES_E2E_LOG:-$(mktemp "${TMP_DIR%/}/ges-cloud-e2e-stand.XXXXXX")}"
mkdir -p "$(dirname "$LOG")"
CADDYFILE="$(mktemp "${TMP_DIR%/}/ges-cloud-e2e-caddy.XXXXXX")"
cat >"$CADDYFILE" <<'EOF'
{
	skip_install_trust
	admin off
}
app.gramax.com, *.gramax.com {
	tls internal
	reverse_proxy {$GES_CLOUD_UPSTREAM}
}
EOF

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
	wait 2>/dev/null
	# Every organization of the run, the signed-up ones included, lives in the run's group.
	if [ -n "${RUN_GROUP:-}" ]; then
		bun "$E2E_DIR/scripts/ges-cloud-gitlab.ts" delete "$RUN_GROUP" || echo "cannot delete GitLab group $RUN_GROUP" >&2
	fi
	if [ -n "${GES_CLOUD_DB_NAME:-}" ]; then
		if [ "${GES_E2E_KEEP_DB:-}" = 1 ]; then
			echo "kept database: $GES_CLOUD_DB_NAME"
		else
			bun "$E2E_DIR/scripts/ges-cloud-db.ts" drop "$GES_CLOUD_DB_NAME" || echo "cannot drop $GES_CLOUD_DB_NAME" >&2
		fi
	fi
	rm -f "$CADDYFILE"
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
	local what="$1" budget="$2"
	shift 2
	for _ in $(seq "$budget"); do
		curl -ksf -o /dev/null "$@" && return 0
		sleep 1
	done
	echo "$what did not come up in ${budget}s" >&2
	tail -40 "$LOG" >&2
	exit 1
}

# The job's services start along with it, not before it.
wait_for_port() {
	local what="$1" budget="$2" host="$3" port="$4"
	for _ in $(seq "$budget"); do
		(exec 3<>"/dev/tcp/$host/$port") 2>/dev/null && return 0
		sleep 1
	done
	echo "$what did not come up in ${budget}s" >&2
	exit 1
}

wait_for_port "Postgres" 60 "$GES_CLOUD_DB_HOST" "${GES_CLOUD_DB_PORT:-5432}"
wait_for "Vault" 60 "${VAULT_ENDPOINT%/}/v1/sys/health"

bun "$E2E_DIR/scripts/ges-cloud-db.ts" sweep || exit 1
GES_CLOUD_DB_NAME="$(bun "$E2E_DIR/scripts/ges-cloud-db.ts" create)" || exit 1
export GES_CLOUD_DB_NAME
echo "database of the run: $GES_CLOUD_DB_NAME"

export GES_E2E_GITLAB_PARENT_GROUP="$GES_CLOUD_GITLAB_ROOT_GROUP"
bun "$E2E_DIR/scripts/ges-cloud-gitlab.ts" sweep || echo "cannot delete the GitLab groups of old runs" >&2
RUN_GROUP="$(bun "$E2E_DIR/scripts/ges-cloud-gitlab.ts" create)" || exit 1
export GES_CLOUD_GITLAB_ROOT_GROUP="$RUN_GROUP"
echo "GitLab group of the run: $RUN_GROUP"
for account in $(seq 0 $((GES_E2E_WORKERS - 1))); do
	GES_E2E_ACCOUNT="$account" bun "$E2E_DIR/scripts/ges-cloud-gitlab.ts" provision || exit 1
done

if [ "$LOCAL_MAILPIT" = 1 ]; then
	require_free_port "Mailpit SMTP" "$ENTERPRISE_CLOUD_MAIL_PORT"
	require_free_port "Mailpit API" 8025
	mailpit --listen 127.0.0.1:8025 --smtp "127.0.0.1:$ENTERPRISE_CLOUD_MAIL_PORT" \
		--smtp-auth-accept-any --smtp-auth-allow-insecure >>"$LOG" 2>&1 &
fi
require_free_port "Fake YooKassa" "$GES_E2E_YOOKASSA_PORT"
bun "$E2E_DIR/scripts/fake-yookassa.ts" >>"$LOG" 2>&1 &
require_free_port "Fake ges-ai" "$GES_E2E_AI_PORT"
bun "$E2E_DIR/scripts/fake-ges-ai.ts" >>"$LOG" 2>&1 &
require_free_port "Caddy" 443
caddy run --adapter caddyfile --config "$CADDYFILE" >>"$LOG" 2>&1 &
require_free_port "GES Cloud" 3001
(cd "$ROOT/services/target/enterprise-cloud" && PORT=3001 exec bun run ./src/index.ts --target=bun) >>"$LOG" 2>&1 &

wait_for "Mailpit" 30 "$GES_E2E_MAILPIT_URL/api/v1/info"
wait_for "Fake YooKassa" 30 "http://127.0.0.1:$GES_E2E_YOOKASSA_PORT/health"
wait_for "Fake ges-ai" 30 "$AI_SERVER_URL/health"
wait_for "GES Cloud" 120 --resolve app.gramax.com:443:127.0.0.1 "https://app.gramax.com/"

for account in $(seq 0 $((GES_E2E_WORKERS - 1))); do
	GES_E2E_ACCOUNT="$account" bun "$E2E_DIR/scripts/ges-cloud-db.ts" seed || exit 1
done

cd "$E2E_DIR" && bun x playwright test --project=ges-cloud --workers="$GES_E2E_WORKERS" "$@"

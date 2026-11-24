#!/bin/bash
# Runs the GES Cloud e2e against a local stand on app.gramax.com and *.gramax.com.
#
#   e2e-pw/scripts/ges-cloud-e2e.sh [playwright args...]
#
# Takes the machine-wide stand lock (the stand binds 443 and 3001, as the enterprise one does), creates a database of
# its own on the external Postgres, starts Caddy, GES Cloud from source and, unless an external one is given,
# Mailpit, runs `playwright test --project=ges-cloud <args>`, and stops everything and drops the database whatever
# the outcome.
# GES serves the web app itself, from the build of `bun run web:cloud:build`.
#
# Variables come from scripts/enterprise/test-local-cloud: enterprise.env, then .env.private, then .env.e2e, each
# overriding the one before; in CI from the job's environment. They name the external Postgres (GES_CLOUD_DB_*, the
# user needs CREATEDB), Vault (VAULT_*, GES_CLOUD_VAULT_MOUNT_PATH), GitLab (GES_CLOUD_GITLAB_*, with the root group
# the organizations are created in) and ENTERPRISE_CLOUD_COOKIE_SECRET. Mail always goes to Mailpit. The static
# services of scripts/enterprise/test-e2e-cloud can stand in for the external ones. On top of them:
#   GES_E2E_MAILPIT_URL  API of an external Mailpit (http://<host>:8025); its SMTP is <host>:GES_E2E_SMTP_PORT
#                        (default 1025). Unset, the script starts a Mailpit of its own on 127.0.0.1.
#   GES_E2E_ENV          optional file sourced last, to override stand variables for one run.
#   GES_E2E_LOG          where the stand writes its output (default: a temp file, printed at the end).
#   GES_E2E_KEEP_DB      1 keeps the run's database for a look after the run.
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
T_BANK_ACCOUNT_NUMBER="${T_BANK_ACCOUNT_NUMBER:-e2e}"
DADATA_API_URL="${DADATA_API_URL:-http://127.0.0.1:9}"
DADATA_API_KEY="${DADATA_API_KEY:-e2e}"
# shellcheck disable=SC1090
[ -n "${GES_E2E_ENV:-}" ] && source "$GES_E2E_ENV"

# Set after the env files: their mail settings point at a real SMTP server.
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

# Every organization the run signed up has a group under the root one, with its projects and access token: the run's
# database lists them all, a sign-up the browser never saw finish included.
delete_organization_groups() {
	local id group status
	for id in $(bun "$E2E_DIR/scripts/ges-cloud-db.ts" organizations); do
		group="$GES_CLOUD_GITLAB_ROOT_GROUP/$id"
		status="$(curl -s -o /dev/null -w '%{http_code}' -X DELETE \
			-H "PRIVATE-TOKEN: $GES_CLOUD_GITLAB_ADMIN_TOKEN" \
			"$GES_CLOUD_GITLAB_SERVER_URL/api/v4/groups/${group//\//%2F}")"
		case "$status" in
			2* | 404) ;;
			*) echo "cannot delete GitLab group $group: HTTP $status" >&2 ;;
		esac
	done
}

cleanup() {
	local pid
	# `jobs -pr` is this shell's own live background jobs: no foreign server, no reused PID.
	for pid in $(jobs -pr); do
		kill_tree "$pid"
	done
	wait 2>/dev/null
	if [ -n "${GES_CLOUD_DB_NAME:-}" ]; then
		delete_organization_groups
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

bun "$E2E_DIR/scripts/ges-cloud-db.ts" sweep || exit 1
GES_CLOUD_DB_NAME="$(bun "$E2E_DIR/scripts/ges-cloud-db.ts" create)" || exit 1
export GES_CLOUD_DB_NAME
echo "database of the run: $GES_CLOUD_DB_NAME"

if [ "$LOCAL_MAILPIT" = 1 ]; then
	require_free_port "Mailpit SMTP" "$ENTERPRISE_CLOUD_MAIL_PORT"
	require_free_port "Mailpit API" 8025
	mailpit --listen 127.0.0.1:8025 --smtp "127.0.0.1:$ENTERPRISE_CLOUD_MAIL_PORT" \
		--smtp-auth-accept-any --smtp-auth-allow-insecure >>"$LOG" 2>&1 &
fi
require_free_port "Caddy" 443
caddy run --adapter caddyfile --config "$CADDYFILE" >>"$LOG" 2>&1 &
require_free_port "GES Cloud" 3001
(cd "$ROOT/services/target/enterprise-cloud" && PORT=3001 exec bun run ./src/index.ts --target=bun) >>"$LOG" 2>&1 &

wait_for "Mailpit" 30 "$GES_E2E_MAILPIT_URL/api/v1/info"
wait_for "GES Cloud" 120 --resolve app.gramax.com:443:127.0.0.1 "https://app.gramax.com/"

cd "$E2E_DIR" && bun x playwright test --project=ges-cloud "$@"

#!/usr/bin/env bash
# Prefer crates.io via Nexus; if Nexus is down or a fetch through it fails, use public crates.io.
# Same idea as git-mirror-fallback.sh (try internal first, then upstream).
# Sourced by both Bash and Alpine sh; keep setup compatible with both.
# Strict mode stays inside this script: every exit path restores the caller's shell options.
_cargo_nexus_caller_opts="$(set +o)"
# Bash drops errexit inside $(...), so set +o reports it off; without this the job shell keeps going after a failed command.
case $- in *e*) _cargo_nexus_caller_opts="$_cargo_nexus_caller_opts; set -e" ;; esac
set -eu

_cargo_nexus_restore_opts() {
  eval "$_cargo_nexus_caller_opts"
  unset _cargo_nexus_caller_opts
}

NEXUS_CRATES_INDEX="${NEXUS_CRATES_INDEX:-https://nexus.ics-it.ru/repository/raw-crates-io/}"
index="${NEXUS_CRATES_INDEX%/}/"
PROBE_TIMEOUT="${NEXUS_CRATES_PROBE_TIMEOUT:-5}"

nexus_reachable() {
  local config
  config="$(curl -fsS --connect-timeout "$PROBE_TIMEOUT" --max-time "$PROBE_TIMEOUT" \
    "${index}config.json" 2>/dev/null)" || return 1
  case "$config" in *'"dl"'*) return 0 ;; *) return 1 ;; esac
}

backup_path() {
  echo "$1/config.toml.pre-nexus"
}

disable_nexus_in() {
  local dir="$1"
  local config="$dir/config.toml"
  local backup
  backup="$(backup_path "$dir")"
  if [ -f "$backup" ]; then
    mv -f "$backup" "$config"
  fi
  rm -f "$dir/.nexus-crates-io"
}

disable_nexus_crates() {
  local cargo_home="${CARGO_HOME:-${HOME:-/root}/.cargo}"
  disable_nexus_in "$cargo_home"
  if [ -d .cargo ]; then
    local project_cargo home_cargo
    project_cargo="$(cd .cargo && pwd)"
    home_cargo="$(cd "$cargo_home" && pwd)"
    if [ "$project_cargo" != "$home_cargo" ]; then
      disable_nexus_in .cargo
    fi
  fi
  echo "cargo-nexus-crates: Nexus disabled, using crates.io" >&2
}

apply_to() {
  local dir="$1"
  local marker="$dir/.nexus-crates-io"
  local config="$dir/config.toml"
  local backup
  backup="$(backup_path "$dir")"
  mkdir -p "$dir"
  if [ -f "$marker" ]; then
    return 0
  fi
  if [ -f "$config" ] && grep -q '\[source\.nexus-crates\]' "$config" 2>/dev/null; then
    touch "$marker"
    return 0
  fi
  if [ -f "$config" ] && [ ! -f "$backup" ]; then
    cp -f "$config" "$backup"
  elif [ ! -f "$config" ] && [ ! -f "$backup" ]; then
    : >"$backup"
  fi
  {
    echo ""
    echo "# crates.io via Nexus (raw-crates-io group → raw-crates-static)"
    echo "[source.crates-io]"
    echo "replace-with = \"nexus-crates\""
    echo ""
    echo "[source.nexus-crates]"
    echo "registry = \"sparse+${index}\""
  } >>"$config"
  touch "$marker"
}

install_cargo_wrapper() {
  local real
  real="$(command -v cargo || true)"
  if [ -z "$real" ]; then
    return 0
  fi
  if grep -q 'cargo-nexus-fallback-wrapper' "$real" 2>/dev/null; then
    return 0
  fi

  local wrap_dir=""
  if [ -n "${CI_PROJECT_DIR:-}" ] && mkdir -p "${CI_PROJECT_DIR}/.ci/bin" 2>/dev/null; then
    wrap_dir="${CI_PROJECT_DIR}/.ci/bin"
  elif [ -d .ci ] && mkdir -p .ci/bin 2>/dev/null; then
    wrap_dir="$(cd .ci/bin && pwd)"
  elif [ -w /usr/local/bin ]; then
    wrap_dir="/usr/local/bin"
  else
    return 0
  fi

  local wrap="$wrap_dir/cargo"
  cat >"$wrap" <<EOF
#!/usr/bin/env bash
# cargo-nexus-fallback-wrapper
set -euo pipefail
REAL_CARGO='$(printf '%s' "$real" | sed "s/'/'\\\\''/g")'
HOME_CARGO="\${CARGO_HOME:-\${HOME:-/root}/.cargo}"

if "\$REAL_CARGO" "\$@"; then
  exit 0
fi
status=\$?

nexus_on=0
[ -f "\$HOME_CARGO/.nexus-crates-io" ] && nexus_on=1
[ -f .cargo/.nexus-crates-io ] && nexus_on=1
if [ "\$nexus_on" -eq 0 ] || [ -f "\$HOME_CARGO/.nexus-crates-fallback-used" ]; then
  exit "\$status"
fi

echo "cargo-nexus-crates: Nexus fetch failed (exit \$status), falling back to crates.io" >&2
for d in "\$HOME_CARGO" .cargo; do
  [ -d "\$d" ] || continue
  if [ -f "\$d/config.toml.pre-nexus" ]; then
    mv -f "\$d/config.toml.pre-nexus" "\$d/config.toml"
  fi
  rm -f "\$d/.nexus-crates-io"
done
mkdir -p "\$HOME_CARGO"
touch "\$HOME_CARGO/.nexus-crates-fallback-used"
exec "\$REAL_CARGO" "\$@"
EOF
  chmod +x "$wrap"
  export PATH="$wrap_dir:$PATH"
}

if [ "${1:-}" = "--disable-only" ]; then
  disable_nexus_crates
  _cargo_nexus_restore_opts
  return 0 2>/dev/null || exit 0
fi

if ! command -v curl >/dev/null 2>&1; then
  echo "cargo-nexus-crates: curl missing, using crates.io" >&2
  _cargo_nexus_restore_opts
  return 0 2>/dev/null || exit 0
fi

if ! nexus_reachable; then
  echo "cargo-nexus-crates: Nexus unreachable, using crates.io" >&2
  disable_nexus_crates 2>/dev/null || true
  _cargo_nexus_restore_opts
  return 0 2>/dev/null || exit 0
fi

cargo_home="${CARGO_HOME:-${HOME:-/root}/.cargo}"
apply_to "$cargo_home"

if [ -d .cargo ]; then
  project_cargo="$(cd .cargo && pwd)"
  home_cargo="$(cd "$cargo_home" && pwd)"
  if [ "$project_cargo" != "$home_cargo" ]; then
    apply_to .cargo
  fi
fi

install_cargo_wrapper
echo "cargo-nexus-crates: using Nexus ${index}" >&2
_cargo_nexus_restore_opts

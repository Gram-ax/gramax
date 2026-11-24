#!/usr/bin/env bash
set -euo pipefail

SCRIPT="$(cd "$(dirname "$0")" && pwd)/cargo-nexus-crates.sh"
TEST_SHELL="${TEST_SHELL:-bash}"
TEST_ROOT="$(mktemp -d)"
trap 'rm -rf "$TEST_ROOT"' EXIT

run_case() (
  local name="$1"
  local test_code="$2"
  local root="$TEST_ROOT/$name"
  mkdir -p "$root/bin" "$root/project/.cargo" "$root/home/.cargo"
  local tool
  for tool in bash cat chmod cp grep mkdir mv rm sed touch; do
    ln -s "$(command -v "$tool")" "$root/bin/$tool"
  done
  if [ "$TEST_SHELL" != bash ]; then
    ln -s "$(command -v "$TEST_SHELL")" "$root/bin/$TEST_SHELL"
  fi
  cat > "$root/bin/curl" <<'CURL'
#!/bin/sh
case "$NEXUS_TEST_STATE" in
  reachable) printf '%s\n' '{"dl":"https://nexus.test/crates"}' ;;
  partial) printf '%s\n' '{"dl":"https://nexus.test/crates"}'; exit 22 ;;
  *) exit 22 ;;
esac
CURL
  chmod +x "$root/bin/curl"
  printf '%s\n' '[net]' 'retry = 2' > "$root/project/.cargo/config.toml"
  cp "$root/project/.cargo/config.toml" "$root/original.toml"
  cd "$root/project"
  export SCRIPT TEST_SHELL
  export HOME="$root/home" CARGO_HOME="$root/home/.cargo" CI_PROJECT_DIR="$root/project"
  export NEXUS_TEST_STATE=reachable NEXUS_CRATES_INDEX=https://nexus.test/crates/
  export PATH="$root/bin"
  export TEST_CASE_DONE="$root/done"
  test_code+=$'\ntouch "$TEST_CASE_DONE"'
  "$TEST_SHELL" -eu -c "$test_code"
  [ -f "$TEST_CASE_DONE" ]
  printf 'PASS %s (%s)\n' "$name" "$TEST_SHELL"
)

run_case reachable '
  . "$SCRIPT"
  grep -q "sparse+https://nexus.test/crates/" "$CARGO_HOME/config.toml"
  grep -q "replace-with" .cargo/config.toml
  . "$SCRIPT"
  [ "$(grep -c "\[source.crates-io\]" .cargo/config.toml)" -eq 1 ]
'
run_case unavailable '
  NEXUS_TEST_STATE=unavailable
  . "$SCRIPT"
  [ ! -f "$CARGO_HOME/.nexus-crates-io" ]
  [ ! -f .cargo/.nexus-crates-io ]
  [ "$(cat .cargo/config.toml)" = "$(cat ../original.toml)" ]
'
run_case partial-response '
  NEXUS_TEST_STATE=partial
  . "$SCRIPT"
  [ ! -f "$CARGO_HOME/.nexus-crates-io" ]
  [ ! -f .cargo/.nexus-crates-io ]
'
run_case missing-curl '
  rm "$HOME/../bin/curl"
  . "$SCRIPT"
  [ ! -f "$CARGO_HOME/config.toml" ]
  [ "$(cat .cargo/config.toml)" = "$(cat ../original.toml)" ]
'
run_case disable-only '
  . "$SCRIPT"
  set -- --disable-only
  . "$SCRIPT"
  [ ! -f .cargo/.nexus-crates-io ]
  [ "$(cat .cargo/config.toml)" = "$(cat ../original.toml)" ]
'
run_case wrapper "$(cat <<'CASE'
  cargo_dir="$HOME/../cargo tools' bin"
  mkdir -p "$cargo_dir"
  printf '%s\n' '#!/bin/sh' 'printf "<%s>\n" "$@"' > "$cargo_dir/cargo"
  chmod +x "$cargo_dir/cargo"
  PATH="$cargo_dir:$PATH"
  . "$SCRIPT"
  [ "$(command -v cargo)" = "$CI_PROJECT_DIR/.ci/bin/cargo" ]
  [ "$(cargo check "argument with spaces")" = "$(printf "<check>\n<argument with spaces>")" ]
CASE
)"
run_case caller-options '
  set +u
  . "$SCRIPT"
  : "$UNSET_AFTER_SOURCE"
  NEXUS_TEST_STATE=unavailable
  . "$SCRIPT"
  : "$UNSET_AFTER_SOURCE"
  set -- --disable-only
  . "$SCRIPT"
  : "$UNSET_AFTER_SOURCE"
'
run_case caller-errexit '
  . "$SCRIPT"
  case $- in *e*) ;; *) echo "errexit lost" >&2; exit 1 ;; esac
  NEXUS_TEST_STATE=unavailable
  . "$SCRIPT"
  case $- in *e*) ;; *) echo "errexit lost" >&2; exit 1 ;; esac
  set -- --disable-only
  . "$SCRIPT"
  case $- in *e*) ;; *) echo "errexit lost" >&2; exit 1 ;; esac
'
run_case standalone '
  "$TEST_SHELL" "$SCRIPT"
  grep -q "replace-with" .cargo/config.toml
'
run_case standalone-unavailable '
  NEXUS_TEST_STATE=unavailable
  export NEXUS_TEST_STATE
  "$TEST_SHELL" "$SCRIPT"
  [ ! -f .cargo/.nexus-crates-io ]
  [ "$(cat .cargo/config.toml)" = "$(cat ../original.toml)" ]
'
run_case standalone-disable-only '
  . "$SCRIPT"
  "$TEST_SHELL" "$SCRIPT" --disable-only
  [ ! -f .cargo/.nexus-crates-io ]
  [ "$(cat .cargo/config.toml)" = "$(cat ../original.toml)" ]
'

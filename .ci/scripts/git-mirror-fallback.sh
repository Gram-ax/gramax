#!/usr/bin/env bash
# Prefer ics/cargo-mirrors for known GitHub git deps; fall back to the original URL.
REAL_GIT=/usr/bin/git
cmd=${1:-}
shift || true

mirror_of() {
  local path
  path=$(printf '%s' "$1" | sed -E 's#.*github\.com[:/]##; s#\.git$##; s#/$##')
  case "$path" in
    gram-ax/git2-rs|gram-ax/git2-lfs|\
    pashokitsme/opentelemetry-rust|pashokitsme/tracing-opentelemetry|\
    pashokitsme/ssh2-config|pashokitsme/android-intent|pashokitsme/plugins-workspace|\
    libgit2/libgit2|open-telemetry/opentelemetry-proto)
      [ -n "${CI_JOB_TOKEN:-}" ] || return 1
      local name=${path##*/}
      echo "https://gitlab-ci-token:${CI_JOB_TOKEN}@gitlab.ics-it.ru/ics/cargo-mirrors/${name}.git"
      ;;
    *) return 1 ;;
  esac
}

case "$cmd" in
  clone|fetch|ls-remote)
    url=
    for a in "$@"; do
      case "$a" in *github.com*) url=$a; break ;; esac
    done
    if [ -n "$url" ] && m=$(mirror_of "$url"); then
      args=()
      for a in "$@"; do
        if [ "$a" = "$url" ]; then args+=("$m"); else args+=("$a"); fi
      done
      if timeout 15 "$REAL_GIT" "$cmd" "${args[@]}"; then
        exit 0
      fi
      echo "mirror failed, using github: $url" >&2
    fi
    exec "$REAL_GIT" "$cmd" "$@"
    ;;
  *)
    exec "$REAL_GIT" "$cmd" "$@"
    ;;
esac

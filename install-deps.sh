#!/bin/bash

set -euo pipefail

SKIP_NPM=false
CI_MODE=false
COMPILE_WASM=false
COMPILE_NODE=false

for arg in "$@"; do
    case "$arg" in
        --skip-npm) SKIP_NPM=true ;;
        --ci)       CI_MODE=true ;;
        --wasm)     COMPILE_WASM=true ;;
        --node)     COMPILE_NODE=true ;;
        --all)
            COMPILE_WASM=true
            COMPILE_NODE=true
            ;;
        *) echo "Unknown arg: $arg" >&2; exit 1 ;;
    esac
done

HAS_BUN=false
if command -v bun &> /dev/null; then
    HAS_BUN=true
elif [ "$CI_MODE" = true ]; then
    echo "bun required in CI mode" >&2
    exit 1
fi

install_once() {
    if [ "$HAS_BUN" = true ]; then
        bun install --cwd "$1"
    else
        npm --prefix "$1" --force install --cache .npm
    fi
}

install() {
    local dir="$1"
    local max=3
    echo "Installing: $dir"
    for attempt in $(seq 1 "$max"); do
        if install_once "$dir"; then
            return 0
        fi
        echo "Install failed for $dir (attempt $attempt/$max)" >&2
        [ "$attempt" -lt "$max" ] && sleep 2
    done
    echo "Installation failed after $max attempts for $dir" >&2
    exit 1
}

fetch_gh_ratelimit() {
    curl -fsS --connect-timeout 5 --max-time 10 https://api.github.com/rate_limit \
	| awk -F'[:,]' '/"core":/{c=1} c && /"remaining"/ {gsub(/ /,"",$2); print $2; exit}'
}

if [ "$CI_MODE" = true ] && [ -n "${NPM_AUTH:-}" ]; then
    npmrc_files=".npmrc"
    [ -d services ] && npmrc_files="$npmrc_files services/.npmrc"

    for npmrc in $npmrc_files; do
        printf 'registry=https://nexus.ics-it.ru/repository/npm-proxy/\n//nexus.ics-it.ru/repository/npm-proxy/:_auth=%s\n' "$NPM_AUTH" >> "$npmrc"
    done
    export NO_PROXY="nexus.ics-it.ru${NO_PROXY:+,${NO_PROXY}}"
    export no_proxy="nexus.ics-it.ru${no_proxy:+,${no_proxy}}"
fi

if [ "$CI_MODE" = true ] && command -v node &> /dev/null; then
    node_prefix="$(dirname "$(dirname "$(command -v node)")")"
    node_version="$(node -p 'process.version')"
    gyp_line=""
    if [ -f "$node_prefix/include/node/common.gypi" ]; then
        gyp_line="nodedir=$node_prefix"
    elif curl -q -fs --noproxy nexus.ics-it.ru -o /dev/null -I --max-time 5 \
        "https://nexus.ics-it.ru/repository/raw-nodejs/$node_version/node-$node_version-headers.tar.gz"; then
        gyp_line="dist-url=https://nexus.ics-it.ru/repository/raw-nodejs"
    fi
    if [ -n "$gyp_line" ]; then
        echo "node-gyp headers: $gyp_line"
        npmrc_files=".npmrc"
        [ -d services ] && npmrc_files="$npmrc_files services/.npmrc"
        for npmrc in $npmrc_files; do
            echo "$gyp_line" >> "$npmrc"
        done
    fi
fi

if [ "$SKIP_NPM" = false ]; then
    install "."
    [ -f services/package.json ] && install services
fi

echo "Github API rate limit: $(fetch_gh_ratelimit || echo unknown)"

if [ "$COMPILE_WASM" = true ]; then
    mkdir -p apps/web/crates/gramax-wasm/dist
    bun run --cwd apps/web build:wasm
fi

if [ "$COMPILE_NODE" = true ]; then
    bun run --cwd apps/docportal/crates/gramax-core-native build
fi

echo "Compiling schemes"

#!/usr/bin/env sh
set -eu

dest="${1:-${LDAI_RUNTIME_FILE:?LDAI_RUNTIME_FILE is not set}}"
[ -s "$dest" ] && exit 0

mirror="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}"
mirror="${mirror:-https://github.com}"
mkdir -p "$(dirname "$dest")"
curl -fsSL --connect-timeout 10 --max-time 120 -o "$dest" \
  "${mirror}/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64"
chmod +x "$dest"
echo "type2-runtime fetched to $dest"

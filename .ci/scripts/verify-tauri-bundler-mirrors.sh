#!/usr/bin/env sh
set -eu

template="${TAURI_BUNDLER_TOOLS_GITHUB_MIRROR_TEMPLATE:?TAURI_BUNDLER_TOOLS_GITHUB_MIRROR_TEMPLATE is not set}"
echo "template=${template}"

status=0
while read -r owner repo version asset; do
  url=$(printf '%s' "$template" | sed -e "s#<owner>#${owner}#" -e "s#<repo>#${repo}#" -e "s#<version>#${version}#" -e "s#<asset>#${asset}#")
  if curl -fsSIL --connect-timeout 10 --max-time 120 -o /dev/null "$url"; then
    echo "OK: $url"
  else
    echo "FAIL: $url"
    status=1
  fi
done <<ASSETS
tauri-apps binary-releases apprun-old AppRun-x86_64
tauri-apps binary-releases linuxdeploy-07333c6 linuxdeploy-x86_64.AppImage
linuxdeploy linuxdeploy-plugin-appimage continuous linuxdeploy-plugin-appimage-x86_64.AppImage
AppImage type2-runtime continuous runtime-x86_64
ASSETS
exit "$status"

#!/bin/sh
set -eu

real="${APT_REAL_GET:-/usr/bin/apt-get}"
etc="${APT_ETC_DIR:-/etc/apt}"

if [ -z "${NEXUS_APT_MIRROR:-}" ]; then
	exec "$real" "$@"
fi

base="${NEXUS_APT_MIRROR%/}"
raw="$(printf '%s' "$base" | sed 's#^http://#https://#')"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

rewrite() {
	sed -E \
		-e "s#https?://(deb|security)\.debian\.org/debian-security#${base}/apt-debian-security#g" \
		-e "s#https?://deb\.debian\.org/debian#${base}/apt-debian#g" \
		-e "s#https?://(archive|security)\.ubuntu\.com/ubuntu#${base}/apt-ubuntu#g" \
		-e "s#https?://download\.docker\.com/linux/ubuntu#${base}/apt-docker#g" \
		-e "s#https?://deb\.nodesource\.com#${raw}/raw-nodesource#g" \
		-e "s#https?://packages\.buildkite\.com/helm-linux/helm-debian#${raw}/raw-helm#g" \
		"$1" > "$2"
}

mkdir "$work/sources.list.d"
if [ -f "$etc/sources.list" ]; then
	rewrite "$etc/sources.list" "$work/sources.list"
else
	: > "$work/sources.list"
fi
for f in "$etc"/sources.list.d/*; do
	[ -f "$f" ] || continue
	rewrite "$f" "$work/sources.list.d/${f##*/}"
done

"$real" -o "Dir::Etc::SourceList=$work/sources.list" -o "Dir::Etc::SourceParts=$work/sources.list.d" "$@"

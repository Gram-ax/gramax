#!/bin/bash
# Install bun with retries (network to GitHub from CI can be flaky).
set -euo pipefail

MAX_ATTEMPTS="${BUN_INSTALL_MAX_ATTEMPTS:-5}"
BUN_VERSION="${1:-}"

install_from_nexus() {
	local arch libc="" variant="" release asset tmp
	case "$(uname -m)" in
		x86_64) arch="x64"; variant="-baseline" ;;
		aarch64 | arm64) arch="aarch64" ;;
		*) return 1 ;;
	esac
	if [[ -f /etc/alpine-release ]]; then
		libc="-musl"
	fi
	if [[ -n "$BUN_VERSION" ]]; then
		release="releases/download/$BUN_VERSION"
	else
		release="releases/latest/download"
	fi
	asset="bun-linux-${arch}${libc}${variant}"
	tmp="$(mktemp -d)"
	curl -fsSL -o "$tmp/bun.zip" "${NEXUS_REPOSITORY%/}/raw-github/oven-sh/bun/$release/$asset.zip" &&
		unzip -q -o "$tmp/bun.zip" -d "$tmp" &&
		mkdir -p "${BUN_INSTALL:-$HOME/.bun}/bin" &&
		mv "$tmp/$asset/bun" "${BUN_INSTALL:-$HOME/.bun}/bin/bun" &&
		chmod +x "${BUN_INSTALL:-$HOME/.bun}/bin/bun"
	local rc=$?
	rm -rf "$tmp"
	return "$rc"
}

install_once() {
	if [[ -n "${NEXUS_REPOSITORY:-}" ]]; then
		install_from_nexus
	elif [[ -n "$BUN_VERSION" ]]; then
		curl -fsSL https://bun.com/install | bash -s "$BUN_VERSION"
	else
		curl -fsSL https://bun.com/install | bash
	fi
}

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
	if install_once; then
		export BUN_INSTALL="${BUN_INSTALL:-$HOME/.bun}"
		export PATH="$BUN_INSTALL/bin:$PATH"
		bun --version
		return 0
	fi
	echo "bun install failed (attempt ${attempt}/${MAX_ATTEMPTS})" >&2
	if [[ "$attempt" -lt "$MAX_ATTEMPTS" ]]; then
		sleep $((attempt * 2))
	fi
done

echo "bun install failed after ${MAX_ATTEMPTS} attempts" >&2
exit 1

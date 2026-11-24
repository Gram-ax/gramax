#!/bin/bash
# Takes the web `toHaveScreenshot` baselines in the CI image, where the comparison runs.
#
#   bun run --cwd e2e-pw web:snapshots -- tests/editor/content-block/block-spacing.spec.ts
#
# A baseline taken on macOS or Windows never matches CI (different fonts), so the update runs in the
# same image as web-e2e-pw: it serves the app already built by `bun run web:build` and runs
# `playwright test --project web --update-snapshots=changed <args>`; only the snapshots of the specs
# named in <args> change.
#
# The baselines live in Git LFS (e2e-pw/.gitattributes): without git-lfs the checkout holds pointer
# files instead of pictures, every comparison fails on them, and `git add` would commit the new ones
# as plain blobs.
#
# The image is amd64. On Apple silicon turn on Docker Desktop → Settings → General → "Use Rosetta for
# x86_64/amd64 emulation": under the default qemu emulation Chromium's GPU process cannot start and
# the browser exits before the first test.
#
# Variables:
#   USE_IMAGE_TAG   image tag (default latest-dev, the one MRs into develop run on).
set -euo pipefail

E2E_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ROOT="$(cd "$E2E_DIR/.." && pwd)"
IMAGE="gitlab.ics-it.ru:4567/ics/doc-reader/playwright:${USE_IMAGE_TAG:-latest-dev}"

if [ ! -f "$ROOT/apps/web/dist/index.html" ]; then
	echo "no web build in apps/web/dist: run \`bun run --cwd e2e-pw web:build\` first" >&2
	exit 1
fi

# Mounted at their own paths: in a worktree node_modules is a link into the main checkout, and the
# .git file points at the main repository; both resolve inside the container only at the same path.
NODE_MODULES="$(cd "$ROOT/node_modules" && pwd -P)"
GIT_COMMON_DIR="$(git -C "$ROOT" rev-parse --path-format=absolute --git-common-dir)"

exec docker run --rm --platform linux/amd64 \
	-v "$ROOT:$ROOT" \
	-v "$NODE_MODULES:$NODE_MODULES:ro" \
	-v "$GIT_COMMON_DIR:$GIT_COMMON_DIR:ro" \
	-w "$E2E_DIR" \
	-e PLAYWRIGHT_CI=true \
	-e PLAYWRIGHT_WORKERS=2 \
	-e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=safe.directory -e GIT_CONFIG_VALUE_0='*' \
	"$IMAGE" \
	bash -c '
		bun run web:start >/tmp/web-start.log 2>&1 &
		for _ in $(seq 1 60); do curl -sf -o /dev/null http://127.0.0.1:6001/ && break; sleep 1; done
		curl -sf -o /dev/null http://127.0.0.1:6001/ || { cat /tmp/web-start.log >&2; exit 1; }
		bun x playwright test --project web --update-snapshots=changed "$@"
	' web-snapshots "$@"

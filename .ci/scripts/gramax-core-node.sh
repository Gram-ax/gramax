#!/bin/bash
# Puts gramax-core.node in place without the 2-minute napi build when the Rust sources have not changed:
# the module is kept in the project's generic package registry, keyed by everything that goes into it.
# Only develop and release/* upload. The registry does not delete by age, and an MR would add 11 MB for every
# push that touches Rust.
set -euo pipefail

dir=apps/docportal/crates/gramax-core-native
key=$( { git ls-files -s crates apps/docportal/crates Cargo.toml Cargo.lock .cargo/config.toml; rustc -V; } | sha256sum | cut -c1-16 )
url="$CI_API_V4_URL/projects/$CI_PROJECT_ID/packages/generic/gramax-core-node/$key/gramax-core.node"

# The key has no image in it, and the CLI build tests skip themselves when the module does not load.
loads() { node -e "require('./$dir/gramax-core.node')"; }

# --retry 0: the image's .curlrc retries every error, and a 404 here only means "not built yet".
if curl -fsS --retry 0 -H "JOB-TOKEN: $CI_JOB_TOKEN" -o "$dir/gramax-core.node" "$url" && loads; then
	echo "gramax-core.node $key: from the package registry"
	exit 0
fi

echo "gramax-core.node $key: not in the package registry or does not load, building"
bun run --cwd "$dir" build
loads
if [[ "${CI_COMMIT_BRANCH:-}" =~ ^(develop|release/.*)$ ]]; then
	curl -fsS -H "JOB-TOKEN: $CI_JOB_TOKEN" --upload-file "$dir/gramax-core.node" "$url" >/dev/null \
		|| echo "gramax-core.node $key: upload failed, the next pipeline builds it again" >&2
fi

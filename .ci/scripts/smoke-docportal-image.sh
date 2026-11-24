#!/bin/sh
# Starts the freshly built docportal image and checks that it answers: the checks the e2e cannot make, as it runs the
# portal on the runner and not in the image (system libraries, the entrypoint, the baked-in environment).
# Usage: smoke-docportal-image.sh <image>
set -eu

image="$1"
name="smoke-docportal-$$"
port=8080

docker run -d --name "$name" -e PORT="$port" -e COOKIE_SECRET="$(od -An -tx1 -N32 /dev/urandom | tr -d " \n")" "$image" >/dev/null
trap 'docker logs "$name" 2>&1 | tail -40; docker rm -f "$name" >/dev/null 2>&1' EXIT

# `bun` is in the image, curl is not.
get() {
  docker exec "$name" bun -e "const r = await fetch('http://127.0.0.1:$port$1'); process.exit(r.status === $2 ? 0 : 1)"
}

attempt=0
until get /health/liveness 200 >/dev/null 2>&1; do
  attempt=$((attempt + 1))
  if [ "$attempt" -ge 60 ]; then
    echo "The portal in $image did not answer /health/liveness in 120 s" >&2
    exit 1
  fi
  sleep 2
done

# `msgpackr` falls back to a slower JS decoder without a word when its native module is missing: it shows only as a
# file the process has mapped.
docker exec "$name" sh -c 'cat /proc/[0-9]*/maps' | grep -q 'dist/node_modules/@msgpackr-extract/' \
  || { echo "The portal in $image did not load the native msgpackr-extract from dist/node_modules" >&2; exit 1; }

get / 200 || { echo "The portal in $image answers /health/liveness but not /" >&2; exit 1; }
echo "$image: /health/liveness and / answer 200, msgpackr-extract is loaded"

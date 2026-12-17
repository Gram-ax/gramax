ARG CI_REGISTRY_IMAGE
ARG NEXUS_DOCKERHUB
ARG NEXUS_REPOSITORY
ARG USE_IMAGE_TAG="latest-dev"

FROM --platform=$BUILDPLATFORM ${CI_REGISTRY_IMAGE}/base-image:${USE_IMAGE_TAG:-latest-dev} AS deps

ARG NEXUS_REPOSITORY

WORKDIR /app

COPY . .
# Prefers the ics/cargo-mirrors copies of the cargo git dependencies when .ci/scripts is present, and prepares an apt-get wrapper for the runtime stage.
RUN if [ -f .ci/scripts/git-mirror-fallback.sh ]; then install -m 755 .ci/scripts/git-mirror-fallback.sh /usr/local/bin/git; fi && \
    if [ -f .ci/scripts/apt-get-mirror.sh ]; then \
      install -m 755 .ci/scripts/apt-get-mirror.sh /tmp/apt-get-mirror.sh; \
    else \
      printf '#!/bin/sh\nexec /usr/bin/apt-get "$@"\n' > /tmp/apt-get-mirror.sh && chmod 755 /tmp/apt-get-mirror.sh; \
    fi

RUN rm -rf services

ARG BUGSNAG_API_KEY
ARG UPLOAD_SOURCE_MAPS_TO_BUGSNAG=false
ARG PRODUCTION
ARG BRANCH
ARG CI_COMMIT_BRANCH
ARG ISSUE_TRACKER_URL

ENV NODE_OPTIONS=--max_old_space_size=8192 \
    BUGSNAG_API_KEY=${BUGSNAG_API_KEY} \
    UPLOAD_SOURCE_MAPS_TO_BUGSNAG=${UPLOAD_SOURCE_MAPS_TO_BUGSNAG:-false} \
    BRANCH=${BRANCH} \
    PRODUCTION=${PRODUCTION} \
    ISSUE_TRACKER_URL=${ISSUE_TRACKER_URL}

ENV CARGO_NET_GIT_FETCH_WITH_CLI=true

SHELL ["/bin/bash", "-o", "pipefail", "-c"]

# npmrc routes npm through Nexus, github-token lets cargo fetch the GitHub git dependencies authenticated.
# cargo-nexus-crates.sh points crates.io at Nexus (raw-crates-io → raw-crates-static).
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc \
    --mount=type=secret,id=github-token \
    --mount=type=secret,id=ci-job-token \
    export CI_JOB_TOKEN="$(cat /run/secrets/ci-job-token 2>/dev/null || true)" && \
    if [ -f .ci/scripts/cargo-nexus-crates.sh ]; then . ./.ci/scripts/cargo-nexus-crates.sh; fi && \
    if [ -s /run/secrets/github-token ]; then git config --global credential."https://github.com".helper '!f() { echo username=x-access-token; echo "password=$(cat /run/secrets/github-token)"; }; f'; fi && \
    ./install-deps.sh --ci --node && \
    npm --prefix apps/docportal run build && \
    rm -rf .git target .npm ~/.gitconfig

FROM --platform=$TARGETPLATFORM ${NEXUS_DOCKERHUB}/oven/bun:1.4.4 AS run

ARG NEXUS_APT_MIRROR
COPY --from=deps /tmp/apt-get-mirror.sh /usr/local/bin/apt-get

RUN apt-get update && apt-get upgrade -y && \
    apt-get install -y --no-install-recommends bash fontconfig ca-certificates && \
    apt-get clean && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# ARGs are scoped to the stage that declares them: without these the ENV below bakes in empty values.
ARG BRANCH \
    BASE_PATH \
    PRODUCTION \
    BUGSNAG_API_KEY \
    SHARE_ACCESS_TOKEN

# MALLOC_ARENA_MAX: native git code allocates from glibc on many pool threads, each with an arena of its own; with two, memory no longer grows on every auto-pull cycle.
# BUN_GC_TIMER_DISABLE: Bun repeats a collection while the heap size keeps changing, and a full one changes it. JSC's own triggers stay.
ENV PORT=80 \
    MALLOC_ARENA_MAX=2 \
    BUN_GC_TIMER_DISABLE=1 \
    ROOT_PATH=/app/data \
    BRANCH=${BRANCH} \
    BASE_PATH=${BASE_PATH} \
    PRODUCTION=${PRODUCTION} \
    BUGSNAG_API_KEY=${BUGSNAG_API_KEY} \
    SHARE_ACCESS_TOKEN=${SHARE_ACCESS_TOKEN} \
    AUTO_PULL_TOKEN="" \
    AUTO_PULL_USERNAME="" \
    AUTO_PULL_INTERVAL=180 


# `dist` is the whole portal: `build/server.ts` puts into it what the server opens at run time and cannot bundle
# (native modules, the pdf.js worker), and the stylesheets are inside the bundle. The repository's node_modules
# (1.2 GB of dev tools and the other apps) stays in the build stage. The e2e starts the portal from a copy of
# `dist` and `package.json` alone, so a file the build forgot fails there, before it fails in this image.
COPY --from=deps /app/apps/docportal/dist ./apps/docportal/dist
COPY --from=deps /app/apps/docportal/package.json ./apps/docportal/package.json
COPY --from=deps /app/scripts/logToFile ./scripts/logToFile

# RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app app && \
#     mkdir -p /app/config /app/certs && \
#     chown -R app:app /app

# USER 10001:10001

WORKDIR /app/apps/docportal

# LOG_FILE_PATH set → stdout/stderr are also written to a rotated file, see scripts/logToFile
ENTRYPOINT ["/app/scripts/logToFile/with-log-file.sh", "bun", "run", "start"]

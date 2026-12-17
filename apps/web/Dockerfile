ARG CI_REGISTRY_IMAGE
ARG USE_IMAGE_TAG="latest-dev"

FROM --platform=$BUILDPLATFORM ${CI_REGISTRY_IMAGE}/base-image:${USE_IMAGE_TAG:-latest-dev} AS deps

ARG NEXUS_REPOSITORY

WORKDIR /src

COPY . .

RUN rm -rf services

RUN --mount=type=secret,id=npmrc,target=/root/.npmrc ./install-deps.sh --ci

ARG BUGSNAG_API_KEY
ARG PRODUCTION
ARG BRANCH
ARG CI_COMMIT_BRANCH
ARG ISSUE_TRACKER_URL

ENV NODE_OPTIONS=--max_old_space_size=8192 \
    BUGSNAG_API_KEY=${BUGSNAG_API_KEY} \
    BRANCH=${BRANCH} \
    PRODUCTION=${PRODUCTION} \
    ISSUE_TRACKER_URL=${ISSUE_TRACKER_URL} \
    PRECOMPRESS_QUALITY=11

RUN [ "npm", "--prefix", "apps/web", "run", "build" ]

FROM ${CI_REGISTRY_IMAGE}/spa:${USE_IMAGE_TAG:-latest-dev} AS run

WORKDIR /app

ARG NEXUS_APT_MIRROR

RUN apt-get update && apt-get upgrade -y && \
	rm -rf /var/lib/apt/lists/*

ENV PORT=80

COPY --from=deps /src/apps/web/dist .

RUN groupadd --system --gid 10001 app && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app && \
    chown -R 10001:10001 /app

USER 10001:10001

CMD spa "-p" $PORT static -d "/app" -f "index.html"

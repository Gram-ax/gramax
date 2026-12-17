ARG CI_REGISTRY_IMAGE
ARG USE_IMAGE_TAG="latest-dev"

FROM --platform=$BUILDPLATFORM ${CI_REGISTRY_IMAGE}/base-image:${USE_IMAGE_TAG:-latest-dev} AS deps

WORKDIR /src

RUN [ "apt-get", "install", "-y", "--no-install-recommends", "git", "bash" ]

COPY . .

RUN rm -rf services

RUN ["./install-deps.sh", "--ci"]

ENV NODE_OPTIONS=--max_old_space_size=8192

RUN [ "npm", "--prefix", "apps/cli", "run", "build" ]

WORKDIR /src/apps/cli/dist

RUN echo "//registry.npmjs.org/:_authToken=${NPM_PUBLISH_TOKEN}" > ~/.npmrc

RUN ["npm", "publish"]

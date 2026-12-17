ARG NEXUS_DOCKERHUB

FROM ${NEXUS_DOCKERHUB}/rust:1.91-slim-bookworm AS build

WORKDIR /src

COPY . .

ARG NEXUS_APT_MIRROR
ARG NEXUS_REPOSITORY
RUN if [ -f .ci/scripts/apt-get-mirror.sh ]; then \
		install -m 755 .ci/scripts/apt-get-mirror.sh /usr/local/bin/apt-get; \
	else \
		printf '#!/bin/sh\nexec /usr/bin/apt-get "$@"\n' > /usr/local/bin/apt-get && chmod 755 /usr/local/bin/apt-get; \
	fi

RUN apt-get update && apt-get install -y --no-install-recommends \
	ca-certificates \
	curl \
	git \
	unzip \
	&& rm -rf /var/lib/apt/lists/*

RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	mkdir -p /root/.bun/bin && \
	curl --retry 3 --retry-delay 5 -fsSL -o /tmp/bun.zip "${GITHUB_MIRROR}/oven-sh/bun/releases/latest/download/bun-linux-x64-baseline.zip" && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract

ENV PATH="/root/.bun/bin:$PATH"

RUN if [ -f .ci/scripts/cargo-nexus-crates.sh ]; then . ./.ci/scripts/cargo-nexus-crates.sh; fi && cargo install --path crates/spa

FROM ${NEXUS_DOCKERHUB}/oven/bun:debian AS run

ARG NEXUS_APT_MIRROR
COPY --from=build /usr/local/bin/apt-get /usr/local/bin/apt-get

RUN apt-get update && apt-get upgrade -y && apt-get install -y --no-install-recommends \
	curl \
	unzip \
	git \
	&& rm -rf /var/lib/apt/lists/*

STOPSIGNAL SIGTERM

COPY --from=build /usr/local/cargo/bin/spa /usr/bin/spa

ARG BRANCH
ARG USE_IMAGE_TAG="latest-dev"
ARG NEXUS_MCR
ARG NEXUS_DOCKERHUB

FROM gitlab.ics-it.ru:4567/ics/doc-reader/spa:${USE_IMAGE_TAG:-latest-dev} AS spa

FROM ${NEXUS_DOCKERHUB}/caddy:2.11.4 AS caddy

FROM ${NEXUS_MCR}/playwright:v1.57.0-noble

ENV DEBIAN_FRONTEND=noninteractive

ARG NEXUS_APT_MIRROR
COPY --chmod=755 .ci/scripts/apt-get-mirror.sh /usr/local/bin/apt-get

RUN printf 'retry = 3\nretry-delay = 2\nretry-connrefused\nretry-all-errors\n' > /root/.curlrc \
	&& printf 'Acquire::Retries "3";\n' > /etc/apt/apt.conf.d/80-retries

RUN apt-get update && \
	apt-get install -y --no-install-recommends \
		curl \
		git \
		unzip \
		ca-certificates \
		gnupg \
		pkg-config \
		build-essential \
		python3 \
		libpixman-1-dev \
		libcairo2-dev \
		libpango1.0-dev \
		libjpeg-dev \
		libgif-dev \
		librsvg2-dev \
		libkrb5-dev && \
	rm -rf /var/lib/apt/lists/*

# mc нужен MR-стендам (.ci/stands.yml). Берётся из raw-прокси Nexus на dl.min.io:
# из кэша отдаётся за секунды, а не качается из интернета в каждой джобе.
# Версия закреплена: прокси иначе кэширует «последнюю», и сборки расходятся.
ARG NEXUS_REPOSITORY=https://nexus.ics-it.ru/repository
ARG MC_VERSION=RELEASE.2026-09-19T15-24-59Z
ARG MC_SHA256=83938eded435e7c28c397ece1dc590b2a79626dd9354aae2107060fec559ae2b

RUN curl -fsSL --connect-timeout 10 --max-time 300 \
		-o /usr/local/bin/mc "${NEXUS_REPOSITORY}/raw-minio/aistor/mc/release/linux-amd64/archive/mc.${MC_VERSION}" && \
	echo "${MC_SHA256}  /usr/local/bin/mc" | sha256sum -c - && \
	chmod +x /usr/local/bin/mc && \
	mc --version

# Node 24 — для всех джоб. Node 20 только скачана, не активна: на ней static-e2e-pw запускает CLI
# (`n --offline exec 20`), так как пользователи вызывают gramax-cli через npx на своей Node.
RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	GITHUB_RAW_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-githubusercontent}" && \
	GITHUB_RAW_MIRROR="${GITHUB_RAW_MIRROR:-https://raw.githubusercontent.com}" && \
	RUST_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-rust-static}" && \
	RUST_MIRROR="${RUST_MIRROR:-https://static.rust-lang.org}" && \
	NODE_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-nodejs}" && \
	NODE_MIRROR="${NODE_MIRROR:-https://nodejs.org/dist}" && \
	mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip "${GITHUB_MIRROR}/oven-sh/bun/releases/download/bun-v1.3.13/bun-linux-x64-baseline.zip" && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	curl --proto '=https' --tlsv1.2 -sSf "${RUST_MIRROR}/rustup/rustup-init.sh" | \
		RUSTUP_DIST_SERVER="${RUST_MIRROR}" RUSTUP_UPDATE_ROOT="${RUST_MIRROR}/rustup" sh -s -- -y && \
	curl -fsSL -o /usr/local/bin/n "${GITHUB_RAW_MIRROR}/tj/n/master/bin/n" && \
	chmod +x /usr/local/bin/n && \
	N_NODE_MIRROR="${NODE_MIRROR}" n download 20 && \
	N_NODE_MIRROR="${NODE_MIRROR}" n install 24

ENV PATH="/root/.bun/bin:/root/.cargo/bin:${PATH}"

RUN pkg-config --exists pixman-1 && \
	pkg-config --exists cairo && \
	pkg-config --exists pango && \
	test -f /usr/include/gssapi/gssapi.h

RUN DOCKER_APT_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/apt-docker}" && \
	DOCKER_APT_MIRROR="${DOCKER_APT_MIRROR:-https://download.docker.com/linux/ubuntu}" && \
	mkdir -p /etc/apt/keyrings && \
	curl -fsSL "${DOCKER_APT_MIRROR}/gpg" -o /etc/apt/keyrings/docker.asc && \
	chmod a+r /etc/apt/keyrings/docker.asc && \
	echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
	$(. /etc/os-release && echo "${UBUNTU_CODENAME:-$VERSION_CODENAME}") stable" > /etc/apt/sources.list.d/docker.list && \
	apt-get update && \
	apt-get install -y --no-install-recommends \
		docker-ce-cli \
		docker-compose-plugin && \
	rm -rf /var/lib/apt/lists/*

COPY --from=spa /usr/bin/spa /usr/bin/spa
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy

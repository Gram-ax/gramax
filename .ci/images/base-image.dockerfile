ARG NEXUS_DOCKERHUB

FROM ${NEXUS_DOCKERHUB}/rust:1.91-bookworm

ENV PATH="/root/.cargo/bin:/usr/local/bin:/root/.bun/bin:${PATH}"

ARG NEXUS_APT_MIRROR
ARG NEXUS_REPOSITORY
COPY --chmod=755 .ci/scripts/apt-get-mirror.sh /usr/local/bin/apt-get

RUN printf 'retry = 3\nretry-delay = 2\nretry-connrefused\nretry-all-errors\n' > /root/.curlrc \
	&& printf 'Acquire::Retries "3";\n' > /etc/apt/apt.conf.d/80-retries

RUN apt-get update && \
	apt-get upgrade -y && \
	apt-get install -y --no-install-recommends \
	git \
	curl \
	make \
	cmake \
	unzip \
	pkg-config \
	build-essential \
	fontconfig \
	imagemagick \
	libfontconfig1 \
	python3 \
	caddy && \
	apt-get clean && \
	rm -rf /var/lib/apt/lists/*

RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip "${GITHUB_MIRROR}/oven-sh/bun/releases/download/bun-v1.3.13/bun-linux-x64-baseline.zip" && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	bun --version

RUN GITHUB_RAW_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-githubusercontent}" && \
	GITHUB_RAW_MIRROR="${GITHUB_RAW_MIRROR:-https://raw.githubusercontent.com}" && \
	export N_NODE_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-nodejs}" && \
	export N_NODE_MIRROR="${N_NODE_MIRROR:-https://nodejs.org/dist}" && \
	curl -fsSL -o /usr/local/bin/n "${GITHUB_RAW_MIRROR}/tj/n/master/bin/n" && \
	chmod +x /usr/local/bin/n && \
	n install 24

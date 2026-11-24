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

RUN mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.3.13/bun-linux-x64-baseline.zip && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y && \
	curl -fsSL -o /usr/local/bin/n https://raw.githubusercontent.com/tj/n/master/bin/n && \
	chmod +x /usr/local/bin/n && \
	n install 20 && \
	n use 20

ENV PATH="/root/.bun/bin:/root/.cargo/bin:${PATH}"

RUN pkg-config --exists pixman-1 && \
	pkg-config --exists cairo && \
	pkg-config --exists pango && \
	test -f /usr/include/gssapi/gssapi.h

RUN mkdir -p /etc/apt/keyrings && \
	curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc && \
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

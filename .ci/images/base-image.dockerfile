ARG NEXUS_DOCKERHUB

FROM ${NEXUS_DOCKERHUB}/rust:1.91-bookworm

ENV PATH="/root/.cargo/bin:/usr/local/bin:/root/.bun/bin:${PATH}"

ARG NEXUS_APT_MIRROR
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

RUN mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip https://github.com/oven-sh/bun/releases/download/bun-v1.3.13/bun-linux-x64-baseline.zip && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	bun --version

RUN curl -fsSL -o /usr/local/bin/n https://raw.githubusercontent.com/tj/n/master/bin/n && \
	chmod +x /usr/local/bin/n && \
	n install stable && \
	n install 23 && \
	n install 20

ARG NEXUS_DOCKERHUB

FROM ${NEXUS_DOCKERHUB}/docker:29.4.1-dind

ARG NEXUS_REPOSITORY
ARG TRIVY_VERSION=0.75.0

RUN printf 'retry = 3\nretry-delay = 2\nretry-connrefused\nretry-all-errors\n' > /root/.curlrc

RUN ALPINE_BRANCH="v$(cut -d. -f1,2 /etc/alpine-release)" && \
	ALPINE_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-alpine}" && \
	ALPINE_MIRROR="${ALPINE_MIRROR:-https://mirror.yandex.ru/mirrors/alpine}" && \
	echo "${ALPINE_MIRROR}/${ALPINE_BRANCH}/main"      >  /etc/apk/repositories && \
	echo "${ALPINE_MIRROR}/${ALPINE_BRANCH}/community" >> /etc/apk/repositories && \
	apk add --no-cache git curl bash libstdc++ libgcc gcompat jq cosign ca-certificates && \
	update-ca-certificates

RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	curl -fsSL -o /tmp/trivy.tar.gz "${GITHUB_MIRROR}/aquasecurity/trivy/releases/download/v${TRIVY_VERSION}/trivy_${TRIVY_VERSION}_Linux-64bit.tar.gz" && \
	tar -xzf /tmp/trivy.tar.gz -C /usr/local/bin trivy && \
	rm -f /tmp/trivy.tar.gz && \
	trivy --version

ENV PATH="/root/.bun/bin:${PATH}"

RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip "${GITHUB_MIRROR}/oven-sh/bun/releases/latest/download/bun-linux-x64-musl-baseline.zip" && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-musl-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	bun --version

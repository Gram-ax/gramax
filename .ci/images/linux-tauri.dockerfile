ARG NEXUS_DOCKERHUB

FROM ${NEXUS_DOCKERHUB}/ubuntu:jammy

ARG NEXUS_APT_MIRROR
ARG NEXUS_REPOSITORY
COPY --chmod=755 .ci/scripts/apt-get-mirror.sh /usr/local/bin/apt-get

RUN printf 'retry = 3\nretry-delay = 2\nretry-connrefused\nretry-all-errors\n' > /root/.curlrc \
	&& printf 'Acquire::Retries "3";\n' > /etc/apt/apt.conf.d/80-retries

# dpkg-dev: the gtk plugin tauri-bundler embeds for linuxdeploy calls dpkg-architecture on Debian and Ubuntu.
RUN  apt-get update && apt-get install -y \
	dpkg-dev \
	wget \
	git \
	unzip \
	llvm \
	curl \
	cmake \
	libharfbuzz-dev \
	libfribidi-dev \
	libpango1.0-dev \
	librsvg2-dev \
	libgtk-3-dev \
	libsoup-3.0-dev \
	libappindicator3-dev \
	libwebkit2gtk-4.1-dev \
	libjavascriptcoregtk-4.1-dev \
	patchelf \
	xdg-utils \
	libatk1.0-dev \
	file \
	imagemagick \
	coreutils

RUN ln -sf $(which convert) /usr/bin/magick

RUN RUST_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-rust-static}" && \
	RUST_MIRROR="${RUST_MIRROR:-https://static.rust-lang.org}" && \
	curl "${RUST_MIRROR}/rustup/rustup-init.sh" -sSf > /tmp/rustup-init.sh && \
	chmod +x /tmp/rustup-init.sh && \
	RUSTUP_DIST_SERVER="${RUST_MIRROR}" RUSTUP_UPDATE_ROOT="${RUST_MIRROR}/rustup" sh /tmp/rustup-init.sh -y && \
	rm -rf /tmp/rustup-init.sh

ARG BUN_VERSION=bun-v1.3.14

RUN GITHUB_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-github}" && \
	GITHUB_MIRROR="${GITHUB_MIRROR:-https://github.com}" && \
	GITHUB_RAW_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-githubusercontent}" && \
	GITHUB_RAW_MIRROR="${GITHUB_RAW_MIRROR:-https://raw.githubusercontent.com}" && \
	NODE_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-nodejs}" && \
	NODE_MIRROR="${NODE_MIRROR:-https://nodejs.org/dist}" && \
	mkdir -p /root/.bun/bin && \
	curl -fsSL -o /tmp/bun.zip "${GITHUB_MIRROR}/oven-sh/bun/releases/download/${BUN_VERSION}/bun-linux-x64-baseline.zip" && \
	unzip -q -o /tmp/bun.zip -d /tmp/bun-extract && \
	mv /tmp/bun-extract/bun-linux-x64-baseline/bun /root/.bun/bin/bun && \
	chmod +x /root/.bun/bin/bun && \
	rm -rf /tmp/bun.zip /tmp/bun-extract && \
	curl -fsSL "${GITHUB_RAW_MIRROR}/tj/n/master/bin/n" | N_NODE_MIRROR="${NODE_MIRROR}" bash -s v24


ENV PATH="/root/.bun/bin:/root/.cargo/bin:${PATH}"

RUN RUST_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-rust-static}" && \
	RUSTUP_DIST_SERVER="${RUST_MIRROR:-https://static.rust-lang.org}" rustup target add x86_64-unknown-linux-gnu

# type2-runtime for linuxdeploy-plugin-appimage (otherwise appimagetool hits GitHub at bundle time).
COPY --chmod=755 .ci/scripts/fetch-appimage-runtime.sh /tmp/fetch-appimage-runtime.sh
RUN /tmp/fetch-appimage-runtime.sh /opt/appimage/runtime-x86_64 && rm /tmp/fetch-appimage-runtime.sh

ENV LDAI_RUNTIME_FILE=/opt/appimage/runtime-x86_64 \
	APPIMAGETOOL_RUNTIME_FILE=/opt/appimage/runtime-x86_64 \
	TAURI_BUNDLER_TOOLS_GITHUB_MIRROR_TEMPLATE=https://nexus.ics-it.ru/repository/raw-github/<owner>/<repo>/releases/download/<version>/<asset>

COPY --chmod=755 .ci/scripts/cargo-nexus-crates.sh /tmp/cargo-nexus-crates.sh
RUN . /tmp/cargo-nexus-crates.sh && cargo install tauri-cli && rm -f /tmp/cargo-nexus-crates.sh

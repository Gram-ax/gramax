ARG NEXUS_DOCKERHUB
FROM ${NEXUS_DOCKERHUB}/rust:1.91-slim-bookworm

SHELL ["/bin/bash","-euo","pipefail","-c"]

ARG TARGETARCH
ARG KUBECTL_VERSION="v1.33.0"
# dl.min.io/client/mc отдаёт 410: community-сборки mc больше нет, только aistor.
ARG NEXUS_REPOSITORY=https://nexus.ics-it.ru/repository
ARG MC_VERSION=RELEASE.2026-09-19T15-24-59Z
ARG MC_SHA256=83938eded435e7c28c397ece1dc590b2a79626dd9354aae2107060fec559ae2b

ARG NEXUS_APT_MIRROR
COPY --chmod=755 .ci/scripts/apt-get-mirror.sh /usr/local/bin/apt-get

RUN printf 'retry = 3\nretry-delay = 2\nretry-connrefused\nretry-all-errors\n' > /root/.curlrc \
 && printf 'Acquire::Retries "3";\n' > /etc/apt/apt.conf.d/80-retries

RUN HELM_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-helm}" \
 && HELM_MIRROR="${HELM_MIRROR:-https://packages.buildkite.com/helm-linux/helm-debian}" \
 && K8S_MIRROR="${NEXUS_REPOSITORY:+$NEXUS_REPOSITORY/raw-k8s}" \
 && K8S_MIRROR="${K8S_MIRROR:-https://dl.k8s.io}" \
 && apt-get update && apt-get install -y --no-install-recommends \
      bash curl ca-certificates gettext jq coreutils gpg apt-transport-https \
 && update-ca-certificates \
 && curl --retry 3 --retry-delay 5 -fsSL "${HELM_MIRROR}/gpgkey" | gpg --dearmor | tee /usr/share/keyrings/helm.gpg > /dev/null \
 && echo "deb [signed-by=/usr/share/keyrings/helm.gpg] https://packages.buildkite.com/helm-linux/helm-debian/any/ any main" | tee /etc/apt/sources.list.d/helm-stable-debian.list \
 && apt-get update && apt-get install -y --no-install-recommends helm \
 && curl --retry 3 --retry-delay 5 -fsSLo /usr/local/bin/kubectl "${K8S_MIRROR}/release/${KUBECTL_VERSION}/bin/linux/amd64/kubectl" \
 && chmod +x /usr/local/bin/kubectl \
 && curl --retry 3 --retry-delay 5 --connect-timeout 10 --max-time 300 -fsSLo /usr/local/bin/mc "${NEXUS_REPOSITORY}/raw-minio/aistor/mc/release/linux-amd64/archive/mc.${MC_VERSION}" \
 && echo "${MC_SHA256}  /usr/local/bin/mc" | sha256sum -c - \
 && chmod +x /usr/local/bin/mc \
 && apt-get clean && rm -rf /var/lib/apt/lists/*

CMD ["/bin/bash"]

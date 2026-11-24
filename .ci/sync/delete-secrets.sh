#!/bin/bash

KEEP_SERVICES=false
DELETE_PLUGINS=false

for arg in "$@"; do
    case "$arg" in
        --keep-services) KEEP_SERVICES=true ;;
        --delete-plugins) DELETE_PLUGINS=true ;;
    esac
done

files_to_delete=(
    "./core/extensions/security/logic/AuthProviders/certificates"
    "./core/extensions/security/logic/AuthProviders/dropbox.ts"
    "./scripts/enterprise"
    "./.ci/**/*.{yml,yaml,sh}"
    "./deploy"
    "./docs"
    "./.gitlab-ci.{yml,yaml}"
    "./examples"
    "./gx"
)

if [ "$KEEP_SERVICES" = false ]; then
    files_to_delete+=("./services")
fi

if [ "$DELETE_PLUGINS" = true ]; then
    files_to_delete+=("./plugins")
fi

# The e2e baseline screenshots live in Git LFS; the mirror has no CI to compare them in.
files_to_delete+=("./e2e-pw/.gitattributes")
files_to_delete+=($(find ./e2e-pw -type d -name '*-snapshots'))

files_to_delete+=($(find . -name '*.npmrc'))
files_to_delete+=($(find . -name '*.pem'))

for file in "${files_to_delete[@]}"; do
    rm -rf "$file"
done

#!/bin/sh
# Docker entrypoint wrapper: runs the command as is, or through logToFile.mjs when LOG_FILE_PATH is set.
[ -z "$LOG_FILE_PATH" ] && exec "$@"

runtime=$(command -v node || command -v bun)
exec "$runtime" "$(dirname "$0")/logToFile.mjs" "$@"

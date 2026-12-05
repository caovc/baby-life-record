#!/usr/bin/env bash
# Deprecated entrypoint: prefer ./scripts/build-tipa-on-mac.sh for TrollStore .tipa
# (no Apple Developer account). This wrapper forwards to the tipa script.
exec "$(dirname "$0")/build-tipa-on-mac.sh" "$@"

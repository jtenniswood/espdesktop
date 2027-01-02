#!/usr/bin/env bash
set -euo pipefail

# Use the Playwright version in this checkout's lockfile. The installer locks
# its cache and skips browser revisions that are already present.
export PLAYWRIGHT_SKIP_BROWSER_GC=1
playwright=(node node_modules/playwright/cli.js)

if [ "${1:-}" = --with-deps ]; then
  shift
  if [ "$(uname -s)" = Linux ] && ! "${playwright[@]}" install-deps --dry-run chromium; then
    "${playwright[@]}" install-deps chromium
  fi
fi

exec "${playwright[@]}" install "$@" chromium

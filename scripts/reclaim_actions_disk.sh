#!/usr/bin/env bash
set -euo pipefail

# Runner work/temp are reclaimed by the runner's cleanup hook. Shared Docker
# state, runner updates and configured package caches are host-owned.
script_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
df -h "${GITHUB_WORKSPACE:-$PWD}" "$HOME"
bash "$script_dir/prune_actions_cache.sh"

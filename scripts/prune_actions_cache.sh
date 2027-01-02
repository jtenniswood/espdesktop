#!/usr/bin/env bash
set -euo pipefail

# npm's configured cache may be shared across repositories. Only maintain the
# private fallback, and coordinate npm installs and cleanup that use it.
python3 - "$@" <<'PY'
import argparse
import fcntl
import os
from pathlib import Path
import stat
import subprocess
import sys
import time

parser = argparse.ArgumentParser()
parser.add_argument("--npm-ci", action="store_true", help="Install dependencies before pruning")
args = parser.parse_args()
configured = os.environ.get("npm_config_cache")
home = Path.home().resolve()
cache = home / ".cache" / "espdesktop-actions" / "npm"
npm = ["npm", "ci", "--prefer-offline"]

# A mount can back ~/.cache; a redirected namespace or cache directory may
# belong to another project, so leave it under its owner's retention policy.
private = cache.resolve() == cache
if configured or not private:
    if args.npm_ci:
        sys.exit(subprocess.call(npm + ["--cache", configured or str(cache)]))
    sys.exit(0)
if not args.npm_ci and not cache.is_dir():
    sys.exit(0)

cache.mkdir(parents=True, exist_ok=True)
with (cache / ".espdesktop.lock").open("a") as lock:
    fcntl.flock(lock, fcntl.LOCK_EX)
    if args.npm_ci:
        status = subprocess.call(npm + ["--cache", str(cache)])
        if status:
            sys.exit(status)

    limit = int(os.environ.get("ESPDESKTOP_NPM_CACHE_MAX_MB", "512")) * 1024 * 1024
    cutoff = time.time() - 7 * 24 * 60 * 60
    size = 0
    candidates = []
    for root, _, names in os.walk(cache):
        for name in names:
            entry = Path(root, name)
            try:
                info = entry.lstat()
            except FileNotFoundError:
                continue
            if not stat.S_ISREG(info.st_mode):
                continue
            size += info.st_size
            relative = entry.relative_to(cache)
            # Preserve npm's indexes and temporary files. Old content is
            # fetched again by npm if a later install needs it.
            if info.st_mtime < cutoff and (
                relative.parts[:2] == ("_cacache", "content-v2")
                or relative.parts[0] == "_logs"
            ):
                candidates.append((info.st_mtime, info.st_size, entry))
    for _, length, entry in sorted(candidates):
        if size <= limit:
            break
        entry.unlink(missing_ok=True)
        size -= length
PY

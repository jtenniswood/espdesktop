#!/usr/bin/env python3
"""Exercise pinned-image reuse and retries without touching a Docker daemon."""
from __future__ import annotations

import os
from pathlib import Path
import subprocess
import tempfile

import yaml

ROOT = Path(__file__).resolve().parents[1]


def check_workflow(workflow_name: str, job_name: str) -> None:
    workflow = yaml.safe_load((ROOT / ".github/workflows" / workflow_name).read_text())
    steps = workflow["jobs"][job_name]["steps"]
    pull = next(step["run"] for step in steps if step.get("name") == "Pull ESPHome image")
    image = "ghcr.io/esphome/esphome:test"
    for cached, failures, expected_pulls in ((True, 0, 0), (False, 0, 1), (False, 1, 2), (False, 2, 2)):
        with tempfile.TemporaryDirectory(prefix="release-docker-retry-") as directory:
            temporary = Path(directory)
            docker = temporary / "docker"
            docker.write_text('''#!/usr/bin/env bash
set -eu
printf '%s\\n' "$*" >> "$RETRY_TEST_LOG"
case "$*" in
  "image inspect ghcr.io/esphome/esphome:test")
    [ "$RETRY_TEST_CACHED" = true ]
    ;;
  "pull ghcr.io/esphome/esphome:test")
    count=0
    if [ -f "$RETRY_TEST_COUNT" ]; then read -r count < "$RETRY_TEST_COUNT"; fi
    count=$((count + 1))
    printf '%s\\n' "$count" > "$RETRY_TEST_COUNT"
    [ "$count" -gt "$RETRY_TEST_FAILURES" ]
    ;;
  *) exit 9 ;;
esac
''')
            docker.chmod(0o755)
            env = dict(os.environ, DOCKER=str(docker), ESPHOME_VERSION="test",
                       GITHUB_ENV=str(temporary / "env"),
                       RETRY_TEST_LOG=str(temporary / "calls"),
                       RETRY_TEST_COUNT=str(temporary / "count"),
                       RETRY_TEST_CACHED=str(cached).lower(),
                       RETRY_TEST_FAILURES=str(failures))
            result = subprocess.run(["bash", "-e", "-o", "pipefail", "-c", pull],
                                    cwd=ROOT, env=env, capture_output=True, text=True)
            calls = (temporary / "calls").read_text().splitlines()
            assert calls == [f"image inspect {image}"] + [f"pull {image}"] * expected_pulls, calls
            assert (result.returncode == 0) == (failures < 2), result.stderr
            published = (temporary / "env").read_text() if (temporary / "env").exists() else ""
            assert (f"ESPHOME_IMAGE={image}\n" in published) == (failures < 2), published


def main() -> None:
    check_workflow("firmware-compile.yml", "compile")
    check_workflow("release.yml", "build-firmware")
    check_workflow("nightly-firmware.yml", "compile")
    print("ESPHome image reuse and retry checks passed (12 cached/pull scenarios).")


if __name__ == "__main__":
    main()

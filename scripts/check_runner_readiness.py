#!/usr/bin/env python3
"""Check the current trusted RUNNER contract, without Docker mutations.

Check the workspace layout, usable disk space, runner configuration and Docker
connectivity. The workflow separately checks that checkout cleans the workspace.
"""
import argparse
import json
import os
from pathlib import Path
import platform
import shutil
import stat
import subprocess
import tempfile


RUNNER01_WORKDIRS = {
    "github-runner-espdesktop-1": Path("/runner-work/espdesktop-1"),
    "github-runner-espdesktop-2": Path("/runner-work/espdesktop-2"),
}
RUNNER02_WORKDIR = Path("/runner-work/work")
RUNNER02_NAMES = {"espdesktop-runner02-a", "espdesktop-runner02-b"}
TRUSTED_JOB_HOOK = "/opt/runner-hooks/trusted-job.sh"
# Keep headroom for a checkout, dependencies and build intermediates.
MIN_FREE_BYTES = 5 * 1024**3


class ReadinessError(RuntimeError):
    pass


def require(condition, message):
    if not condition:
        raise ReadinessError(message)


def command(args):
    # Do not relay arbitrary command output/errors: jobs must not expose secrets.
    result = subprocess.run(args, capture_output=True, text=True, timeout=30, check=False)
    require(result.returncode == 0, "Required read-only command failed: " + args[0])
    return result.stdout.strip()


def is_socket(path):
    try:
        return stat.S_ISSOCK(Path(path).stat().st_mode)
    except OSError:
        return False


def verify_storage(path, runner02):
    rows = json.loads(command(["findmnt", "--json", "--output", "TARGET,FSTYPE",
                              "--target", str(path)]))["filesystems"]
    require(len(rows) == 1, "Expected one filesystem for workspace/temp")
    fs = rows[0]
    if runner02:
        require(fs["target"] == "/runner-work" and fs["fstype"] in {"ext4", "xfs", "btrfs"},
                "Runner02 workspace/temp must use the disk-backed /runner-work volume")
    else:
        require(fs["target"] == "/" and fs["fstype"] == "overlay",
                "Runner01 workspace/temp must use the container filesystem")
    require(shutil.disk_usage(path).free >= MIN_FREE_BYTES,
            "Workspace/temp filesystem needs at least 5 GiB available")


def verify():
    env = os.environ
    require(env.get("GITHUB_REPOSITORY") == "jtenniswood/espdesktop", "Wrong repository")
    runner = env.get("ACTUAL_RUNNER_NAME")
    runner02 = runner in RUNNER02_NAMES
    require(runner02 or runner in RUNNER01_WORKDIRS, "Unknown EspDesktop runner")
    require(env.get("ACTUAL_RUNNER_OS") == platform.system() == "Linux", "Expected Linux")
    require(env.get("ACTUAL_RUNNER_ARCH") == "X64" and platform.machine() == "x86_64", "Expected X64")
    labels = {"espdesktop", "runner"}
    if runner02:
        labels.update({"runner02", runner})
    require(set(env.get("RUNNER_LABELS", "").split(",")) == labels, "Unexpected runner labels")
    require("ACCESS_TOKEN" not in env, "Registration bootstrap token must be absent from jobs")
    if runner02:
        require(env.get("ACTIONS_RUNNER_HOOK_JOB_STARTED") == TRUSTED_JOB_HOOK,
                "Expected the Runner02 trusted-job hook")
        hook = Path(TRUSTED_JOB_HOOK)
        require(hook.is_file() and os.access(hook, os.X_OK), "Trusted-job hook must be executable")
        require(env.get("RUNNER_CLEANUP_DOCKER", "false") == "false", "Docker cleanup must be disabled")
    else:
        for key, value in [("RUNNER_CLEANUP_WORKSPACE", "true"), ("RUNNER_CLEANUP_TMP", "true"),
                           ("RUNNER_CLEANUP_DOCKER", "false")]:
            require(env.get(key) == value, "Unexpected cleanup configuration: " + key)
    work = Path(env["GITHUB_WORKSPACE"]).resolve(strict=True)
    temp = Path(env["RUNNER_TEMP"]).resolve(strict=True)
    checkout = work / "runner-readiness-source"
    require(Path(command(["git", "-C", str(checkout), "rev-parse", "--show-toplevel"])).resolve() == checkout,
            "Checkout root mismatch")
    require(command(["git", "-C", str(checkout), "rev-parse", "HEAD"]) == env["GITHUB_SHA"],
            "Checkout revision mismatch")
    workdir = RUNNER02_WORKDIR if runner02 else RUNNER01_WORKDIRS[runner]
    require(work == workdir / "espdesktop" / "espdesktop" and temp == workdir / "_temp",
            "Workspace/temp paths do not match the runner work directory")
    # Only write small uniquely named files, and remove only those same files.
    for directory in [work, temp]:
        verify_storage(directory, runner02)
        with tempfile.NamedTemporaryFile(prefix=".runner-readiness-", dir=directory) as probe:
            probe.write(b"runner-readiness\n")
            probe.flush()
            probe.seek(0)
            require(probe.read() == b"runner-readiness\n", "Probe read-back failed")
    socket = "/runner-docker/docker.sock" if runner02 else "/var/run/docker.sock"
    endpoint = "unix://" + socket
    require(env.get("DOCKER_HOST") == endpoint, "Unexpected Docker endpoint")
    require(is_socket(socket), "Expected Docker socket is unavailable")
    require(bool(command(["docker", "--host", endpoint, "version",
                          "--format", "{{.Server.Version}}"])), "Docker server is unavailable")
    print(f"PASS: {runner} checked its checkout, work/temp storage, runner configuration and Docker")


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__).parse_args()
    try:
        verify()
    except ReadinessError as error:
        # RuntimeError messages above are fixed diagnostics, including on command failure.
        raise SystemExit(f"FAIL: {error}") from None
    except (KeyError, ValueError, OSError, subprocess.TimeoutExpired):
        raise SystemExit("FAIL: could not inspect runner paths, environment or command output") from None

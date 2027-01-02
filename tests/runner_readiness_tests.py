"""Local contract tests using temporary files and simulated runners."""
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

SPEC = importlib.util.spec_from_file_location(
    "runner_readiness", Path(__file__).resolve().parents[1] / "scripts/check_runner_readiness.py")
assert SPEC is not None and SPEC.loader is not None
readiness = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(readiness)

RUNNER01_NAMES = ("github-runner-espdesktop-1", "github-runner-espdesktop-2")
RUNNER02_NAMES = ("espdesktop-runner02-a", "espdesktop-runner02-b")


class ReadinessTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.hook = self.root / "trusted-job.sh"
        self.hook.write_text("#!/bin/sh\nexit 0\n")
        self.hook.chmod(0o755)
        self.commands = []
        self.configure(RUNNER01_NAMES[0])

    def configure(self, name):
        runner02 = name in RUNNER02_NAMES
        workdir = self.root / (readiness.RUNNER02_WORKDIR.name if runner02
                               else readiness.RUNNER01_WORKDIRS[name].name)
        self.work = workdir / "espdesktop" / "espdesktop"
        self.temp = workdir / "_temp"
        self.work.mkdir(parents=True, exist_ok=True)
        self.temp.mkdir(exist_ok=True)
        self.env = {
            "GITHUB_REPOSITORY": "jtenniswood/espdesktop", "GITHUB_WORKSPACE": str(self.work),
            "GITHUB_SHA": "a" * 40, "RUNNER_TEMP": str(self.temp),
            "ACTUAL_RUNNER_NAME": name, "ACTUAL_RUNNER_OS": "Linux",
            "ACTUAL_RUNNER_ARCH": "X64", "RUNNER_LABELS": "espdesktop,runner",
            "DOCKER_HOST": "unix:///var/run/docker.sock",
        }
        if runner02:
            self.env.update({
                "RUNNER_LABELS": f"espdesktop,runner,runner02,{name}",
                "ACTIONS_RUNNER_HOOK_JOB_STARTED": str(self.hook),
                "DOCKER_HOST": "unix:///runner-docker/docker.sock",
            })
            self.mount = {"target": "/runner-work", "fstype": "ext4"}
        else:
            self.env.update({
                "RUNNER_CLEANUP_WORKSPACE": "true", "RUNNER_CLEANUP_TMP": "true",
                "RUNNER_CLEANUP_DOCKER": "false",
            })
            self.mount = {"target": "/", "fstype": "overlay"}

    def command(self, args):
        self.commands.append(args)
        if args[0] == "git":
            return str(self.work / "runner-readiness-source") if args[-1] == "--show-toplevel" else "a" * 40
        if args[0] == "findmnt":
            return json.dumps({"filesystems": [self.mount]})
        if args[0] == "docker":
            return "29.0.0"
        raise AssertionError(args)

    def check(self, *, socket_present=True, disk_free=6 * 1024**3):
        workdirs = {name: self.root / path.name for name, path in readiness.RUNNER01_WORKDIRS.items()}
        with (
            patch.dict(os.environ, self.env, clear=True),
            patch.object(readiness, "command", side_effect=self.command),
            patch.object(readiness, "is_socket", return_value=socket_present) as socket_check,
            patch.object(readiness.platform, "system", return_value="Linux"),
            patch.object(readiness.platform, "machine", return_value="x86_64"),
            patch.object(readiness, "RUNNER01_WORKDIRS", workdirs),
            patch.object(readiness, "RUNNER02_WORKDIR", self.root / readiness.RUNNER02_WORKDIR.name),
            patch.object(readiness, "TRUSTED_JOB_HOOK", str(self.hook)),
            patch.object(shutil, "disk_usage", return_value=Mock(free=disk_free)),
        ):
            readiness.verify()
            socket_check.assert_called_once_with(self.env["DOCKER_HOST"].removeprefix("unix://"))

    def test_all_four_runner_names_and_their_deployed_layouts(self):
        for name in RUNNER01_NAMES + RUNNER02_NAMES:
            with self.subTest(name=name):
                self.configure(name)
                self.commands.clear()
                with tempfile.NamedTemporaryFile(dir=self.temp) as unrelated:
                    self.check()
                    self.assertEqual(list(self.work.iterdir()), [])
                    self.assertEqual(list(self.temp.iterdir()), [Path(unrelated.name)])
                docker = [cmd for cmd in self.commands if cmd[0] == "docker"]
                self.assertEqual(docker, [[
                    "docker", "--host", self.env["DOCKER_HOST"], "version",
                    "--format", "{{.Server.Version}}",
                ]])

    def test_wrong_repository_runner_os_arch_or_labels_refused(self):
        for name in RUNNER01_NAMES[:1] + RUNNER02_NAMES[:1]:
            for key, value in [
                ("GITHUB_REPOSITORY", "other/espdesktop"), ("ACTUAL_RUNNER_NAME", "github-runner-espdesktop-3"),
                ("ACTUAL_RUNNER_OS", "macOS"), ("ACTUAL_RUNNER_ARCH", "ARM64"),
                ("RUNNER_LABELS", "espdesktop,runner,unrelated"),
            ]:
                with self.subTest(name=name, key=key):
                    self.configure(name)
                    self.env[key] = value
                    with self.assertRaises(readiness.ReadinessError):
                        self.check()

    def test_bootstrap_token_presence_refused_without_printing_value(self):
        for value in ["", "test-value-not-a-credential"]:
            self.env["ACCESS_TOKEN"] = value
            with self.assertRaisesRegex(readiness.ReadinessError, "bootstrap") as raised:
                self.check()
            self.assertNotIn("test-value-not-a-credential", str(raised.exception))

    def test_runner01_cleanup_configuration(self):
        for key, value in [
            ("RUNNER_CLEANUP_WORKSPACE", "false"), ("RUNNER_CLEANUP_TMP", "false"),
            ("RUNNER_CLEANUP_DOCKER", "true"),
        ]:
            with self.subTest(key=key):
                self.configure(RUNNER01_NAMES[0])
                self.env[key] = value
                with self.assertRaisesRegex(readiness.ReadinessError, key):
                    self.check()

    def test_runner02_trusted_hook_and_no_docker_cleanup(self):
        self.configure(RUNNER02_NAMES[0])
        self.env["RUNNER_CLEANUP_DOCKER"] = "true"
        with self.assertRaisesRegex(readiness.ReadinessError, "Docker cleanup"):
            self.check()
        del self.env["RUNNER_CLEANUP_DOCKER"]
        del self.env["ACTIONS_RUNNER_HOOK_JOB_STARTED"]
        with self.assertRaisesRegex(readiness.ReadinessError, "trusted-job hook"):
            self.check()
        self.configure(RUNNER02_NAMES[0])
        self.hook.chmod(0o644)
        with self.assertRaisesRegex(readiness.ReadinessError, "executable"):
            self.check()

    def test_wrong_filesystem_or_low_free_space_refused(self):
        for name, wrong_mount in [
            (RUNNER01_NAMES[0], {"target": "/", "fstype": "tmpfs"}),
            (RUNNER02_NAMES[0], {"target": "/", "fstype": "overlay"}),
            (RUNNER02_NAMES[1], {"target": "/runner-work", "fstype": "tmpfs"}),
        ]:
            with self.subTest(name=name):
                self.configure(name)
                with self.assertRaisesRegex(readiness.ReadinessError, "5 GiB"):
                    self.check(disk_free=1024**3)
                self.mount = wrong_mount
                with self.assertRaisesRegex(readiness.ReadinessError, "filesystem|volume"):
                    self.check()

    def test_wrong_temp_path_refused(self):
        self.env["RUNNER_TEMP"] = str(self.root)
        with self.assertRaisesRegex(readiness.ReadinessError, "runner work directory"):
            self.check()

    def test_unwritable_storage_refused(self):
        with patch.object(tempfile, "NamedTemporaryFile", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                self.check()

    def test_checkout_mismatch_refused(self):
        self.env["GITHUB_SHA"] = "b" * 40
        with self.assertRaisesRegex(readiness.ReadinessError, "revision"):
            self.check()

    def test_wrong_endpoint_and_missing_socket_refused(self):
        for name, wrong_socket in [
            (RUNNER01_NAMES[0], "unix:///runner-docker/docker.sock"),
            (RUNNER02_NAMES[0], "unix:///var/run/docker.sock"),
        ]:
            with self.subTest(name=name):
                self.configure(name)
                with self.assertRaisesRegex(readiness.ReadinessError, "socket is unavailable"):
                    self.check(socket_present=False)
                self.env["DOCKER_HOST"] = wrong_socket
                with self.assertRaisesRegex(readiness.ReadinessError, "endpoint"):
                    self.check()

    def test_failed_docker_command_does_not_print_server_output(self):
        result = subprocess.CompletedProcess(["docker"], 1, "sensitive stdout", "sensitive stderr")
        with patch.object(subprocess, "run", return_value=result):
            with self.assertRaisesRegex(readiness.ReadinessError, r"failed: docker$"):
                readiness.command(["docker"])


if __name__ == "__main__":
    unittest.main()

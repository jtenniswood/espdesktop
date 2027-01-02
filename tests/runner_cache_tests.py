"""Exercise fallback cache retention without touching developer or runner caches."""
import os
from pathlib import Path
import subprocess
import tempfile
import time
import unittest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"


class RunnerCacheTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.home = Path(temporary.name)
        self.fallback = self.home / ".cache/espdesktop-actions/npm"
        self.shared = self.home / "shared-npm"
        self.env = dict(os.environ, HOME=str(self.home), ESPDESKTOP_NPM_CACHE_MAX_MB="1")
        self.env.pop("npm_config_cache", None)

    def entry(self, path, *, old=True):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(b"x" * (2 * 1024 * 1024))
        if old:
            date = time.time() - 10 * 24 * 60 * 60
            os.utime(path, (date, date))
        return path

    def run_cleanup(self):
        subprocess.run(
            ["bash", str(SCRIPTS / "reclaim_actions_disk.sh")],
            env=self.env, check=True, capture_output=True,
        )

    def test_fallback_cleanup_is_idempotent_and_preserves_indexes_and_recent_entries(self):
        old = self.entry(self.fallback / "_cacache/content-v2/old")
        recent = self.entry(self.fallback / "_cacache/content-v2/recent", old=False)
        index = self.entry(self.fallback / "_cacache/index-v5/index")
        foreign = self.entry(self.shared / "_cacache/content-v2/foreign")
        self.run_cleanup()
        self.run_cleanup()
        self.assertFalse(old.exists())
        for path in (recent, index, foreign):
            self.assertTrue(path.exists(), path)

    def test_configured_cache_is_used_and_skipped_by_cleanup(self):
        foreign = self.entry(self.shared / "_cacache/content-v2/foreign")
        self.env["npm_config_cache"] = str(self.shared)
        fake_npm = self.home / "npm"
        fake_npm.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
        fake_npm.chmod(0o755)
        result = subprocess.run(
            ["bash", str(SCRIPTS / "prune_actions_cache.sh"), "--npm-ci"],
            env=dict(self.env, PATH=f"{self.home}:{self.env['PATH']}"),
            check=True, capture_output=True, text=True,
        )
        self.assertEqual(result.stdout.splitlines(), ["ci", "--prefer-offline", "--cache", str(self.shared)])
        self.run_cleanup()
        self.assertTrue(foreign.exists())
        self.assertFalse(self.fallback.exists())

    def test_symlinked_fallback_is_skipped(self):
        foreign = self.entry(self.shared / "_cacache/content-v2/foreign")
        self.fallback.parent.mkdir(parents=True)
        self.fallback.symlink_to(self.shared, target_is_directory=True)
        self.run_cleanup()
        self.assertTrue(foreign.exists())


if __name__ == "__main__":
    unittest.main()

from __future__ import annotations

import os
import subprocess
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from espdesktop_companion.session import is_locked, lock_session  # noqa: E402


class SessionTests(unittest.TestCase):
    @patch.dict(os.environ, {"XDG_CURRENT_DESKTOP": "ubuntu:GNOME", "XDG_SESSION_ID": ""})
    @patch("espdesktop_companion.session._run")
    def test_ubuntu_lock_state_without_a_logind_session_id(self, run) -> None:
        run.side_effect = [
            subprocess.CompletedProcess([], 0, "(false,)"),
            subprocess.CompletedProcess([], 0, "()"),
            subprocess.CompletedProcess([], 0, "(true,)"),
        ]
        self.assertFalse(is_locked())
        self.assertTrue(lock_session())
        self.assertTrue(is_locked())
        calls = [call.args[0] for call in run.call_args_list]
        self.assertTrue(all("--session" in args and "org.gnome.Shell.ScreenShield" in args for args in calls))
        self.assertEqual(
            [args[-1] for args in calls],
            ["org.gnome.ScreenSaver.GetActive", "org.gnome.ScreenSaver.Lock", "org.gnome.ScreenSaver.GetActive"],
        )

    @patch.dict(os.environ, {"XDG_CURRENT_DESKTOP": "KDE", "XDG_SESSION_ID": ""})
    @patch("espdesktop_companion.session._run")
    def test_system_bus_lock_state_fallback(self, run) -> None:
        run.side_effect = [
            subprocess.CompletedProcess([], 0, "(<false>,)"),
            subprocess.CompletedProcess([], 0, "(<true>,)"),
            None,
        ]
        self.assertFalse(is_locked())
        self.assertTrue(is_locked())
        self.assertTrue(is_locked())
        self.assertTrue(all("--system" in call.args[0] for call in run.call_args_list))


if __name__ == "__main__":
    unittest.main()

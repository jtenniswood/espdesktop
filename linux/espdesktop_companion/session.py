"""Linux desktop session helpers used by the display protocol."""
from __future__ import annotations

import os
import subprocess
from pathlib import Path


def _run(argv: list[str], timeout: float = 2.0) -> subprocess.CompletedProcess[str] | None:
    try:
        return subprocess.run(argv, capture_output=True, text=True, timeout=timeout, check=False)
    except (OSError, subprocess.SubprocessError):
        return None


def current_desktops() -> tuple[str, ...]:
    return tuple(name for name in os.environ.get("XDG_CURRENT_DESKTOP", "").split(":") if name)


def _gnome_screensaver(method: str) -> subprocess.CompletedProcess[str] | None:
    return _run([
        "gdbus", "call", "--session", "--dest", "org.gnome.Shell.ScreenShield",
        "--object-path", "/org/gnome/ScreenSaver",
        "--method", f"org.gnome.ScreenSaver.{method}",
    ])


def session_identifier() -> str | None:
    value = os.environ.get("XDG_SESSION_ID", "").strip()
    return value or None


def is_locked() -> bool:
    session = session_identifier()
    if session:
        result = _run(["loginctl", "show-session", session, "-p", "LockedHint", "--value"])
        if result is not None and result.returncode == 0:
            hint = result.stdout.strip().lower()
            if hint in ("yes", "no"):
                return hint == "yes"
    if "GNOME" in current_desktops():
        result = _gnome_screensaver("GetActive")
        if result is not None and result.returncode == 0:
            active = result.stdout.strip()
            if active in ("(true,)", "(false,)"):
                return active == "(true,)"
    result = _run(
        [
            "gdbus",
            "call",
            "--system",
            "--dest",
            "org.freedesktop.login1",
            "--object-path",
            "/org/freedesktop/login1/session/auto",
            "--method",
            "org.freedesktop.DBus.Properties.Get",
            "org.freedesktop.login1.Session",
            "LockedHint",
        ]
    )
    # Block display actions until the desktop confirms that it is unlocked.
    return result is None or result.returncode != 0 or result.stdout.strip() != "(<false>,)"


def lock_session() -> bool:
    if "GNOME" in current_desktops():
        result = _gnome_screensaver("Lock")
        if result is not None and result.returncode == 0:
            return True
    session = session_identifier()
    argv = ["loginctl", "lock-session"] + ([session] if session else [])
    result = _run(argv)
    return result is not None and result.returncode == 0


def timezone_identifier() -> str:
    result = _run(["timedatectl", "show", "-p", "Timezone", "--value"])
    if result is not None and result.returncode == 0:
        value = result.stdout.strip()
        if value:
            return value
    try:
        link = os.readlink("/etc/localtime")
        marker = "zoneinfo/"
        if marker in link:
            value = link.split(marker, 1)[1].strip("/")
            if value:
                return value
    except OSError:
        pass
    return "Etc/UTC"


def config_home() -> Path:
    base = os.environ.get("XDG_CONFIG_HOME")
    return Path(base) if base else Path.home() / ".config"

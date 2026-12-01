#!/usr/bin/env python3
"""Check that the companion sleep policy runs at boot and on state changes."""
from pathlib import Path
import re

root = Path(__file__).resolve().parents[2]
text = (root / "common/addon/backlight.yaml").read_text()
# A mapping here is replaced by the later loading-screen package's list.
boot = text.split("  on_boot:\n", 1)[1].split("\nscript:", 1)[0]
assert re.search(r"^    - priority: -240$", boot, re.M), "Boot handler must survive package merging"
for handler in ("register_companion_connection_changed_handler", "register_screen_lock_changed_handler"):
    callback = boot.split(handler, 1)[1].split("});", 1)[0]
    assert "id(companion_screen_sleep_check).execute();" in callback
assert "- script.execute: companion_screen_sleep_check" in boot
interval = text.split("\ninterval:\n", 1)[1]
assert re.search(r"interval: 250ms\n    then:\n      - script.execute: companion_screen_sleep_check", interval)
assert "screensaver_idle_check" not in text
print("Companion screen sleep boot and event wiring passed")

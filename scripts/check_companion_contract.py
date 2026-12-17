#!/usr/bin/env python3
"""Check Companion's authored contract, generated outputs, and security boundary."""

from __future__ import annotations

import json
from companion_release import compatibility
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CONTRACT = ROOT / "product/v2/companion_capabilities.json"
MANIFEST = ROOT / "product/generated/companion_manifest.json"


def require(condition: bool, message: str) -> None:
    if not condition:
        raise SystemExit(f"Companion contract check failed: {message}")


def main() -> int:
    contract = json.loads(CONTRACT.read_text())
    protocol = contract["protocol"]
    security = contract["security"]
    messages = protocol["messages"]
    message_ids = [message["id"] for message in messages]
    mode_ids = [mode["id"] for mode in contract["cardModes"]]

    require(protocol["path"].endswith(f"/v{protocol['version']}"), "protocol path and version disagree")
    require(len(message_ids) == len(set(message_ids)), "protocol message IDs are not unique")
    require(len(mode_ids) == len(set(mode_ids)), "card mode IDs are not unique")
    require(security["pairingAuthorization"] == "device_web_access", "pairing must follow device web authorization")
    require(security["browserExposesPairingCode"], "browser pairing must expose its active setup code")

    required_messages = {
        "hello", "pair.request", "pair.accepted", "auth.request", "auth.accepted",
        "capabilities", "catalogue.request", "catalogue.page", "action.invoke",
        "action.result", "value.set", "value.state", "focus.changed",
        "timezone.changed", "now_playing", "system_metrics", "token_usage", "token_usage.demand", "provider_usage", "artwork.begin",
        "artwork.ack", "artwork.end", "artwork.abort", "artwork.request",
        "app_icon.request", "app_icon.begin", "app_icon.unchanged",
        "app_icon.unavailable", "app_icon.ack", "app_icon.end",
        "app_icon.abort", "error", "catalogue.definitions.page",
        "shortcut.catalogue.request", "shortcut.catalogue.page", "focus.targets", "session.lock", "pair.reset",
    }
    require(set(message_ids) == required_messages, "the typed message registry is incomplete")

    manifest = json.loads(MANIFEST.read_text())
    require(manifest["source"] == str(CONTRACT.relative_to(ROOT)), "generated manifest source is wrong")
    require(manifest["generator"] == "python3 scripts/build.py companion", "generated command is wrong")
    outputs = [ROOT / path for path in manifest["outputs"]]
    require(len(outputs) >= 15 and all(path.is_file() for path in outputs), "generated outputs are missing")
    require("product/v2/app_shortcuts/manifest.json" not in manifest["appShortcutSources"],
            "the native app template manifest must not be treated as an application template")

    for output in outputs[:3]:
        text = output.read_text()
        require(protocol["path"] in text, f"{output.relative_to(ROOT)} omits the protocol path")
        for message_id in message_ids:
            require(message_id in text, f"{output.relative_to(ROOT)} omits {message_id}")
        for mode_id in mode_ids:
            require(mode_id in text, f"{output.relative_to(ROOT)} omits card mode {mode_id}")

    firmware_transport = ROOT / "components/companion/companion.cpp"
    loop = firmware_transport.read_text().partition("void CompanionService::loop() {")[2].split("\n}", 1)[0]
    require("httpd_queue_work(this->server_, &CompanionService::authentication_expiry_work_, this)" in loop,
            "the Companion loop must schedule expiry of unauthenticated connections")

    transport_sources = [
        firmware_transport,
        ROOT / "macos/EspDesktop/Sources/Companion/CompanionConnection.swift",
    ]
    legacy_tokens = ("PAIR|", "AUTH|", "CAPS|", "ACTIONS|", "INVOKE|", "RESULT|",
                     "VALUE|", "FOCUS|", "TZ|", "METRICS|", "NOWPLAYING|")
    for source in transport_sources:
        text = source.read_text()
        require(not any(token in text for token in legacy_tokens),
                f"{source.relative_to(ROOT)} contains a legacy delimiter message")

    require(json.loads((ROOT / "product/generated/companion_compatibility.json").read_text()) == compatibility(public_only=True),
            "release compatibility is stale")
    # Behavioral authorization and code-visibility tests run in the firmware
    # host suite; spelling checks cannot establish an endpoint security boundary.
    print("Companion contract and generated output registry passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

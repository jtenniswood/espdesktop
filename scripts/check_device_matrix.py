#!/usr/bin/env python3
"""Smoke tests for scripts/device_matrix.py."""

from __future__ import annotations

import copy
from contextlib import redirect_stderr, redirect_stdout
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory

import device_matrix
from release_devices import load_firmware_release_devices, load_release_devices


def run_ok(args: list[str]) -> object:
    stdout = io.StringIO()
    with redirect_stdout(stdout):
        code = device_matrix.main(args)
    assert code == 0, f"{args} exited {code}"
    return json.loads(stdout.getvalue())


def run_fails(args: list[str]) -> None:
    with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
        code = device_matrix.main(args)
    assert code != 0, f"{args} unexpectedly passed"


def expect_build_file_validation_fails(profiles: dict[str, dict], manifest: Path) -> None:
    try:
        device_matrix.validate_matrix_build_files(profiles, manifest)
    except device_matrix.DeviceMatrixError:
        return
    raise AssertionError("missing build files unexpectedly passed")


def manifest_data() -> dict:
    return device_matrix.load_manifest()


def test_release_matrix_shape() -> None:
    matrix = run_ok(["release"])
    include = matrix.get("include")
    assert isinstance(include, list) and include

    for entry in include:
        assert set(entry) == {"device", "slug", "chip", "recovery"}
        assert entry["device"] == entry["slug"]
        assert entry["chip"] in device_matrix.VALID_CHIP_FAMILIES
        assert entry["recovery"] is (entry["chip"] == device_matrix.RECOVERY_CHIP_FAMILY)


def test_nightly_matrix_includes_every_manifest_slug() -> None:
    matrix = run_ok(["nightly"])
    assert matrix == {
        "include": [
            {
                "slug": slug,
                "recovery": device["firmware"]["build"]["chip"]
                == device_matrix.RECOVERY_CHIP_FAMILY,
            }
            for slug, device in manifest_data()["devices"].items()
        ]
    }


def test_pr_matrix_puts_release_targets_before_manual_representatives() -> None:
    matrix = run_ok(["pr"])
    expected: dict[str, dict[str, object]] = {}
    for slug, device in manifest_data()["devices"].items():
        chip = device["firmware"]["build"]["chip"]
        expected.setdefault(
            chip,
            {
                "slug": slug,
                "recovery": chip == device_matrix.RECOVERY_CHIP_FAMILY,
            },
        )
    released = run_ok(["release"])["include"]
    assert matrix["include"][:len(released)] == [
        {"slug": entry["slug"], "recovery": entry["recovery"]} for entry in released
    ]
    released_chips = {entry["chip"] for entry in released}
    manual = [entry for chip, entry in expected.items() if chip not in released_chips]
    assert matrix["include"][len(released):] == manual
    assert len(matrix["include"]) < len(manifest_data()["devices"])


def test_release_matrix_includes_artifact_only_devices() -> None:
    matrix = run_ok(["release"])
    public_slug = "guition-esp32-s3-4848s040"
    ota_only_slugs = ["guition-esp32-p4-jc8012p4a1-v3", "guition-esp32-p4-jc1060p470-v3"]
    assert [entry["slug"] for entry in matrix["include"]] == [public_slug, *ota_only_slugs]
    assert load_release_devices() == [public_slug]
    assert len(run_ok(["nightly"])["include"]) > len(matrix["include"])
    try:
        device_matrix.release_matrix({})
    except device_matrix.DeviceMatrixError:
        pass
    else:
        raise AssertionError("Unknown release device was accepted")


def test_release_device_selection_validation() -> None:
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "release_devices.json"
        for invalid in ([], ["panel", "panel"], [None], "panel"):
            path.write_text(json.dumps({"devices": invalid}))
            try:
                load_release_devices(path)
            except ValueError:
                pass
            else:
                raise AssertionError(f"Invalid release selection accepted: {invalid!r}")
        path.write_text(json.dumps({"devices": ["future-panel"]}))
        assert load_firmware_release_devices(path) == ["future-panel"]
        for invalid in (["future-panel"], ["other-panel", "other-panel"], None, "other-panel"):
            path.write_text(json.dumps({"devices": ["future-panel"], "artifactOnlyDevices": invalid}))
            try:
                load_firmware_release_devices(path)
            except ValueError:
                pass
            else:
                raise AssertionError(f"Invalid artifact-only selection accepted: {invalid!r}")


def test_missing_chip_metadata_fails() -> None:
    data = copy.deepcopy(manifest_data())
    first_slug = next(iter(data["devices"]))
    del data["devices"][first_slug]["firmware"]["build"]["chip"]

    with TemporaryDirectory() as tmp:
        manifest = Path(tmp) / "manifest.json"
        manifest.write_text(json.dumps(data), encoding="utf-8")
        run_fails(["--manifest", str(manifest), "release"])


def test_matrix_build_files_are_required() -> None:
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        manifest = root / "devices" / "manifest.json"
        manifest.parent.mkdir()
        profiles = {"demo-device": {}}
        expect_build_file_validation_fails(profiles, manifest)

        builds = root / "builds"
        builds.mkdir()
        (builds / "demo-device.yaml").write_text("esphome:\n", encoding="utf-8")
        expect_build_file_validation_fails(profiles, manifest)


def test_matrix_build_files_accept_standard_outputs() -> None:
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        manifest = root / "devices" / "manifest.json"
        manifest.parent.mkdir()
        builds = root / "builds"
        builds.mkdir()
        for name in ("demo-device.yaml", "demo-device.factory.yaml"):
            (builds / name).write_text("esphome:\n", encoding="utf-8")

        device_matrix.validate_matrix_build_files({"demo-device": {}}, manifest)


def test_p4_matrix_requires_recovery_build() -> None:
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        manifest = root / "devices" / "manifest.json"
        manifest.parent.mkdir()
        builds = root / "builds"
        builds.mkdir()
        for name in ("demo-p4.yaml", "demo-p4.factory.yaml"):
            (builds / name).write_text("esphome:\n", encoding="utf-8")
        profiles = {
            "demo-p4": {
                "firmware": {"build": {"chip": device_matrix.RECOVERY_CHIP_FAMILY}}
            }
        }
        expect_build_file_validation_fails(profiles, manifest)
        (builds / "demo-p4.recovery.yaml").write_text("esphome:\n", encoding="utf-8")
        device_matrix.validate_matrix_build_files(profiles, manifest)


def main() -> int:
    tests = [
        test_release_matrix_shape,
        test_nightly_matrix_includes_every_manifest_slug,
        test_pr_matrix_puts_release_targets_before_manual_representatives,
        test_release_matrix_includes_artifact_only_devices,
        test_release_device_selection_validation,
        test_missing_chip_metadata_fails,
        test_matrix_build_files_are_required,
        test_matrix_build_files_accept_standard_outputs,
        test_p4_matrix_requires_recovery_build,
    ]
    for test in tests:
        test()
    print("Device matrix checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Cross-check generated device profile outputs against devices/manifest.json."""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

from release_devices import load_firmware_release_devices, load_release_devices

import device_matrix
import generate_device_slots
from device_profiles import (
    ROOT,
    load_device_profiles,
    public_device_capabilities,
    public_device_capability,
    web_config,
)
import check_public_firmware


WEB_OUTPUT_DIR = ROOT / "docs" / "public" / "webserver"
DEVICE_CAPABILITIES_JSON = ROOT / "docs" / "public" / "device-profiles.json"
DEVICE_DOCS_DIR = ROOT / "docs" / "generated" / "screens"
COMPAT_FIXTURES = ROOT / "product" / "v2" / "product_compatibility.json"
BUTTON_GRID_CARDS = ROOT / "components" / "espdesktop" / "button_grid_cards.h"
BUTTON_GRID_WEATHER_FORECAST = ROOT / "components" / "espdesktop" / "button_grid_weather_forecast.h"
WEB_SERVER_IDF_INIT = ROOT / "components" / "web_server_idf" / "__init__.py"
WEB_SERVER_IDF_CPP = ROOT / "components" / "web_server_idf" / "web_server_idf.cpp"
S3_DEVICE_YAML = ROOT / "devices" / "guition-esp32-s3-4848s040" / "device" / "device.yaml"
S3_ARTWORK_TRANSFER_CPP = ROOT / "components" / "artwork_image" / "s3_artwork_transfer.cpp"
LEGACY_OTA_PARTITION_LAYOUTS = {
    "esp32-p4-86": "partitions_32mb_card_images.csv",
    "guition-esp32-p4-jc1060p470": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc1060p470-v2": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc1060p470-v3": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc4880p443": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc8012p4a1": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc8012p4a1-v2": "partitions_16mb_card_images.csv",
    "guition-esp32-p4-jc8012p4a1-v3": "partitions_16mb_card_images.csv",
    "guition-esp32-s3-4848s040": "partitions_16mb_card_images.csv",
}
PRODUCTION_DSI_PACKAGE_SLUGS = (
    "guition-esp32-p4-jc1060p470-v3",
    "guition-esp32-p4-jc8012p4a1-v3",
)
LEGACY_OTA_PARTITION_ROWS = {
    "partitions_16mb_card_images.csv": (
        "nvs,           data, nvs,     0x9000,    0xd000,",
        "otadata,       data, ota,     0x16000,   0x2000,",
        "app0,          app,  ota_0,   0x20000,   0x6f0000,",
        "app1,          app,  ota_1,   0x710000,  0x6f0000,",
        "card_images,   data, 0x40,    0xe00000,  0x200000,",
    ),
    "partitions_32mb_card_images.csv": (
        "nvs,           data, nvs,     0x9000,    0xd000,",
        "otadata,       data, ota,     0x16000,   0x2000,",
        "app0,          app,  ota_0,   0x20000,   0xef0000,",
        "app1,          app,  ota_1,   0xf10000,  0xef0000,",
        "card_images,   data, 0x40,    0x1e00000, 0x200000,",
    ),
}
REQUIRED_SETUP_ICON_GLYPHS = {
    r'"\U000F012C"': "mdi-check",
    r'"\U000F0996"': "mdi-progress-clock",
}
REQUIRED_LIGHT_CONTROL_ICON_GLYPHS = {
    r'"\U000F0425"': "mdi-power",
    r'"\U000F0766"': "mdi-circle-outline",
}
REQUIRED_CLIMATE_CARD_ICON_NAMES = {
    "Air Filter",
    "Fan",
    "Fire",
    "Power",
    "Snowflake",
    "Swap Horizontal",
    "Thermometer",
    "Thermostat",
    "Thermostat Auto",
    "Water",
}


def read_json(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8"))


def compatibility_required_slugs() -> list[str]:
    fixture = read_json(COMPAT_FIXTURES)
    return fixture["current"]["deviceProfiles"]["requiredSlugs"]


def docs_stem(capability: dict) -> str:
    return capability["docsPath"].rstrip("/").split("/")[-1]


def assert_profile_slugs(profile_slugs: list[str], values: list[str], label: str) -> None:
    assert values == profile_slugs, f"{label} slugs differ: {values} != {profile_slugs}"


def image_slot_capacity(profile: dict) -> int:
    return int(profile["capabilities"]["imageSlots"])


def test_zero_image_capacity_disables_all_image_card_pickers(profiles: dict[str, dict]) -> None:
    for slug, profile in profiles.items():
        if image_slot_capacity(profile) != 0:
            continue
        disabled = set(web_config(profile).get("disabledCardTypes", []))
        assert {"image", "media_cover_art"} <= disabled, (
            f"{slug}: zero image capacity must disable Image and Media Cover Art cards"
        )


def test_s3_exposes_camera_and_media_cover_art(profiles: dict[str, dict]) -> None:
    slug = "guition-esp32-s3-4848s040"
    profile = profiles[slug]
    disabled = set(web_config(profile).get("disabledCardTypes", []))
    assert image_slot_capacity(profile) == 2, f"{slug}: S3 must expose exactly two shared image slots"
    assert "image" not in disabled, f"{slug}: S3 Camera Cards must be available"
    assert "media_cover_art" not in disabled, f"{slug}: S3 Media Cover Art must be available"
    capability = public_device_capability(profile)
    assert capability["imageCardTypes"] == ["image", "media_cover_art"], (
        f"{slug}: public capability must expose Camera and Media Cover Art cards"
    )


def test_s3_exposes_weather_forecasts(profiles: dict[str, dict]) -> None:
    slug = "guition-esp32-s3-4848s040"
    disabled = set(web_config(profiles[slug]).get("disabledCardTypes", []))
    assert "weather_forecast" not in disabled, f"{slug}: Today and Tomorrow forecasts must be available"
    device = S3_DEVICE_YAML.read_text(encoding="utf-8")
    assert "-DESPDESKTOP_DISABLE_WEATHER_FORECAST=1" not in device, (
        f"{slug}: firmware must retain forecast modes and request Home Assistant forecasts"
    )


def test_public_device_capabilities(profile_slugs: list[str]) -> None:
    expected = public_device_capabilities()
    actual = read_json(DEVICE_CAPABILITIES_JSON)
    assert actual == expected, "public device capability JSON is stale"
    assert_profile_slugs(profile_slugs, [device["slug"] for device in actual["devices"]], "public capability")

    for capability in actual["devices"]:
        stem = docs_stem(capability)
        grid = (DEVICE_DOCS_DIR / f"{stem}-grid.md").read_text(encoding="utf-8")
        install = (DEVICE_DOCS_DIR / f"{stem}-install.md").read_text(encoding="utf-8")
        assert f'**{capability["slots"]} card slots**' in grid, f"{stem}: grid snippet missing slot count"
        assert f'{capability["grid"]["rows"]}-row x {capability["grid"]["cols"]}-column' in grid, (
            f"{stem}: grid snippet missing grid shape"
        )
        if capability.get("subpages", True):
            assert "[Subpage](/features/subpages)" in grid, f"{stem}: grid snippet missing subpage support"
        else:
            assert "Touch subpages are not available" in grid, f"{stem}: grid snippet missing no-subpage note"
        assert "| Capability | Value |" not in grid, f"{stem}: grid snippet must not include a device specs table"
        if capability["installSlug"] in load_release_devices():
            assert f'slug="{capability["installSlug"]}"' in install, f"{stem}: install snippet missing slug"
        else:
            assert "planned for a future release" in install
            assert "<EspInstallButton" not in install


def test_generated_web(profiles: dict[str, dict]) -> None:
    bridge_path = WEB_OUTPUT_DIR / "www.js"
    path = WEB_OUTPUT_DIR / "embedded" / "www.js"
    assert bridge_path.is_file(), "shared generated web bridge is missing"
    assert path.is_file(), "embedded generated web bundle is missing"
    bridge = bridge_path.read_text(encoding="utf-8")
    assert "web-assets.json" in bridge, "shared hosted web URL does not use the asset manifest"
    text = path.read_text(encoding="utf-8")

    for slug, profile in profiles.items():
        assert slug in text, f"{slug}: shared generated web bundle is missing the device profile"
        loader_path = WEB_OUTPUT_DIR / slug / "www.js"
        loader = loader_path.read_text(encoding="utf-8")
        assert len(loader) < 1024, f"{slug}: compatibility loader unexpectedly contains a full web bundle"
        assert 'new URL("../www.js"' in loader and slug in loader, (
            f"{slug}: compatibility loader does not launch the shared bundle"
        )
        capacity = image_slot_capacity(profile)
        assert f"imageSlotCapacity:{capacity}" in text or f'"imageSlotCapacity":{capacity}' in text, (
            f"{slug}: generated web bundle has wrong image slot capacity"
        )

    core = (ROOT / "common" / "device" / "core_infra.yaml").read_text(encoding="utf-8")
    assert "webserver/www.js?device=${device_slug}" in core, "hosted web URL does not select a shared profile"
    assert 'ESPDESKTOP_DEVICE_SLUG=\\"${device_slug}\\"' in core, "firmware build does not expose its profile slug"
    server = (ROOT / "components" / "web_server_idf" / "web_server_idf.cpp").read_text(encoding="utf-8")
    assert '\\"device_slug\\"' in server and "ESPDESKTOP_DEVICE_PROFILE" in server, (
        "firmware metadata endpoint does not expose the shared web profile"
    )
    for slug in profiles:
        dev = (ROOT / "devices" / slug / "dev.yaml").read_text(encoding="utf-8")
        assert 'js_include: "../../docs/public/webserver/embedded/www.js"' in dev, (
            f"{slug}: local development firmware does not embed its offline editor"
        )
        for suffix in (".yaml", ".factory.yaml"):
            build = (ROOT / "builds" / f"{slug}{suffix}").read_text(encoding="utf-8")
            assert 'docs/public/webserver/embedded/www.js"' in build, f"{slug}{suffix}: firmware does not embed its offline editor"
        factory = (ROOT / "builds" / f"{slug}.factory.yaml").read_text(encoding="utf-8")
        if slug == "guition-esp32-s3-4848s040":
            web = yaml.load(factory, Loader=yaml.BaseLoader)["web_server"]
            assert web["js_url"] == "", f"{slug}.factory.yaml: the public S3 must start its embedded editor"
        else:
            assert "webserver/www.js?device=${device_slug}&v=${firmware_version}" in factory, (
                f"{slug}.factory.yaml: firmware does not request its compatible hosted editor"
            )


def test_web_server_request_limits() -> None:
    init = WEB_SERVER_IDF_INIT.read_text(encoding="utf-8")
    server = WEB_SERVER_IDF_CPP.read_text(encoding="utf-8")
    header_limit = re.search(
        r'add_idf_sdkconfig_option\("CONFIG_HTTPD_MAX_REQ_HDR_LEN",\s*(\d+)\)',
        init,
    )
    assert header_limit and int(header_limit.group(1)) >= 4096, (
        "web server request-header limit must support modern browser headers"
    )
    assert "static constexpr size_t MAX_FORM_URLENCODED_BODY_LENGTH = 1024;" in server, (
        "form-encoded POST bodies must retain their independent 1024-byte limit"
    )
    assert "r->content_len > MAX_FORM_URLENCODED_BODY_LENGTH" in server, (
        "form-encoded POST body validation must use its independent limit"
    )
    assert "r->content_len > CONFIG_HTTPD_MAX_REQ_HDR_LEN" not in server, (
        "form-encoded POST bodies must not inherit the request-header limit"
    )


def test_s3_low_heap_policy() -> None:
    """Keep the S3 runtime tasks within its internal-heap and stack budget."""
    device = S3_DEVICE_YAML.read_text(encoding="utf-8")
    artwork = S3_ARTWORK_TRANSFER_CPP.read_text(encoding="utf-8")
    server = WEB_SERVER_IDF_CPP.read_text(encoding="utf-8")

    for option in (
        'CONFIG_SPIRAM_USE_MALLOC: "y"',
        'CONFIG_SPIRAM_MALLOC_ALWAYSINTERNAL: "0"',
        'CONFIG_SPIRAM_MALLOC_RESERVE_INTERNAL: "32768"',
        'CONFIG_ESP32S3_DATA_CACHE_LINE_64B: "y"',
    ):
        assert option in device, f"S3 device profile is missing {option}"
    assert "loop_task_stack_size: 16384" in device, (
        "S3 loop task must retain enough stack for display transitions"
    )
    assert "HTTP_CLIENT_BUFFER_SIZE = 4 * 1024" in artwork, (
        "S3 artwork HTTP buffer must stay at 4 KiB"
    )
    assert "xTaskCreateWithCaps" in artwork and "MALLOC_CAP_SPIRAM" in artwork, (
        "S3 artwork transfer task must prefer a PSRAM stack"
    )
    assert "falling back to internal RAM" in artwork and "config.buffer_size = HTTP_CLIENT_BUFFER_SIZE" in artwork, (
        "S3 artwork transfer must retain an internal-stack fallback and bounded HTTP buffer"
    )
    companion_header = (ROOT / "components" / "companion" / "companion.h").read_text(encoding="utf-8")
    assert "setup_priority::AFTER_WIFI - 1.0f" in companion_header, (
        "Companion service must set up after the EspDesktop owner at AFTER_WIFI"
    )
    conditional = server.split("#if defined(CONFIG_IDF_TARGET_ESP32S3)", 1)[1].split("#endif", 1)[0]
    s3_server, p4_server = conditional.split("#else", 1)
    assert "config.stack_size = 12288;" in s3_server and "config.max_open_sockets = 3;" in s3_server, (
        "S3 web server policy must use the reduced stack and socket count"
    )
    assert "config.stack_size = 16384;" in p4_server and "config.max_open_sockets = 5;" in p4_server, (
        "P4 web server policy must remain unchanged"
    )


def test_companion_startup_order() -> None:
    app = (ROOT / "components" / "espdesktop" / "espdesktop_app.cpp").read_text(encoding="utf-8")
    setup = app.split("void EspDesktopApp::setup() {", 1)[1].split("\n}", 1)[0]
    assert setup.index("core_.start()") < setup.index("connector_state_service().setup"), (
        "EspDesktop must start its runtime owner before connector setup reads Companion state"
    )
    connector = (ROOT / "components" / "espdesktop" / "connector_state.h").read_text(encoding="utf-8")
    assert "home_assistant" not in connector and "ConnectorPreference" not in connector, (
        "connector setup must not restore or infer the removed integration"
    )
    assert "return {true, companion.available, companion.paired, companion.connected, companion.windows_companion};" in connector, (
        "local setup stays usable independently of Mac pairing"
    )
    companion_codegen = (ROOT / "components" / "companion" / "__init__.py").read_text(encoding="utf-8")
    assert 'cg.add_define("USE_COMPANION")' in companion_codegen, (
        "Companion builds must identify themselves to connector migration"
    )

class _EsphomeLoader(yaml.SafeLoader):
    """Reads ESPHome YAML, keeping the value of tags such as !include or !lambda."""


def _construct_tagged(loader: yaml.SafeLoader, _tag: str, node: yaml.Node):
    if isinstance(node, yaml.ScalarNode):
        return loader.construct_scalar(node)
    if isinstance(node, yaml.SequenceNode):
        return loader.construct_sequence(node, deep=True)
    return loader.construct_mapping(node, deep=True)


_EsphomeLoader.add_multi_constructor("!", _construct_tagged)


def test_native_panel_config_bindings(slug: str, profile: dict, device: str) -> None:
    espdesktop = (yaml.load(device, _EsphomeLoader) or {}).get("espdesktop")
    assert isinstance(espdesktop, dict), f"{slug}: device.yaml is missing its espdesktop block"
    panel_config = espdesktop.get("panel_config")
    assert isinstance(panel_config, dict), (
        f"{slug}: device.yaml must enable native panel configuration so "
        "cards that contain device-owned settings remain available"
    )

    slots = int(profile["slots"])
    if profile["slots"] >= 15:
        assert panel_config.get("storage") == "card_images", (
            f"{slug}: image-heavy subpages need partition-backed native configuration slots"
        )
    buttons = panel_config.get("buttons")
    assert isinstance(buttons, list) and len(buttons) == slots, (
        f"{slug}: native panel config must provide exactly {slots} button bindings"
    )
    bindings = [
        button.get("config") if isinstance(button, dict) else None
        for button in buttons
    ]
    assert bindings == [f"button_{slot}_config" for slot in range(1, slots + 1)], (
        f"{slug}: native panel config bindings must cover slots 1-{slots} exactly; "
        f"found {bindings}"
    )

    chunk_count = 4 if "button_template_4chunk.yaml" in (
        ROOT / "devices" / slug / "packages.yaml"
    ).read_text(encoding="utf-8") else 8
    for slot, button in enumerate(buttons, start=1):
        expected = [f"subpage_{slot}_config", f"subpage_{slot}_config_ext"] + [
            f"subpage_{slot}_config_ext_{suffix}" for suffix in range(2, chunk_count)
        ]
        actual = button.get("subpage_chunks")
        assert actual == expected, (
            f"{slug}: slot {slot} native subpage bindings differ: {actual} != {expected}"
        )


def test_generated_yaml(profiles: dict[str, dict]) -> None:
    for slug, profile in profiles.items():
        package_path = ROOT / "devices" / slug / "packages.yaml"
        device_path = ROOT / "devices" / slug / "device" / "device.yaml"
        sensor_path = ROOT / "devices" / slug / "device" / "sensors.yaml"
        package = package_path.read_text(encoding="utf-8")
        device = device_path.read_text(encoding="utf-8")
        sensors = sensor_path.read_text(encoding="utf-8")
        assert f'device_slug: "{slug}"' in package, f"{slug}: packages.yaml missing device slug"
        assert f'firmware_manifest_slug: "{slug}"' in package, f"{slug}: packages.yaml missing manifest slug"
        portrait_slots = profile["layout"].get("portraitSlots")
        if portrait_slots is None:
            assert f"cfg.num_slots = {profile['slots']};" in sensors, f"{slug}: sensors.yaml missing slot count"
        else:
            assert f"cfg.num_slots = portrait ? {portrait_slots} : {profile['slots']};" in sensors, (
                f"{slug}: sensors.yaml missing portrait slot capacity"
            )
            for slot in range(portrait_slots, profile["slots"]):
                assert f"lv_obj_add_flag(slots[{slot}].btn, LV_OBJ_FLAG_HIDDEN);" in sensors, (
                    f"{slug}: sensors.yaml must hide portrait-only unavailable slot {slot + 1}"
                )
        test_native_panel_config_bindings(slug, profile, device)
        label_lines = profile["web"]["btn"]["labelLines"]
        label_lines_tall = profile["web"]["btn"]["labelLinesDouble"]
        assert f"cfg.label_lines = {label_lines};" in sensors, (
            f"{slug}: sensors.yaml must use the web preview's one-high label line limit"
        )
        assert f"cfg.label_lines_tall = {label_lines_tall};" in sensors, (
            f"{slug}: sensors.yaml must use the web preview's tall-card label line limit"
        )
        capacity = image_slot_capacity(profile)
        if capacity > 0:
            package_name = "image_cards.yaml" if capacity == 4 else f"image_cards_{capacity}.yaml"
            assert package_name in package, f"{slug}: packages.yaml missing {package_name}"
            assert f"cfg.image_card_image_count = {capacity};" in sensors, (
                f"{slug}: sensors.yaml missing image-card downloader count"
            )
            assert f"id(image_card_download_{capacity})," in sensors, (
                f"{slug}: sensors.yaml missing final image-card tile downloader"
            )
            assert "cfg.image_card_modal_image = id(image_card_modal_download_1);" in sensors, (
                f"{slug}: sensors.yaml missing shared image-card modal downloader"
            )
        else:
            assert "image_cards:" not in package, f"{slug}: zero image-card profile should not include image cards"
            assert "cfg.image_card_image_count" not in sensors, (
                f"{slug}: zero image-card profile should not wire image-card downloaders"
            )
        assert f'image_card_slot_capacity: "{capacity}"' in package, (
            f"{slug}: compile-time image pool must come from the product profile"
        )
        assert '-DESPDESKTOP_IMAGE_CARD_MAX_CONTEXTS=${image_card_slot_capacity}' in package, (
            f"{slug}: compile-time image pool must use the generated capacity"
        )
        if profile["firmware"].get("display", {}).get("infoOnly"):
            assert "cfg.info_only = true;" in sensors, f"{slug}: sensors.yaml missing info-only grid flag"


def test_v3_release_configuration() -> None:
    """Keep the production V3 build contract outside generated package sections."""
    for slug in PRODUCTION_DSI_PACKAGE_SLUGS:
        package = (ROOT / "devices" / slug / "packages.yaml").read_text(encoding="utf-8")
        device = (ROOT / "devices" / slug / "device" / "device.yaml").read_text(encoding="utf-8")
        factory = (ROOT / "builds" / f"{slug}.factory.yaml").read_text(encoding="utf-8")
        recovery = (ROOT / "builds" / f"{slug}.recovery.yaml").read_text(encoding="utf-8")

        assert "engineering_sample: false" in device, "V3 must target production P4 silicon"
        assert "url: ${espdesktop_component_url}" in package, "V3 MIPI source must use the configured component URL"
        assert "ref: ${espdesktop_component_ref}" in package, "V3 MIPI source must use the configured component ref"
        assert "components: [mipi_dsi]" in package, "V3 must retain the patched MIPI component"
        assert "web_server:\n  ota: false" in package, "V3 browser firmware uploads must be disabled"
        assert "restore_mode: ALWAYS_OFF" not in package, "V3 firmware update switches must use shared defaults"
        assert "espdesktop_component_url: \"file:///config\"" in factory
        assert "espdesktop_component_ref: \"HEAD\"" in factory
        assert 'js_include: "../docs/public/webserver/embedded/www.js"' in factory
        assert f"!include {slug}.factory.yaml" in recovery
        assert "esp32_c6_recovery.yaml" in recovery


def test_jc4880p443_v3_configuration() -> None:
    slug = "guition-esp32-p4-jc4880p443-v3"
    device = (ROOT / "devices" / slug / "device" / "device.yaml").read_text(encoding="utf-8")
    package = (ROOT / "devices" / slug / "packages.yaml").read_text(encoding="utf-8")
    original = (ROOT / "devices" / "guition-esp32-p4-jc4880p443" / "device" / "device.yaml").read_text(encoding="utf-8")
    assert "engineering_sample: false" in device and "cpu_frequency: 360MHz" in device
    assert "engineering_sample: true" in original, "Original profile must still target older P4 silicon"
    assert "mode: hex" in device and "model: JC4880P443" in device
    assert "platform: gt911" in device and "frequency: 100kHz" in device
    assert "artwork_image, mipi_dsi]" in device, "Production P4 requires the DSI clock fix"
    assert "url: ${espdesktop_component_url}" in device and "ref: ${espdesktop_component_ref}" in device
    for suffix in (".yaml", ".factory.yaml", ".recovery.yaml"):
        assert (ROOT / "builds" / f"{slug}{suffix}").is_file()


def test_factory_packages(profiles: dict[str, dict]) -> None:
    from esphome.components.packages import resolve_packages
    from esphome.core import CORE
    from esphome.yaml_util import load_yaml

    # Resolve actual factory packages, including hardware test variants.
    for path in sorted((ROOT / "builds").glob("*.factory.yaml")):
        CORE.reset()
        CORE.config_path = str(path)
        try:
            config = resolve_packages(load_yaml(path))
            slug = path.name.removesuffix(".factory.yaml")
            if slug in profiles:
                companion = bool(profiles[slug]["capabilities"].get("companion"))
                assert ("companion" in config) == companion, (
                    f"{slug}: firmware and web profile must agree on Mac Companion availability"
                )
                main = next(page for page in config["lvgl"]["pages"] if page["id"] == "main_page")
                layout = main["layout"]
                assert len(layout["grid_columns"]) == profiles[slug]["layout"]["cols"], (
                    f"{slug}: startup grid columns must match the device profile"
                )
                assert len(layout["grid_rows"]) == profiles[slug]["layout"]["rows"], (
                    f"{slug}: startup grid rows must match the device profile"
                )
            if slug == "guition-esp32-p4-jc8012p4a1-v3":
                framework = config["esp32"]["framework"]["advanced"]
                assert framework["loop_task_stack_size"] >= 16384, (
                    f"{slug}: the live layout rebuild needs a 16 KiB loop task stack"
                )
            native = slug in {"guition-esp32-s3-4848s040", "guition-esp32-p4-jc1060p470-v3"}
            assert ("api" in config) == native, f"{path.name}: unexpected native ESPHome API scope"
            if native:
                assert "encryption" in config["api"], f"{path.name}: native API must support encryption"
                assert config["espdesktop"].get("display_power") == "display_power", (
                    f"{path.name}: native API must expose the Display Power switch"
                )
            assert "dashboard_import" not in config, f"{path.name}: dashboard adoption requires the removed native API"
            for domain in ("sensor", "text_sensor", "binary_sensor", "time"):
                assert all(item.get("platform") != "homeassistant" for item in config.get(domain, [])), (
                    f"{path.name}: {domain} still imports Home Assistant state"
                )
        finally:
            CORE.reset()
    for slug in profiles:
        public = (ROOT / "devices" / slug / "esphome.yaml").read_text()
        assert "api_encryption" not in public, f"{slug}: remove obsolete native API encryption package"


def test_ota_preserves_deployed_partition_layouts() -> None:
    for slug, table_name in LEGACY_OTA_PARTITION_LAYOUTS.items():
        device_path = ROOT / "devices" / slug / "device" / "device.yaml"
        dev_path = ROOT / "devices" / slug / "dev.yaml"
        public_config_path = ROOT / "devices" / slug / "esphome.yaml"
        build_path = ROOT / "builds" / f"{slug}.yaml"
        factory_path = ROOT / "builds" / f"{slug}.factory.yaml"
        device = device_path.read_text(encoding="utf-8")
        dev = dev_path.read_text(encoding="utf-8")
        public_config = public_config_path.read_text(encoding="utf-8")
        build = build_path.read_text(encoding="utf-8")
        factory = factory_path.read_text(encoding="utf-8")
        assert "partitions:" not in device, (
            f"{slug}: device package must not require a local partition table from remote installs"
        )
        assert f'partitions: "../../common/device/{table_name}"' in dev, (
            f"{slug}: local development builds must retain the deployed {table_name} flash layout"
        )
        assert "partition_table:" not in public_config, (
            f"{slug}: published remote configuration must not reference a local partition table"
        )
        assert f'partitions: "../common/device/{table_name}"' in build, (
            f"{slug}: copied firmware builds must retain the deployed {table_name} flash layout"
        )
        assert (
            f'partitions: "../common/device/{table_name}"' in factory
            or f"!include {slug}.yaml" in factory
        ), f"{slug}: factory builds must retain the deployed {table_name} flash layout"

    for table_name, rows in LEGACY_OTA_PARTITION_ROWS.items():
        table = (ROOT / "common" / "device" / table_name).read_text(encoding="utf-8")
        for row in rows:
            assert row in table, f"{table_name}: missing deployed partition row {row}"


def test_upgrades_do_not_reset_saved_panel_config() -> None:
    display = (ROOT / "common" / "config" / "display.yaml").read_text(encoding="utf-8")
    generator = (ROOT / "scripts" / "generate_device_slots.py").read_text(encoding="utf-8")
    assert "panel_device_settings_reset_version" not in display, (
        "firmware upgrades must not add a stored reset marker for panel config"
    )
    assert "reset_existing_panel_settings" not in generator, (
        "generated device YAML must not include a boot-time panel config reset script"
    )

    for sensor_path in sorted((ROOT / "devices").glob("*/device/sensors.yaml")):
        text = sensor_path.read_text(encoding="utf-8")
        rel = sensor_path.relative_to(ROOT)
        assert "reset_existing_panel_settings" not in text, f"{rel}: must not reset saved panel config on boot"
        assert "id(button_order).publish_state(\"\")" not in text, f"{rel}: must not clear saved button order"
        assert not re.search(r"id\((?:button|subpage)_\d+_config(?:_ext(?:_\d+)?)?\)\.publish_state\(\"\"\)", text), (
            f"{rel}: must not clear saved button or subpage config"
        )


def test_p4_crash_restart_preserves_safe_mode_counter() -> None:
    slugs = (
        "guition-esp32-p4-jc1060p470",
        "guition-esp32-p4-jc1060p470-v2",
        "guition-esp32-p4-jc1060p470-v3",
        "guition-esp32-p4-jc4880p443",
        "guition-esp32-p4-jc8012p4a1",
        "guition-esp32-p4-jc8012p4a1-v2",
        "guition-esp32-p4-jc8012p4a1-v3",
    )
    for slug in slugs:
        path = ROOT / "devices" / slug / "device" / "device.yaml"
        text = path.read_text(encoding="utf-8")
        start = text.index("return esphome::esp32::crash_handler_has_data();")
        end = text.find("    - priority:", start)
        handler = text[start:end if end >= 0 else len(text)]
        assert "esphome::esp32::crash_handler_clear();" in handler, (
            f"{slug}: crash restart must clear the saved crash report"
        )
        assert "App.reboot();" in handler, (
            f"{slug}: crash restart must bypass safe-shutdown counter clearing"
        )
        assert ".mark_successful();" not in handler, (
            f"{slug}: crash restart must not reset the failed-boot counter"
        )
        assert "App.safe_reboot();" not in handler, (
            f"{slug}: crash restart must preserve the failed-boot counter"
        )


def test_square_s3_reapplies_clock_bar_after_screen_changes() -> None:
    slug = "guition-esp32-s3-4848s040"
    sensors = (ROOT / "devices" / slug / "device" / "sensors.yaml").read_text(encoding="utf-8")
    device = (ROOT / "devices" / slug / "device" / "device.yaml").read_text(encoding="utf-8")
    assert (
        "- lambda: 'grid_run_board(GridBoardOperation::REBUILD);'\n"
        "      - script.execute: clock_bar_apply"
    ) in sensors, "S3 grid refresh must rebuild safely and reapply the fixed clock bar"
    assert (
        "grid_run_board(GridBoardOperation::INITIAL_SUBPAGES);\n"
        "            // END GENERATED PHASE 2 GRID WIRING\n"
        "        - script.execute: clock_bar_apply"
    ) in sensors, "S3 boot setup must reapply the fixed clock bar after subpages are created"
    assert (
        "- script.execute: apply_screen_rotation\n"
        "        - script.execute: clock_bar_apply"
    ) in device, "S3 restored rotation must reapply the fixed clock bar"
    assert (
        "rotation_refresh_script: clock_bar_apply"
    ) in device, "S3 rotation changes must reapply the fixed clock bar"


def test_ten_inch_reveals_the_rotated_boot_frame() -> None:
    gate = (ROOT / "common/device/boot_rotation_backlight.yaml").read_text(encoding="utf-8")
    assert gate.index("if (!id(boot_rotation_frame_ready)) return;") < gate.index(
        "id(panel_backlight_pwm).set_level(state);")
    assert gate.index("read_committed_boot_rotation()") < gate.index("boot_configuration_settled()")
    ordered = ("boot_configuration_settled()", "script.execute: apply_screen_rotation",
               "lv_refr_now(nullptr);", "id(boot_rotation_frame_ready) = true;",
               "id(gpio_backlight_pwm).set_level(id(boot_backlight_level));")
    assert [gate.index(step) for step in ordered] == sorted(gate.index(step) for step in ordered)
    update = (ROOT / "common/addon/firmware_update.yaml").read_text(encoding="utf-8")
    completion = update.split("  - id: show_update_complete_next_boot", 1)[1].split("  - id: show_update_failed", 1)[0]
    after_delay = completion.split("- delay: 4s", 1)[1]
    assert after_delay.index("lv_scr_act() == id(loading_page)->obj") < after_delay.index(
        "- lvgl.page.show: loading_page")
    for suffix in ("", "-v2", "-v3"):
        slug = f"guition-esp32-p4-jc8012p4a1{suffix}"
        device = (ROOT / "devices" / slug / "device/device.yaml").read_text(encoding="utf-8")
        assert "boot_rotation_backlight.yaml" in device, f"{slug}: gate backlight at boot"
        assert "id: panel_backlight_pwm" in device and "output: gpio_backlight_pwm" in device
        assert "restore_mode: ALWAYS_OFF" in device


def test_rotation_refresh_rebuilds_subpages() -> None:
    slugs = (
        "guition-esp32-p4-jc1060p470",
        "guition-esp32-p4-jc1060p470-v2",
        "guition-esp32-p4-jc1060p470-v3",
        "guition-esp32-p4-jc4880p443",
        "guition-esp32-p4-jc8012p4a1",
        "guition-esp32-p4-jc8012p4a1-v2",
        "esp32-p4-86",
        "guition-esp32-s3-4848s040",
    )
    for slug in slugs:
        sensors = (ROOT / "devices" / slug / "device" / "sensors.yaml").read_text(encoding="utf-8")
        refresh_script = sensors.split("  - id: refresh_button_grid", 1)[1].split(
            "  - id: refresh_subpage_grid", 1)[0]
        assert "grid_run_board(GridBoardOperation::REBUILD)" in refresh_script, (
            f"{slug}: rotation refresh must rebuild secondary cards safely"
        )
    rotation = (ROOT / "common/device/screen_rotation_select.yaml").read_text(encoding="utf-8")
    assert "restore_value: false" in rotation and "optimistic: false" in rotation
    assert "ScalarSetting::SCREEN_ROTATION" in rotation
    assert rotation.index("script.execute: apply_screen_rotation") < rotation.index(
        "script.execute: ${rotation_refresh_script}"
    )
    for slug, profile in load_device_profiles().items():
        if not profile["rotation"].get("enabled"):
            continue
        device = (ROOT / "devices" / slug / "device/device.yaml").read_text(encoding="utf-8")
        assert "file: ../../../common/device/screen_rotation_select.yaml" in device
        assert "file: ../../../common/device/display_rotation_action.yaml" in device
        expected = "clock_bar_apply" if slug in ("esp32-p4-86", "guition-esp32-s3-4848s040") else "refresh_button_grid"
        assert f"rotation_refresh_script: {expected}" in device
        offset = 180
        if slug == "esp32-p4-86":
            offset = 0
        elif slug.startswith("guition-esp32-p4-jc8012p4a1"):
            offset = 90
        assert f"hardware_rotation_offset: {offset}" in device


def test_local_display_header_has_no_ha_bindings() -> None:
    for device in generate_device_slots.slot_devices():
        slug = device["slug"]
        sensors = (ROOT / "devices" / slug / "device" / "sensors.yaml").read_text(encoding="utf-8")
        scripts, boot = sensors.split("\nesphome:", 1)
        binding = scripts.split("  - id: refresh_display_sensor_subscriptions\n", 1)[1]
        assert "script.execute: refresh_display_sensor_subscriptions" in boot
        assert sensors.count("grid_refresh_local_header(") == 1, f"{slug}: preserve shared local header registration"
        for retired in ("presence_sensor_entity", "screen_schedule_sensor_entity",
                        "media_player_sleep_prevention_entity", "ha_reannounce_state_subscriptions"):
            assert retired not in binding, f"{slug}: retired {retired} must not reconnect"


def test_seven_inch_width_compensation_rotates_with_screen() -> None:
    profiles = load_device_profiles()
    for slug in (
        "guition-esp32-p4-jc1060p470",
        "guition-esp32-p4-jc1060p470-v2",
        "guition-esp32-p4-jc1060p470-v3",
    ):
        profile = profiles[slug]
        assert profile["rotation"]["rotateWidthCompensation"], (
            f"{slug}: portrait rotation must move pixel compensation to the rotated axis"
        )
        assert profile["firmware"]["display"]["widthCompensationPercent"] == 95, (
            f"{slug}: 7-inch pixel compensation must remain at 95%"
        )
        assert profile["firmware"]["display"]["textWidthCompensationPercent"] == 100, (
            f"{slug}: 7-inch text must retain its natural proportions"
        )
        sensors = (ROOT / "devices" / slug / "device" / "sensors.yaml").read_text(encoding="utf-8")
        assert "cfg.width_compensation_percent = 95;" in sensors, (
            f"{slug}: generated firmware is missing 7-inch pixel compensation"
        )
        assert "cfg.width_compensation_vertical = portrait;" in sensors, (
            f"{slug}: generated firmware does not rotate the compensation axis in portrait"
        )
        assert "apply_text_width_compensation(id(display_time));" in sensors, (
            f"{slug}: clock-bar text must use the independent text compensation policy"
        )


def test_subpage_config_changes_schedule_live_refresh() -> None:
    templates = {
        "common/config/button_template.yaml": 8,
        "common/config/button_template_4chunk.yaml": 4,
    }
    for relative_path, subpage_config_count in templates.items():
        text = (ROOT / relative_path).read_text(encoding="utf-8")
        assert text.count("- script.execute: refresh_subpage_grid") == subpage_config_count + 1, (
            f"{relative_path}: the parent and every subpage config chunk must refresh the secondary page"
        )

    for sensors_path in sorted((ROOT / "devices").glob("*/device/sensors.yaml")):
        sensors = sensors_path.read_text(encoding="utf-8")
        assert "  - id: refresh_subpage_grid" in sensors, (
            f"{sensors_path}: missing secondary-page refresh script"
        )
        refresh_script = sensors.split("  - id: refresh_subpage_grid", 1)[1].split("\nesphome:", 1)[0]
        assert "grid_run_board(GridBoardOperation::REBUILD)" in refresh_script, (
            f"{sensors_path}: secondary-page refresh must rebuild card subscriptions"
        )

    grid_runtime = (ROOT / "components/espdesktop/button_grid_grid.h").read_text(encoding="utf-8")
    assert "inline bool grid_rebuild_all(" in grid_runtime, (
        "secondary-page refresh must use the full runtime cleanup path"
    )
    assert "navigation_active_subpage_slot()" in grid_runtime, (
        "secondary-page refresh must restore the page that was active before rebuilding"
    )


def web_screen_width_percent(profile: dict) -> float:
    width = str(profile["web"]["screen"]["width"]).strip()
    assert width.endswith("%"), f"{profile['public']['name']}: web screen width must be a percentage"
    return float(width[:-1])


def parse_resolution(profile: dict) -> tuple[int, int]:
    resolution = str(profile["public"]["resolution"]).strip()
    match = re.fullmatch(r"([1-9]\d*)\s*x\s*([1-9]\d*)", resolution)
    assert match, f"{profile['slug']}: public resolution must look like '1024 x 600'"
    return int(match.group(1)), int(match.group(2))


def parse_aspect(profile: dict, key_path: str, value: str) -> tuple[int, int]:
    match = re.fullmatch(r"([1-9]\d*)/([1-9]\d*)", str(value).strip())
    assert match, f"{profile['slug']}: {key_path} must look like '1024/600'"
    return int(match.group(1)), int(match.group(2))


def orientation_for(width: int, height: int) -> str:
    if width == height:
        return "Square"
    return "Landscape" if width > height else "Portrait"


def assert_same_ratio(slug: str, label: str, left: tuple[int, int], right: tuple[int, int]) -> None:
    assert left[0] * right[1] == left[1] * right[0], (
        f"{slug}: {label} must match the public screen resolution"
    )


def test_web_screen_aspect_matches_public_resolution() -> None:
    profiles = load_device_profiles()
    for slug, profile in profiles.items():
        resolution = parse_resolution(profile)
        assert profile["public"]["orientation"] == orientation_for(*resolution), (
            f"{slug}: public orientation must match public resolution"
        )
        screen = parse_aspect(profile, "web.screen.aspect", profile["web"]["screen"]["aspect"])
        assert_same_ratio(slug, "web.screen.aspect", screen, resolution)

        portrait = profile["web"].get("portrait")
        if portrait:
            portrait_screen = parse_aspect(
                profile,
                "web.portrait.screen.aspect",
                portrait["screen"]["aspect"],
            )
            assert_same_ratio(
                slug,
                "web.portrait.screen.aspect",
                portrait_screen,
                (resolution[1], resolution[0]),
            )


def test_web_card_geometry_matches_firmware() -> None:
    profiles = load_device_profiles()
    for slug, profile in profiles.items():
        substitutions = profile["firmware"]["package"]["substitutions"]
        width = float(substitutions["screen_width"].strip('"'))
        gap = float(substitutions["main_page_card_gap"].strip('"'))
        radius = float(substitutions["radius"].removesuffix("px"))
        for field, web_value, expected in (
            ("grid.gap", profile["web"]["grid"]["gap"], gap),
            ("btn.radius", profile["web"]["btn"]["radius"], radius),
            ("emptyCell.radius", profile["web"]["emptyCell"]["radius"], radius),
        ):
            preview_pixels = float(web_value) * width / 100.0
            assert abs(preview_pixels - expected) <= 0.0001, (
                f"{slug}: web.{field} must scale to the firmware's {expected}px"
            )


def test_setup_icon_glyphs() -> None:
    glyphs = (ROOT / "common" / "assets" / "icon_glyphs.yaml").read_text(encoding="utf-8")
    for glyph, icon_name in REQUIRED_SETUP_ICON_GLYPHS.items():
        assert glyph in glyphs, f"shared icon font missing {icon_name} for OTA update screen"
    for glyph, icon_name in REQUIRED_LIGHT_CONTROL_ICON_GLYPHS.items():
        assert glyph in glyphs, f"shared icon font missing {icon_name} for light control modal"


def test_climate_card_icon_glyphs() -> None:
    icons = read_json(ROOT / "common" / "assets" / "icons.json")
    icon_by_name = {icon["name"]: icon for icon in icons["icons"]}
    glyphs = (ROOT / "common" / "assets" / "climate_card_icon_glyphs.yaml").read_text(encoding="utf-8")

    for icon_name in sorted(REQUIRED_CLIMATE_CARD_ICON_NAMES):
        icon = icon_by_name[icon_name]
        glyph = rf'"\U{icon["codepoint"]:>08s}"'
        assert glyph in glyphs, f"climate card icon font missing {icon_name}"

    for font_path in sorted((ROOT / "devices").glob("*/device/fonts.yaml")):
        text = font_path.read_text(encoding="utf-8")
        rel = font_path.relative_to(ROOT)
        card_match = re.search(
            r"id: font_icon_card\n\s*size: \d+\n\s*bpp: \d+\n\s*glyphs: !include (.+)",
            text,
        )
        assert card_match, f"{rel}: missing font_icon_card"
        assert card_match.group(1).strip().endswith("common/assets/climate_card_icon_glyphs.yaml"), (
            f"{rel}: font_icon_card should use climate_card_icon_glyphs.yaml"
        )






def test_grid_phase2_uses_cleaned_spanned_layout() -> None:
    grid = (ROOT / "components" / "espdesktop" / "button_grid_grid.h").read_text(encoding="utf-8")
    match = re.search(
        r"inline void grid_phase2\([\s\S]*?ESP_LOGI\(\"sensors\", \"Phase 2: done",
        grid,
    )
    assert match, "shared grid phase 2 is missing"
    body = match.group(0)
    assert "OrderResult parsed, order;" in body and "clear_spanned_cells(parsed, NS, COLS, order);" in body, (
        "phase 2 must bind weather/card state using the same cleaned spanned layout as the preview"
    )
    assert "int idx = order.positions[pos];" in body, (
        "phase 2 must skip grid cells covered by larger cards"
    )


def test_card_label_line_clamp_matches_preview_on_subpages() -> None:
    grid = (ROOT / "components" / "espdesktop" / "button_grid_grid.h").read_text(encoding="utf-8")
    assert "lv_obj_set_height(label, LV_SIZE_CONTENT);" in grid, (
        "short card labels must retain their natural height and bottom alignment"
    )
    assert "lv_obj_set_style_max_height(label, max_height, LV_PART_MAIN);" in grid, (
        "card labels must clip only after reaching the configured line limit"
    )
    assert "apply_card_label_line_clamp(back_slot.text_lbl, cfg, sp_ord.back_row_span);" in grid, (
        "subpage back labels must follow the configured line limit"
    )
    assert "refresh_card_layout(sub_slot, sb_cfg, cfg, rs, cs);" in grid, (
        "subpage card labels must follow the configured line limit before card-specific geometry is restored"
    )


def test_spanned_cards_refresh_after_clock_bar_padding_changes() -> None:
    clock_bar = (ROOT / "components" / "espdesktop" / "clock_bar.h").read_text(encoding="utf-8")
    layout = (ROOT / "components" / "espdesktop" / "button_grid_layout.h").read_text(encoding="utf-8")
    grid = (ROOT / "components" / "espdesktop" / "button_grid_grid.h").read_text(encoding="utf-8")
    assert "struct ClockBarResponsiveGridCard" in clock_bar, (
        "spanned card dimensions must be tracked outside the one-time grid placement pass"
    )
    assert "clock_bar_refresh_responsive_grid_cards(page);" in clock_bar, (
        "clock-bar padding changes must resize wide/tall/large cards on the affected page"
    )
    assert "clock_bar_register_responsive_grid_card(" in layout, (
        "wide/tall/large cards must register their measured grid span"
    )
    assert "clock_bar_clear_responsive_grid_cards(main_page_obj);" in grid, (
        "main-grid refreshes must replace old responsive card registrations"
    )


def test_firmware_matrices(profile_slugs: list[str]) -> None:
    profiles = load_device_profiles()
    release = device_matrix.release_matrix(profiles)
    nightly = device_matrix.nightly_matrix(profiles)
    pr = device_matrix.pr_matrix(profiles)
    assert_profile_slugs(load_firmware_release_devices(), [entry["slug"] for entry in release["include"]], "release matrix")
    assert_profile_slugs(profile_slugs, [entry["slug"] for entry in nightly["include"]], "nightly matrix")
    pr_chips = [profiles[entry["slug"]]["firmware"]["build"]["chip"] for entry in pr["include"]]
    expected_chips = {profile["firmware"]["build"]["chip"] for profile in profiles.values()}
    assert set(pr_chips) == expected_chips, "PR matrix does not cover every chip family"


def test_public_firmware_slugs(profile_slugs: list[str]) -> None:
    assert sorted(load_release_devices()) == check_public_firmware.load_slugs(ROOT / "devices" / "manifest.json")


def main() -> int:
    profiles = load_device_profiles()
    profile_slugs = list(profiles.keys())
    assert profile_slugs == compatibility_required_slugs(), "current compatibility device slug fixture is stale"
    test_public_device_capabilities(profile_slugs)
    test_generated_web(profiles)
    test_web_server_request_limits()
    test_s3_low_heap_policy()
    test_companion_startup_order()
    test_zero_image_capacity_disables_all_image_card_pickers(profiles)
    test_s3_exposes_camera_and_media_cover_art(profiles)
    test_generated_yaml(profiles)
    test_v3_release_configuration()
    test_jc4880p443_v3_configuration()
    test_factory_packages(profiles)
    test_ota_preserves_deployed_partition_layouts()
    test_upgrades_do_not_reset_saved_panel_config()
    test_p4_crash_restart_preserves_safe_mode_counter()
    test_square_s3_reapplies_clock_bar_after_screen_changes()
    test_ten_inch_reveals_the_rotated_boot_frame()
    test_rotation_refresh_rebuilds_subpages()
    test_local_display_header_has_no_ha_bindings()
    test_seven_inch_width_compensation_rotates_with_screen()
    test_subpage_config_changes_schedule_live_refresh()
    test_web_screen_aspect_matches_public_resolution()
    test_web_card_geometry_matches_firmware()
    test_setup_icon_glyphs()
    test_s3_exposes_weather_forecasts(profiles)
    test_grid_phase2_uses_cleaned_spanned_layout()
    test_card_label_line_clamp_matches_preview_on_subpages()
    test_spanned_cards_refresh_after_clock_bar_padding_changes()
    test_firmware_matrices(profile_slugs)
    test_public_firmware_slugs(profile_slugs)
    print("Device profile cross-checks passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

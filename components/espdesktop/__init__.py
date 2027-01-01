"""ESPHome external component stub for espdesktop.

Registers the early panel identity component, central EspDesktopApp component,
and include path for compatibility headers used by device YAML.
EspDesktopApp owns long-lived firmware services while YAML continues to supply
device-specific wiring.
"""
from esphome import automation
import esphome.codegen as cg
from esphome.components.esp32 import (
    VARIANT_ESP32P4,
    VARIANT_ESP32S3,
    add_idf_sdkconfig_option,
    get_esp32_variant,
)
from esphome.components import switch, text
import esphome.config_validation as cv
from esphome.const import CONF_ID, __version__
from esphome.core import CORE, CoroPriority, coroutine_with_priority
import os

CODEOWNERS = ["@jtenniswood"]
AUTO_LOAD = ["mdns", "json", "socket"]
ESPHOME_VERSION = cv.Version.parse(__version__)

CONF_PANEL_CONFIG = "panel_config"
CONF_DISPLAY_POWER = "display_power"
CONF_DEVICE_PROFILE = "device_profile"
CONF_BUTTON_ORDER = "button_order"
CONF_BUTTON_ON_COLOR = "button_on_color"
CONF_BUTTONS = "buttons"
CONF_CONFIG = "config"
CONF_SUBPAGE_CHUNKS = "subpage_chunks"
CONF_SPECIAL_PAGE_CHUNKS = "special_page_chunks"
CONF_STORAGE = "storage"
CONF_ON_LAYOUT_CHANGED = "on_layout_changed"
CONF_WEB_AUTH_USERNAME = "web_auth_username"
CONF_WEB_AUTH_PASSWORD = "web_auth_password"

espdesktop_ns = cg.global_ns.namespace("espdesktop")
EspDesktopApp = espdesktop_ns.class_("EspDesktopApp", cg.Component)
PanelIdentity = espdesktop_ns.class_("PanelIdentity", cg.Component)
ResetBoot = espdesktop_ns.namespace("reset").class_("ResetBoot", cg.Component)

PANEL_CONFIG_BUTTON_SCHEMA = cv.Schema(
    {
        cv.Required(CONF_CONFIG): cv.use_id(text.Text),
        cv.Required(CONF_SUBPAGE_CHUNKS): cv.All(
            cv.ensure_list(cv.use_id(text.Text)), cv.Length(min=4, max=8)
        ),
    }
)

PANEL_CONFIG_SCHEMA = cv.Schema(
    {
        cv.Required(CONF_DEVICE_PROFILE): cv.string_strict,
        cv.Optional(CONF_ON_LAYOUT_CHANGED): automation.validate_automation(single=True),
        cv.Required(CONF_BUTTON_ORDER): cv.use_id(text.Text),
        cv.Optional(CONF_BUTTON_ON_COLOR): cv.use_id(text.Text),
        cv.Optional(CONF_SPECIAL_PAGE_CHUNKS): cv.All(
            cv.ensure_list(cv.use_id(text.Text)), cv.Length(min=4, max=8)
        ),
        cv.Required(CONF_BUTTONS): cv.All(
            cv.ensure_list(PANEL_CONFIG_BUTTON_SCHEMA), cv.Length(min=1, max=32)
        ),
        cv.Optional(CONF_STORAGE, default="nvs"): cv.one_of(
            "nvs", "card_images", "expanded_card_images", lower=True
        ),
    }
)

CONFIG_SCHEMA = cv.Schema(
    {
        cv.GenerateID(CONF_ID): cv.declare_id(EspDesktopApp),
        cv.GenerateID("identity_id"): cv.declare_id(PanelIdentity),
        cv.GenerateID("reset_boot_id"): cv.declare_id(ResetBoot),
        cv.Optional(CONF_PANEL_CONFIG): PANEL_CONFIG_SCHEMA,
        cv.Optional(CONF_DISPLAY_POWER): cv.use_id(switch.Switch),
        cv.Optional(CONF_WEB_AUTH_USERNAME, default=""): cv.string_strict,
        cv.Optional(CONF_WEB_AUTH_PASSWORD, default=""): cv.sensitive(cv.string_strict),
    }
).extend(cv.COMPONENT_SCHEMA)


def _empty_template_preference_ids(text_configs):
    """Only missing preferences which the pinned SDK restores as empty."""
    return {
        str(entry[CONF_ID])
        for entry in text_configs
        if entry.get("platform") == "template"
        and entry.get("restore_value", False)
        and entry.get("initial_value", "") == ""
        and "lambda" not in entry
    }


@coroutine_with_priority(CoroPriority.DIAGNOSTICS)
async def to_code(config):
    native_api = "api" in CORE.config and "companion" in CORE.config
    if native_api:
        cg.add_define("USE_ESPDESKTOP_NATIVE_CARD_BUTTONS")
        cg.add_global(cg.RawStatement(
            '#include "esphome/components/espdesktop/native_api_setting.h"'
        ), prepend=True)
        # The opt-in panels support one first-level subpage per root slot
        # and reserve one slot for Back on each subpage. The firmware checks
        # this count against the device's UI limits at compile time.
        slots = len(config[CONF_PANEL_CONFIG][CONF_BUTTONS])
        subpage_cards = slots - 1
        capacity = slots + slots * subpage_cards + slots * subpage_cards * subpage_cards
        cg.add_define("ESPDESKTOP_NATIVE_CARD_BUTTON_CAPACITY", capacity)
        if ESPHOME_VERSION >= cv.Version(2026, 12, 0):
            from esphome.core import app_lists

            # Generated App lists require link-time addresses. Keep the button
            # objects in PSRAM and populate them before ESPHome starts setup.
            namespace = espdesktop_ns.namespace("home_assistant")
            add_idf_sdkconfig_option("CONFIG_SPIRAM_ALLOW_BSS_SEG_EXTERNAL_MEMORY", True)
            cg.add(namespace.initialize_native_card_button_pool())
            addresses = CORE.data.setdefault("static_pointer_addresses", {})
            for index in range(capacity):
                var = cg.MockObj(f"espdesktop_native_card_button_{index}", "->")
                addresses[str(var.base)] = (
                    "reinterpret_cast<esphome::button::Button *>("
                    f"{namespace}::native_card_button_storage[{index}].bytes)"
                )
                app_lists.add_entity("button", var)
        else:
            for _ in range(capacity):
                CORE.register_platform_component("button", None)
    if "lvgl" in CORE.config:
        from esphome.components.lvgl.defines import add_lv_use

        # App icons and image cards create their LVGL widgets at runtime.
        add_lv_use("image")

    # Run before safe_mode's early return and before any preference consumers.
    if CORE.config.get("preferences", {}).get("rtc_storage", False):
        raise cv.Invalid("EspDesktop reset requires flash preferences; remove preferences.rtc_storage")
    if ESPHOME_VERSION >= cv.Version(2026, 12, 0):
        from esphome.components.ota import request_ota_state_listeners

        request_ota_state_listeners()
    else:
        cg.add_define("USE_OTA_STATE_LISTENER")
    for operation in ("begin", "end", "abort"):
        cg.add_build_flag(f"-Wl,--wrap=esp_ota_{operation}")
    if "esp32_hosted" in CORE.config:
        cg.add_build_flag("-Wl,--wrap=esp_hosted_slave_ota_begin")
    cg.add_global(cg.RawStatement('#include "esphome/components/espdesktop/device_reset.h"'), prepend=True)
    compiled_networks = bool(CORE.config.get("wifi", {}).get("networks", []))
    # Directly configured ESPHome web authentication must protect our native
    # endpoints too, even when the convenience auth add-on was not included.
    web_auth = CORE.config.get("web_server", {}).get("auth", {})
    username = web_auth.get("username", config[CONF_WEB_AUTH_USERNAME])
    password = web_auth.get("password", config[CONF_WEB_AUTH_PASSWORD])
    cg.add(espdesktop_ns.namespace("reset").early_startup(
        compiled_networks, username, password))
    reset_boot = cg.new_Pvariable(config["reset_boot_id"])
    await cg.register_component(reset_boot, {})
    identity = cg.new_Pvariable(config["identity_id"])
    await cg.register_component(identity, config)
    cg.add(identity.set_web_auth_credentials(username, password))
    var = cg.new_Pvariable(config[CONF_ID])
    await cg.register_component(var, config)
    if native_api and CONF_DISPLAY_POWER in config:
        cg.add(var.set_display_power_entity(await cg.get_variable(config[CONF_DISPLAY_POWER])))
    cg.add(var.set_web_auth_credentials(username, password))

    panel_config = config.get(CONF_PANEL_CONFIG)
    if panel_config is not None:
        # Every translation unit includes these generated defines through the
        # component header, so the application's field layout stays consistent.
        cg.add_define(
            "ESPDESKTOP_PANEL_CONFIG_TEXT_SLOT_COUNT", len(panel_config[CONF_BUTTONS])
        )
        cg.add_define(
            "ESPDESKTOP_PANEL_CONFIG_TEXT_CHUNK_COUNT",
            max(
                len(button[CONF_SUBPAGE_CHUNKS])
                for button in panel_config[CONF_BUTTONS]
            ),
        )
        if panel_config[CONF_STORAGE] != "nvs":
            cg.add(var.set_panel_config_card_images_storage(True))
        if panel_config[CONF_STORAGE] == "expanded_card_images":
            cg.add_define("ESPDESKTOP_EXPANDED_PANEL_CONFIG")
        cg.add(var.set_panel_config_device_profile(panel_config[CONF_DEVICE_PROFILE]))
        if CONF_ON_LAYOUT_CHANGED in panel_config:
            await automation.build_automation(
                var.get_layout_changed_trigger(), [], panel_config[CONF_ON_LAYOUT_CHANGED]
            )
        cg.add_define("ESPDESKTOP_UI_PROFILE_" + panel_config[CONF_DEVICE_PROFILE].replace("-", "_").upper())
        button_order = await cg.get_variable(panel_config[CONF_BUTTON_ORDER])
        cg.add(var.set_panel_config_button_order(button_order))
        if CONF_BUTTON_ON_COLOR in panel_config:
            button_on_color = await cg.get_variable(panel_config[CONF_BUTTON_ON_COLOR])
            cg.add(var.set_panel_config_button_on_color(button_on_color))
        if CONF_SPECIAL_PAGE_CHUNKS in panel_config:
            special_page_chunks = [
                await cg.get_variable(source)
                for source in panel_config[CONF_SPECIAL_PAGE_CHUNKS]
            ]
            cg.add(var.set_panel_config_special_page(*special_page_chunks))
        referenced_texts = [panel_config[CONF_BUTTON_ORDER]]
        if CONF_BUTTON_ON_COLOR in panel_config:
            referenced_texts.append(panel_config[CONF_BUTTON_ON_COLOR])
        for slot, button_sources in enumerate(panel_config[CONF_BUTTONS], start=1):
            button = await cg.get_variable(button_sources[CONF_CONFIG])
            subpages = [
                await cg.get_variable(source)
                for source in button_sources[CONF_SUBPAGE_CHUNKS]
            ]
            cg.add(var.set_panel_config_button(slot, button, *subpages))
            referenced_texts.extend(
                [button_sources[CONF_CONFIG], *button_sources[CONF_SUBPAGE_CHUNKS]]
            )
        empty_defaults = _empty_template_preference_ids(CORE.config.get("text", []))
        for source in referenced_texts:
            if str(source) in empty_defaults:
                cg.add(var.set_panel_config_text_empty_default(await cg.get_variable(source)))

    for update_config in CORE.config.get("update", []):
        update_entity = await cg.get_variable(update_config[CONF_ID])
        cg.add(espdesktop_ns.namespace("reset").watch_update(update_entity))

    # ESPHome's native ESP-IDF generator only forwards -D and -W entries from
    # esphome.build_flags. Route this required S3 compiler option through the
    # dedicated C++ flag channel as well so generated main.cpp receives it.
    if get_esp32_variant() == VARIANT_ESP32S3:
        cg.add_cxx_build_flag("-mtext-section-literals")

    comp_dir = os.path.dirname(os.path.abspath(__file__))
    comp_include_dir = comp_dir.replace("\\", "/")
    cg.add_global(
        cg.RawStatement('#include "esphome/components/espdesktop/espdesktop_app.h"'),
        prepend=True,
    )
    cg.add_build_flag(f"-I{comp_dir}")
    cg.add_global(cg.RawStatement(f'#include "{comp_include_dir}/clock_bar.h"'), prepend=True)
    cg.add_global(cg.RawStatement(f'#include "{comp_include_dir}/backlight.h"'), prepend=True)
    cg.add_global(cg.RawStatement('#include "esphome/components/espdesktop/wifi_setup_message.h"'), prepend=True)
    cg.add_global(
        cg.RawStatement('#include "esphome/components/espdesktop/theme_settings.h"'),
        prepend=True,
    )
    cg.add_global(cg.RawStatement(f'#include "{comp_include_dir}/cover_art.h"'), prepend=True)

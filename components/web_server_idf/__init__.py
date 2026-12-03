from pathlib import Path

from esphome.components.esp32 import (
    add_extra_build_file,
    add_idf_sdkconfig_option,
    include_builtin_idf_component,
)
import esphome.config_validation as cv
from esphome.const import __version__
from esphome.core import CORE
from esphome.helpers import write_file_if_changed

CODEOWNERS = ["@dentra"]
USE_LEGACY_WEB_OTA = cv.Version.parse(__version__) < cv.Version(2026, 11, 0)
USE_UPSTREAM_EVENT_SOURCE = cv.Version.parse(__version__) >= cv.Version(2026, 12, 0)

CONFIG_SCHEMA = cv.All(
    cv.Schema({}),
    cv.only_on_esp32,
)

AUTO_LOAD = ["web_server"]


def require_plain_http(_consumer: str) -> None:
    """ESPHome 2026.12 calls this hook. This server only serves plain HTTP."""


def FILTER_SOURCE_FILES():
    # ESPHome 2026.11 handles interrupted uploads through onDisconnect().
    return [] if USE_LEGACY_WEB_OTA else ["ota_web_server.cpp"]


def _web_ota_source_filter(previous):
    # Keep the upstream schema/header and replace only the implementation that
    # lacks AsyncWebHandler's explicit cancellation hook.
    def excluded_sources():
        return [*(previous() if previous else []), "ota_web_server.cpp"]

    return excluded_sources



def _add_event_source_compatibility():
    """Keep the editor's layout updates and hide unused card slots in ESPHome's SSE."""
    from esphome.components import web_server

    source = Path(web_server.__file__).with_name("event_source.cpp").read_text(encoding="utf-8")
    changes = (
        (
            "namespace esphome::web_server {\n",
            """namespace esphome::web_server {

extern "C" bool espdesktop_native_configuration_generation(uint32_t *generation) __attribute__((weak));
extern "C" bool espdesktop_is_unassigned_card_button(const void *source) __attribute__((weak));
""",
        ),
        (
            "  // One step per loop; refusals retry next pass\n",
            r"""  uint32_t generation = 0;
  if (this->entities_iterator_.completed() && espdesktop_native_configuration_generation &&
      espdesktop_native_configuration_generation(&generation) &&
      (!this->configuration_generation_sent_ || this->configuration_generation_ != generation)) {
    char payload[40];
    const int length = std::snprintf(payload, sizeof(payload), "{\"generation\":%lu}",
                                     static_cast<unsigned long>(generation));
    if (this->try_send_nodefer(payload, length, "panel-config")) {
      this->configuration_generation_ = generation;
      this->configuration_generation_sent_ = true;
    }
  }
  // One step per loop; refusals retry next pass
""",
        ),
        (
            "  // Let the detail_all listing finish before bare state events,",
            """  if (detail_all && espdesktop_is_unassigned_card_button && espdesktop_is_unassigned_card_button(source))
    return;
  // Let the detail_all listing finish before bare state events,""",
        ),
    )
    for before, after in changes:
        if source.count(before) != 1:
            raise cv.Invalid("ESPHome's event source changed. Review the EspDesktop SSE compatibility patch.")
        source = source.replace(before, after)
    # ESPHome copies extra build files after staging the original sources.
    staged = Path(CORE.relative_build_path("espdesktop_event_source.cpp"))
    write_file_if_changed(staged, source)
    add_extra_build_file("src/esphome/components/web_server/event_source.cpp", staged)


async def to_code(config):
    if USE_UPSTREAM_EVENT_SOURCE:
        _add_event_source_compatibility()
    if USE_LEGACY_WEB_OTA:
        from esphome.components.web_server import ota as web_server_ota

        web_server_ota.FILTER_SOURCE_FILES = _web_ota_source_filter(
            getattr(web_server_ota, "FILTER_SOURCE_FILES", None)
        )
    # ESPHome excludes these IDF components from native builds unless a
    # component explicitly requests them. This component includes their
    # headers directly and links against their implementations.
    include_builtin_idf_component("esp_http_server")
    include_builtin_idf_component("esp-tls")

    # Increase the maximum supported size of headers section in HTTP request packet to be processed by the server
    add_idf_sdkconfig_option("CONFIG_HTTPD_MAX_REQ_HDR_LEN", 4096)

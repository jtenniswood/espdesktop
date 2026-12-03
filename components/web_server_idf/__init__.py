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

    web_server_dir = Path(web_server.__file__).parent
    _stage_web_source(web_server_dir, "event_source.cpp", (
        (
            "namespace esphome::web_server {\n",
            """namespace esphome::web_server {

extern "C" bool espdesktop_native_configuration_generation(uint32_t *generation) __attribute__((weak));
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
    ))
    _stage_web_source(web_server_dir, "list_entities.cpp", (
        (
            "namespace esphome::web_server {\n",
            """namespace esphome::web_server {

extern "C" bool espdesktop_is_unassigned_card_button(const void *source) __attribute__((weak));
""",
        ),
        (
            "bool ListEntitiesIterator::on_button(button::Button *obj) {\n",
            """bool ListEntitiesIterator::on_button(button::Button *obj) {
  if (espdesktop_is_unassigned_card_button && espdesktop_is_unassigned_card_button(obj)) {
    // Reserved positions are consecutive. Skip them in one iteration so the
    // editor can receive the remaining entities without waiting for each slot.
    const auto buttons = App.get_buttons();
    while (size_t(this->at_) + 1 < buttons.size() &&
           espdesktop_is_unassigned_card_button(buttons[this->at_ + 1])) {
      ++this->at_;
    }
    return true;
  }
""",
        ),
    ))


def _stage_web_source(source_dir, filename, changes):
    source = (source_dir / filename).read_text(encoding="utf-8")
    for before, after in changes:
        if source.count(before) != 1:
            raise cv.Invalid(f"ESPHome changed {filename}. Review the EspDesktop SSE compatibility patch.")
        source = source.replace(before, after)
    # ESPHome copies extra build files after staging the original sources.
    staged = Path(CORE.relative_build_path(f"espdesktop_{filename}"))
    write_file_if_changed(staged, source)
    add_extra_build_file(f"src/esphome/components/web_server/{filename}", staged)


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

from esphome.components.esp32 import (
    add_idf_sdkconfig_option,
    include_builtin_idf_component,
)
import esphome.config_validation as cv
from esphome.const import __version__
from esphome.types import ConfigType

CODEOWNERS = ["@dentra"]
ESPHOME_VERSION = cv.Version.parse(__version__)
USE_LEGACY_WEB_OTA = ESPHOME_VERSION < cv.Version(2026, 11, 0)
HTTPD_CONTROL_UDP_SOCKETS = 2


def require_plain_http(consumer: str) -> None:
    """The EspDesktop listener already requires plain HTTP."""


def consume_ssl_sockets(config: ConfigType) -> ConfigType:
    raise cv.Invalid("The EspDesktop web server does not support HTTPS")

CONFIG_SCHEMA = cv.All(
    cv.Schema({}),
    cv.only_on_esp32,
)

if ESPHOME_VERSION >= cv.Version(2026, 12, 0):
    from esphome.components import socket

    CONFIG_SCHEMA = cv.All(
        CONFIG_SCHEMA,
        socket.consume_sockets(HTTPD_CONTROL_UDP_SOCKETS, "web_server_idf", socket.SocketType.UDP),
    )

AUTO_LOAD = ["web_server"]


def FILTER_SOURCE_FILES():
    # ESPHome 2026.11 handles interrupted uploads through onDisconnect().
    excluded = [] if USE_LEGACY_WEB_OTA else ["ota_web_server.cpp"]
    if ESPHOME_VERSION < cv.Version(2026, 12, 0):
        excluded.extend(("event_source_2026_12.cpp", "list_entities_2026_12.cpp"))
    return excluded


def _web_ota_source_filter(previous):
    # Keep the upstream schema/header and replace only the implementation that
    # lacks AsyncWebHandler's explicit cancellation hook.
    def excluded_sources():
        return [*(previous() if previous else []), "ota_web_server.cpp"]

    return excluded_sources


async def to_code(config):
    if ESPHOME_VERSION >= cv.Version(2026, 12, 0):
        from esphome.components import web_server

        upstream_filter = web_server.FILTER_SOURCE_FILES

        def exclude_replaced_sources():
            return [*upstream_filter(), "event_source.cpp", "list_entities.cpp"]

        web_server.FILTER_SOURCE_FILES = exclude_replaced_sources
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

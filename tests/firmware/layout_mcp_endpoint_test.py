"""Run the firmware MCP handler with a saved panel document and simulated HTTP requests."""
from pathlib import Path
import re
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]
source = (ROOT / "components/espdesktop/espdesktop_mcp_endpoint.h").read_text()
source = re.sub(r"^#(?:include[^\n]*|pragma once)\n", "", source, flags=re.M)
prelude = r'''
#include <ArduinoJson.h>
#include <cassert>
#include <cstdio>
#include <map>
#include <optional>
#include <memory>
#include <strings.h>

#define USE_WEBSERVER
#define USE_WEBSERVER_AUTH
#define ESPDESKTOP_UI_PROFILE_GUITION_ESP32_P4_JC8012P4A1_V3
#include "device_ui_limits.h"
#include "button_grid_order_parser.h"
#include "panel_config_representation.h"
#include "panel_config_http_context.h"

constexpr int HTTP_GET = 1, HTTP_POST = 2;
uint32_t now_ms = 0;
void esp_fill_random(void *data, size_t size) { std::memset(data, 0xde, size); }

struct httpd_req_t { std::string status, body; };
void httpd_resp_set_status(httpd_req_t *r, const char *value) { r->status = value; }
void httpd_resp_set_type(httpd_req_t *, const char *) {}
void httpd_resp_set_hdr(httpd_req_t *, const char *, const char *) {}
void httpd_resp_send(httpd_req_t *r, const char *value, size_t size) { r->body.assign(value, size); }

namespace esphome {
uint32_t millis() { return now_ms; }
namespace json {
template<typename F> std::string build_json(F fill) {
  JsonDocument doc;
  fill(doc.to<JsonObject>());
  std::string output;
  serializeJson(doc, output);
  return output;
}
template<typename F> bool parse_json(const uint8_t *bytes, size_t size, F parse) {
  JsonDocument doc;
  return !deserializeJson(doc, bytes, size) && parse(doc.as<JsonObject>());
}
}
namespace network {
constexpr size_t IP_ADDRESS_BUFFER_SIZE = 16;
struct Address { const char *str_to(char *) const { return "192.168.0.2"; } };
std::array<Address, 1> get_ip_addresses() { return {}; }
}
namespace web_server_idf {
struct RequestBodyContext { virtual ~RequestBodyContext() = default; };
struct AsyncWebServerRequest {
  static constexpr size_t URL_BUF_SIZE = 128;
  std::string path = "/api/v1/espdesktop/mcp";
  std::map<std::string, std::string> headers{{"Content-Type", "application/json; charset=utf-8"}};
  int verb = HTTP_POST;
  bool authenticated = true;
  size_t length = 0;
  httpd_req_t response;
  std::unique_ptr<RequestBodyContext> upload;

  std::string url_to(char *) { return path; }
  int method() { return verb; }
  size_t contentLength() { return length; }
  std::optional<std::string> get_header(const char *key) {
    const auto it = headers.find(key);
    return it == headers.end() ? std::nullopt : std::optional{it->second};
  }
  void set_body_context(std::unique_ptr<RequestBodyContext> value) { upload = std::move(value); }
  RequestBodyContext *body_context() { return upload.get(); }
  bool authenticate(const char *, const char *) { return authenticated; }
  void requestAuthentication() { response.status = "401 Unauthorized"; }
  operator httpd_req_t *() { return &response; }
};
struct AsyncWebHandler {
  virtual bool canHandle(AsyncWebServerRequest *) const = 0;
  virtual size_t maximumBodySize() const = 0;
  virtual bool canReceiveBody(AsyncWebServerRequest *) = 0;
  virtual void handleBody(AsyncWebServerRequest *, uint8_t *, size_t, size_t, size_t) = 0;
  virtual void handleRequest(AsyncWebServerRequest *) = 0;
  virtual ~AsyncWebHandler() = default;
};
struct AsyncWebServer {
  uint16_t get_port() { return 8080; }
  void addHandler(AsyncWebHandler *handler) { delete handler; }
};
}
}
namespace espdesktop::reset {
bool reset_pending = false;
bool pending() { return reset_pending; }
uint32_t epoch() { return 1; }
}
namespace espdesktop::configuration {
enum class ConfigurationDispatchStatus { COMPLETED };
class ConfigurationMainLoop {
 public:
  bool enabled = false;
  bool native_v2 = false;
  uint32_t generation = 1;
  auto load(uint8_t *output, size_t capacity) {
    PanelConfigWriter writer(output, capacity);
    using panel_config_projection_detail::bytes;
    assert(writer.begin() == PanelConfigStatus::OK);
    const std::string_view profile = DEVICE_UI_LIMITS.device_profile;
    const std::string_view card = "private-url;Wi-Fi password;Wifi;Auto;;;wifi_qr";
    assert(writer.append_device_profile(bytes(profile), profile.size()) == PanelConfigStatus::OK);
    assert(writer.append_button(1, bytes(card), card.size()) == PanelConfigStatus::OK);
    const std::string_view switch_card = "switch.work;;Auto;Auto;;;";
    assert(writer.append_button(2, bytes(switch_card), switch_card.size()) == PanelConfigStatus::OK);
    assert(writer.append_button(19, bytes(card), card.size()) == PanelConfigStatus::OK);
    const std::string order = "19d,2" + std::string(17, ',') + "1";
    assert(writer.append_setting(bytes("button_order"), 12, bytes(order), order.size()) == PanelConfigStatus::OK);
    assert(writer.append_setting(bytes("screen_rotation"), 15, bytes("90"), 2) == PanelConfigStatus::OK);
    if (enabled)
      assert(writer.append_setting(bytes("ai_layout_access"), 16, bytes("1"), 1) == PanelConfigStatus::OK);
    size_t size = 0;
    assert(writer.finish(&size) == PanelConfigStatus::OK);
    struct Loaded {
      size_t document_size;
      uint16_t document_version;
      uint32_t generation;
      bool ok() const { return true; }
    };
    struct Result { ConfigurationDispatchStatus dispatch; Loaded result; };
    if (native_v2) {
      PanelConfigRepresentation converted(ConfigurationBuffer::allocate_host, ConfigurationBuffer::release_host);
      assert(converted.convert(1, 2, output, size, capacity) == PanelConfigRepresentationStatus::OK);
      size = converted.size();
      std::memcpy(output, converted.data(), size);
    }
    const uint16_t version = native_v2 ? 2 : 1;
    return Result{ConfigurationDispatchStatus::COMPLETED, {size, version, generation}};
  }
};
}
'''
checks = r'''
int main() {
  using namespace espdesktop::configuration;
  using namespace espdesktop::mcp;
  ConfigurationMainLoop transactions;
  auto &context = panel_config_http_context();
  context.transactions = &transactions;
  context.allocate = ConfigurationBuffer::allocate_host;
  context.release = ConfigurationBuffer::release_host;
  context.document_capacity = 4096;
  context.ready = true;

  Handler handler(8080);
  auto post = [&](std::string body, bool authenticated = true, bool has_origin = false) {
    Request request;
    request.length = body.size();
    request.authenticated = authenticated;
    if (has_origin) request.headers["Origin"] = "http://test.local";
    assert(handler.canHandle(&request));
    if (handler.canReceiveBody(&request)) {
      auto *data = reinterpret_cast<uint8_t *>(body.data());
      const size_t split = body.size() / 2;
      handler.handleBody(&request, data, split, 0, body.size());
      handler.handleBody(&request, data + split, body.size() - split, split, body.size());
      handler.handleRequest(&request);
    }
    return request.response;
  };
  const auto initialize = R"({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25"}})";
  assert(post(initialize).status == "403 Forbidden");
  transactions.enabled = true;
  assert(post(initialize, false).status == "401 Unauthorized");
  assert(post(initialize, true, true).status == "403 Forbidden");
  espdesktop::reset::reset_pending = true;
  assert(post(initialize).status == "503 Service Unavailable");
  espdesktop::reset::reset_pending = false;

  auto response = post(initialize);
  JsonDocument payload;
  assert(response.status == "200 OK" && !deserializeJson(payload, response.body));
  assert(payload["result"]["serverInfo"]["name"] == "espdesktop");
  assert(post(R"({"jsonrpc":"2.0","method":"notifications/initialized"})").status == "202 Accepted");

  for (bool version_two : {false, true}) {
    transactions.native_v2 = version_two;
    response = post(R"({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"espdesktop_read_layout"}})");
    assert(response.status == "200 OK" && !deserializeJson(payload, response.body));
    const auto data = payload["result"]["structuredContent"];
    assert(data["cells"] == 18 && data["columns"] == 3 && data["rotation"] == 90);
    assert(data["cards"].size() == 2);
    assert(data["cards"][0]["slot"] == 2 && data["cards"][0]["position"] == 1);
    assert(data["cards"][0]["label"] == "Card 2" && data["cards"][0]["type"] == "switch");
    assert(data["cards"][1]["slot"] == 1 && data["cards"][1]["position"] == 2);
    assert(data["cards"][1]["label"] == "Wi-Fi Sharing");
    assert(response.body.find("private-url") == std::string::npos);
    assert(response.body.find("Wi-Fi password") == std::string::npos);
    assert(response.body.find("switch.work") == std::string::npos);
  }

  response = post(R"({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"espdesktop_draft_layout","arguments":{"changes":[{"slot":2,"position":4}]}}})");
  assert(response.status == "200 OK" && !deserializeJson(payload, response.body));
  const std::string token = std::string("dededededededededededededededede");
  assert(payload["result"]["structuredContent"]["reviewUrl"] ==
      "http://192.168.0.2:8080/#layout-draft=" + token);
  auto read_draft = [&](const std::string &id) {
    Request request;
    request.verb = HTTP_GET;
    request.path = "/api/v1/espdesktop/draft";
    request.headers["X-EspDesktop-Draft"] = id;
    handler.handleRequest(&request);
    return request.response;
  };
  assert(read_draft("nonsense").status == "404 Not Found");
  response = read_draft(token);
  assert(response.status == "200 OK" && !deserializeJson(payload, response.body));
  assert(payload["changes"][0]["position"] == 4 && payload["generation"] == 1);
  assert(payload["configuredSlots"] == 24 && payload["cells"] == 18 && payload["columns"] == 3);
  assert(payload["order"] == "2,1" + std::string(16, ','));
  ++transactions.generation;
  assert(read_draft(token).status == "404 Not Found");
  --transactions.generation;
  now_ms = 900000;
  assert(read_draft(token).status == "404 Not Found");
  transactions.enabled = false;
  assert(read_draft(token).status == "403 Forbidden");
}
'''
with tempfile.TemporaryDirectory() as directory:
    cpp, exe = Path(directory) / "layout_mcp.cpp", Path(directory) / "layout_mcp"
    cpp.write_text(prelude + source + checks)
    subprocess.run([sys.argv[1], "-std=c++20", "-Wall", "-Wextra", "-Werror", "-I", sys.argv[2],
                    "-I", str(ROOT / "components/espdesktop"), str(cpp), "-o", str(exe)], check=True)
    subprocess.run([str(exe)], check=True)

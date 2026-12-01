#pragma once
#ifdef USE_WEBSERVER
#include <atomic>
#include <esp_app_desc.h>
#include <esp_heap_caps.h>
#include <esp_system.h>
#include "esphome/core/application.h"
#include "esphome/core/helpers.h"
#include "esphome/core/version.h"
#include "esphome/components/json/json_util.h"
#include "esphome/components/web_server_idf/web_server_idf.h"
#include "panel_identity.h"
#include "grid_navigation_diagnostics.h"
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include "s3_display_benchmark.h"
#endif

namespace espdesktop {
struct FirstVisibleBootFrame {
  std::atomic<uint32_t> uptime_ms{0};
  int rotation{0};
};

inline FirstVisibleBootFrame &first_visible_boot_frame() {
  static FirstVisibleBootFrame frame;
  return frame;
}

// Read-only health information. No entity values, credentials or saved layout.
class PanelDiagnosticsHandler final : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    char path[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->method() == HTTP_GET && request->url_to(path) == "/api/v1/diagnostics";
  }
  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    httpd_req_t *raw = *request;
    if (panel_identity == nullptr || !panel_identity->ready()) {
      httpd_resp_set_status(raw, "503 Service Unavailable");
      httpd_resp_send(raw, "Panel identity is unavailable", HTTPD_RESP_USE_STRLEN);
      return;
    }
#ifdef USE_WEBSERVER_AUTH
    if (!request->authenticate(panel_identity->username(), panel_identity->password())) {
      request->requestAuthentication();
      return;
    }
#endif
    const std::string response = esphome::json::build_json([](JsonObject root) {
      static const uint32_t boot_id = esphome::random_uint32();
      root["version"] = 1;
      root["hostname"] = esphome::App.get_name().c_str();
      root["mac_suffix"] = panel_identity->suffix();
      root["boot_id"] = boot_id;
      root["uptime_ms"] = esphome::millis_64();
      root["reset_reason"] = static_cast<unsigned>(esp_reset_reason());
      const auto &first_frame = first_visible_boot_frame();
      if (const auto stamp = first_frame.uptime_ms.load(std::memory_order_acquire)) {
        JsonObject boot_frame = root["first_visible_boot_frame"].to<JsonObject>();
        boot_frame["uptime_ms"] = stamp - 1;
        boot_frame["rotation"] = first_frame.rotation;
      }
      JsonObject firmware = root["firmware"].to<JsonObject>();
      firmware["esphome_version"] = ESPHOME_VERSION;
      char build[esphome::Application::BUILD_TIME_STR_SIZE];
      esphome::App.get_build_time_string(build);
      firmware["compilation_time"] = build;
      const auto &app_hash = esp_app_get_description()->app_elf_sha256;
      constexpr char hex[] = "0123456789abcdef";
      char digest[sizeof(app_hash) * 2 + 1]{};
      for (size_t i = 0; i < sizeof(app_hash); ++i) {
        digest[2 * i] = hex[app_hash[i] >> 4];
        digest[2 * i + 1] = hex[app_hash[i] & 0xf];
      }
      firmware["app_elf_sha256"] = std::string(digest);
#ifdef ESPHOME_PROJECT_VERSION
      firmware["project_version"] = ESPHOME_PROJECT_VERSION;
#endif
#ifdef ESPDESKTOP_DEVICE_SLUG
      firmware["model"] = ESPDESKTOP_DEVICE_SLUG;
#endif
      const auto &navigation = grid_navigation_diagnostics();
      JsonObject ui = root["navigation"].to<JsonObject>();
      ui["pages_built"] = navigation.pages_built.load(std::memory_order_relaxed);
      ui["pages_evicted"] = navigation.pages_evicted.load(std::memory_order_relaxed);
      ui["page_build_ms"] = navigation.page_build_ms.load(std::memory_order_relaxed);
      ui["page_open_frame_ms"] = navigation.page_open_frame_ms.load(std::memory_order_relaxed);
      ui["back_frame_ms"] = navigation.back_frame_ms.load(std::memory_order_relaxed);
      JsonObject memory = root["memory"].to<JsonObject>();
      const uint32_t internal = MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT;
      const uint32_t external = MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT;
      const size_t heap_total = heap_caps_get_total_size(internal);
      const size_t psram_total = heap_caps_get_total_size(external);
      if (heap_total > 0) memory["heap_free_percent"] = 100.0 * heap_caps_get_free_size(internal) / heap_total;
      if (psram_total > 0) memory["psram_free_percent"] = 100.0 * heap_caps_get_free_size(external) / psram_total;
      memory["heap_largest_bytes"] = heap_caps_get_largest_free_block(internal);
      memory["psram_largest_bytes"] = heap_caps_get_largest_free_block(external);
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
      JsonObject benchmark = root["display_benchmark"].to<JsonObject>();
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
      benchmark["presentation"] = "async";
#else
      benchmark["presentation"] = "sync";
#endif
      benchmark["sample_time_us"] = esp_timer_get_time();
      benchmark["completed_frames"] = s3_display_benchmark.completed_frames.load(std::memory_order_relaxed);
      benchmark["last_submit_to_scanout_us"] =
          s3_display_benchmark.last_submit_to_scanout_us.load(std::memory_order_relaxed);
      benchmark["touch_bucket_us"] = S3DisplayBenchmark::bucket_us;
      JsonArray histogram = benchmark["touch_to_scanout"].to<JsonArray>();
      for (const auto &count : s3_display_benchmark.touch_to_scanout)
        histogram.add(count.load(std::memory_order_relaxed));
      JsonArray workload = benchmark["workload_to_scanout"].to<JsonArray>();
      for (const auto &count : s3_display_benchmark.workload_to_scanout)
        workload.add(count.load(std::memory_order_relaxed));
      JsonArray touch_ready = benchmark["touch_to_driver_ready"].to<JsonArray>();
      for (const auto &count : s3_display_benchmark.touch_to_driver_ready)
        touch_ready.add(count.load(std::memory_order_relaxed));
      JsonArray workload_ready = benchmark["workload_to_driver_ready"].to<JsonArray>();
      for (const auto &count : s3_display_benchmark.workload_to_driver_ready)
        workload_ready.add(count.load(std::memory_order_relaxed));
      benchmark["workload_events"] = s3_display_benchmark.workload_events.load(std::memory_order_relaxed);
      switch (s3_display_benchmark.workload_kind.load(std::memory_order_relaxed)) {
        case S3WorkloadKind::Tiles: benchmark["workload_kind"] = "tiles"; break;
        case S3WorkloadKind::Pages: benchmark["workload_kind"] = "pages"; break;
        case S3WorkloadKind::Mixed: benchmark["workload_kind"] = "mixed"; break;
        case S3WorkloadKind::Pointer: {
          benchmark["workload_kind"] = "pointer";
          benchmark["pointer_presses"] = s3_display_benchmark.pointer_presses.load(std::memory_order_relaxed);
          benchmark["pointer_page_changes"] = s3_display_benchmark.pointer_page_changes.load(std::memory_order_relaxed);
          JsonArray page_timing = benchmark["pointer_release_to_page"].to<JsonArray>();
          for (const auto &count : s3_display_benchmark.pointer_release_to_page)
            page_timing.add(count.load(std::memory_order_relaxed));
          break;
        }
      }
      benchmark["workload_copied_bytes"] =
          s3_display_benchmark.workload_copied_bytes.load(std::memory_order_relaxed);
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES && ESPDESKTOP_S3_COPY_DIRTY_REGIONS
      benchmark["frame_copy_strategy"] = "combined";
#elif ESPDESKTOP_S3_DEFER_FRAME_COPIES
      benchmark["frame_copy_strategy"] = "deferred";
#elif ESPDESKTOP_S3_COPY_DIRTY_REGIONS
      benchmark["frame_copy_strategy"] = "regions";
#else
      benchmark["frame_copy_strategy"] = "bounding_rectangle";
#endif
      benchmark["workload_finished"] = s3_display_benchmark.workload_finished.load(std::memory_order_acquire);
      JsonArray idle = benchmark["idle_us_by_core"].to<JsonArray>();
      for (BaseType_t core = 0; core < configNUMBER_OF_CORES; ++core) {
        TaskStatus_t task{};
        vTaskGetInfo(xTaskGetIdleTaskHandleForCPU(core), &task, pdFALSE, eInvalid);
        idle.add(task.ulRunTimeCounter);
      }
#endif
    });
    httpd_resp_set_type(raw, "application/json");
    httpd_resp_set_hdr(raw, "Cache-Control", "no-store");
    httpd_resp_send(raw, response.data(), response.size());
  }
};
inline void register_panel_diagnostics_endpoint(esphome::web_server_idf::AsyncWebServer &server) {
  static bool registered = false;
  if (!registered) { server.addHandler(new PanelDiagnosticsHandler()); registered = true; }
}
}  // namespace espdesktop
#endif

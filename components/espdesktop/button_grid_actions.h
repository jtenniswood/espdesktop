#pragma once
#include "grid_layout_config.h"
#include "screen_lock_state.h"
#include "button_grid_cough.h"
#include "webhook_request.h"


// Internal implementation detail for button_grid.h. Include button_grid.h from device YAML.



using WebhookHeaders = std::vector<esphome::http_request::Header>;
inline std::string trim_webhook_text(const std::string &value) {
  size_t start = 0;
  while (start < value.size() &&
         std::isspace(static_cast<unsigned char>(value[start]))) {
    start++;
  }
  size_t end = value.size();
  while (end > start &&
         std::isspace(static_cast<unsigned char>(value[end - 1]))) {
    end--;
  }
  return value.substr(start, end - start);
}

inline bool webhook_header_name_valid(const std::string &name) {
  if (name.empty() || name.size() > 64) return false;
  for (char ch : name) {
    unsigned char c = static_cast<unsigned char>(ch);
    if (c <= 32 || c >= 127 || ch == ':') return false;
  }
  return true;
}

inline void webhook_add_header(WebhookHeaders &headers,
                               const std::string &name,
                               const std::string &value) {
  std::string trimmed_name = trim_webhook_text(name);
  std::string trimmed_value = trim_webhook_text(value);
  if (!webhook_header_name_valid(trimmed_name) || trimmed_value.size() > 256) return;
  esphome::http_request::Header header;
  header.name = trimmed_name;
  header.value = trimmed_value;
  headers.push_back(header);
}

inline bool webhook_has_header(const WebhookHeaders &headers, const char *name) {
  if (!name) return false;
  std::string wanted = name;
  for (char &ch : wanted) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
  for (const auto &header : headers) {
    std::string actual = header.name;
    for (char &ch : actual) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    if (actual == wanted) return true;
  }
  return false;
}

inline bool webhook_body_looks_json(const std::string &body) {
  for (char ch : body) {
    if (std::isspace(static_cast<unsigned char>(ch))) continue;
    return ch == '{' || ch == '[';
  }
  return false;
}

inline WebhookHeaders parse_webhook_headers(const std::string &value,
                                            const std::string &body) {
  WebhookHeaders headers;
  size_t start = 0;
  while (start <= value.size() && headers.size() < 8) {
    size_t end = value.find(';', start);
    if (end == std::string::npos) end = value.size();
    std::string part = trim_webhook_text(value.substr(start, end - start));
    size_t colon = part.find(':');
    if (colon != std::string::npos) {
      webhook_add_header(headers, part.substr(0, colon), part.substr(colon + 1));
    }
    start = end + 1;
  }
  if (!body.empty() && !webhook_has_header(headers, "Content-Type")) {
    webhook_add_header(headers, "Content-Type",
                       webhook_body_looks_json(body) ? "application/json" : "text/plain");
  }
  return headers;
}

inline void send_webhook_action(const ParsedCfg &p) {
  std::string url = trim_webhook_text(p.entity);
  if (url.empty()) {
    ESP_LOGW("webhook", "Webhook card has no URL");
    return;
  }
  std::string method = normalize_webhook_method(p.sensor);
  std::string body = (method == "GET" || method == "DELETE") ? "" : p.unit;
  WebhookHeaders headers = parse_webhook_headers(webhook_card_headers(p), body);
  ESP_LOGI("webhook", "Queueing webhook with method %s", method.c_str());
  if (!espdesktop::enqueue_webhook_request(std::move(url), std::move(method), std::move(body), std::move(headers)))
    ESP_LOGW("webhook", "Could not queue webhook request");
}

// Send a Mac volume percentage or the on-card mute/unmute toggle.
inline bool send_slider_action(const std::string &entity_id, int value) {
  if (!companion_volume_control_valid(entity_id)) return false;
  char request_id[24];
  snprintf(request_id, sizeof(request_id), "volume-%08lx",
           static_cast<unsigned long>(companion_next_request_number()));
  return invoke_companion_value(entity_id, value, request_id);
}

inline bool navigation_handle_button_press(const ParsedCfg &config, int slot_num,
                                          lv_obj_t *button);
inline void handle_button_click(const std::string &cfg, int slot_num,
                                lv_obj_t *btn_obj, bool touch_followup = false);

inline bool obs_action_keeps_touch(const ParsedCfg &config) {
  return config.type == "companion" && companion_obs_momentary_action(config.entity);
}

inline void handle_button_press(const std::string &cfg, int slot_num,
                                lv_obj_t *btn_obj) {
  if (screen_lock_enabled()) return;
  if (slot_num <= 0 || slot_num > MAX_GRID_SLOTS) return;
  const ParsedCfg p = grid_layout_card_config(slot_num, cfg);
  if (p.type == "companion_cough" || p.type == "companion_obs_cough") {
    cough_button_press(btn_obj);
    return;
  }
  if (companion_dictation_card(p)) return;
  if (navigation_handle_button_press(p, slot_num, btn_obj)) return;
  // These OBS actions stay on the page and use the native pressed colour until release.
  if (!obs_action_keeps_touch(p)) consume_button_touch_press(btn_obj);
  handle_button_click(cfg, slot_num, btn_obj);
}

// ── Button click dispatch ─────────────────────────────────────────────

namespace espdesktop::cards {
inline bool basic_action_driver_handle_main_click(
    const Context &context, const ParsedCfg &config,
    int slot_number, lv_obj_t *button);
inline bool numeric_selectable_driver_handle_main_click(
    const Context &context, const ParsedCfg &config, lv_obj_t *button);
inline bool navigation_driver_handle_main_click(
    const Context &context, const ParsedCfg &config, lv_obj_t *button);
}

// Dispatch supported local and Mac card actions.
inline void handle_button_click(const std::string &cfg, int slot_num,
                                lv_obj_t *btn_obj, bool touch_followup) {
  if (screen_lock_enabled()) return;
  (void) btn_obj;
  const ParsedCfg p = grid_layout_card_config(slot_num, cfg);
  if (companion_dictation_card(p) || (touch_followup && obs_action_keeps_touch(p))) return;
  if (card_runtime_type_retired(p.type) || retired_home_assistant_card(p)) return;
  const auto context = card_runtime_context(p);
  if (p.type == "webhook") {
    ESP_LOGI("button", "Main button %d clicked: type=webhook", slot_num);
  } else {
    ESP_LOGI("button", "Main button %d clicked: type=%s entity=%s mode=%s label=%s",
             slot_num, p.type.c_str(), p.entity.c_str(), p.sensor.c_str(), p.label.c_str());
  }
  if (card_runtime_passive(context)) return;
  if (espdesktop::cards::basic_action_driver_handle_main_click(
        context, p, slot_num, btn_obj)) return;
  if (espdesktop::cards::numeric_selectable_driver_handle_main_click(
        context, p, btn_obj)) return;
  if (espdesktop::cards::navigation_driver_handle_main_click(
        context, p, btn_obj)) return;
  ESP_LOGE("card_runtime", "Card has no main-grid action driver: type=%s",
           p.type.c_str());
}

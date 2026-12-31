#pragma once

// Runtime boundary for Companion cards. The grid knows only opaque action IDs;
// the companion service owns pairing, transport and the Mac app catalogue.

#include <algorithm>
#include <array>
#include <atomic>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <mutex>
#include <string>
#include <utility>
#include <vector>

#include "app_shortcuts_generated.h"
#include "companion_capabilities_generated.h"
#include "companion_audio_control.h"
#include "companion_obs_confirmation.h"
#include "companion_runtime_access.h"
#include "companion_shortcut_page.h"
#include "icons.h"
#ifdef USE_COMPANION
#include "../companion/app_icon_store.h"
#endif
#include "companion_pairing_policy.h"
#include "companion_timezone.h"
#include "i18n_generated.h"

#ifdef USE_WEBSERVER
#include "esphome/components/web_server_idf/web_server_idf.h"
#include "panel_config_http_context.h"
#endif

#ifdef USE_LVGL
#include "esphome/components/lvgl/lvgl_esphome.h"
#include "display_text.h"
#include "card_availability.h"
#include "card_text_contrast.h"
#endif

// Request IDs are globally unique, so pending results live on the primary
// runtime even when the action was sent to another computer.
inline CompanionPendingActions &companion_pending_actions() {
  return companion_runtime_registry().primary().pending_actions;
}

inline void companion_clear_pending_action(CompanionPendingAction &pending) {
  pending.request_id.clear();
  pending.expected_application_id.clear();
  pending.computer_id.clear();
  pending.expires_at = 0;
  pending.success = nullptr;
}

inline bool companion_expect_action_result(
    const std::string &request_id, const std::string &expected_application_id,
    CompanionActionResultHandler success, uint32_t expires_at = 0,
    const std::string &computer_id = "",
    CompanionActionSuccess expected_success = CompanionActionSuccess::ACTIVATED) {
  if (request_id.empty() || !success) return false;
  auto &pending = companion_pending_actions();
  std::lock_guard<std::mutex> lock(pending.mutex);
  const auto middle = pending.entries.begin() + CompanionPendingActions::MAX_PENDING;
  const bool performed = expected_success == CompanionActionSuccess::PERFORMED;
  const auto first = performed ? middle : pending.entries.begin();
  const auto end = performed ? pending.entries.end() : middle;
  auto entry = std::find_if(first, end, [&request_id](const CompanionPendingAction &candidate) {
    return candidate.request_id.empty() || candidate.request_id == request_id;
  });
  if (entry == end) return false;
  entry->request_id = request_id;
  entry->expected_application_id = expected_application_id;
  entry->computer_id = computer_id;
  entry->expires_at = expires_at;
  entry->expected_success = expected_success;
  entry->success = std::move(success);
  return true;
}

inline bool companion_expect_action_result(const std::string &request_id,
                                           CompanionActionResultHandler success,
                                           uint32_t expires_at = 0,
                                           const std::string &computer_id = "",
                                           CompanionActionSuccess expected_success = CompanionActionSuccess::ACTIVATED) {
  return companion_expect_action_result(request_id, "", std::move(success), expires_at,
                                        computer_id, expected_success);
}

inline void companion_cancel_action_result(const std::string &request_id = "",
                                           const std::string &computer_id = "") {
  auto &pending = companion_pending_actions();
  std::lock_guard<std::mutex> lock(pending.mutex);
  for (auto &entry : pending.entries) {
    if ((request_id.empty() || entry.request_id == request_id) &&
        (computer_id.empty() || entry.computer_id == computer_id))
      companion_clear_pending_action(entry);
  }
}

inline size_t companion_expire_action_results(uint32_t now) {
  companion_runtime_service().expire_mute_previews(now);
  size_t expired = 0;
  auto &pending = companion_pending_actions();
  std::lock_guard<std::mutex> lock(pending.mutex);
  for (auto &entry : pending.entries) {
    if (!entry.request_id.empty() && entry.expires_at != 0 &&
        static_cast<int32_t>(now - entry.expires_at) >= 0) {
      companion_clear_pending_action(entry);
      expired++;
    }
  }
  return expired;
}

inline void companion_deliver_action_result(const std::string &request_id,
                                            const std::string &status,
                                            const std::string &computer_id = "") {
  companion_runtime_for(computer_id).acknowledge_mute(request_id, status == "performed");
  CompanionActionResultHandler success;
  {
    auto &pending = companion_pending_actions();
    std::lock_guard<std::mutex> lock(pending.mutex);
    auto entry = std::find_if(pending.entries.begin(), pending.entries.end(),
      [&request_id](const CompanionPendingAction &candidate) {
        return candidate.request_id == request_id;
      });
    if (entry == pending.entries.end() ||
        (!entry->computer_id.empty() && !computer_id.empty() &&
         entry->computer_id != computer_id)) return;
    // Only a current Companion build sends "activated" after it has verified
    // that a launched application is frontmost. Older builds report
    // "performed" as soon as launch scheduling succeeds, which is not safe
    // enough to expose keyboard shortcuts.
    const char *expected = entry->expected_success == CompanionActionSuccess::PERFORMED
      ? "performed" : "activated";
    if (status == expected) success = std::move(entry->success);
    companion_clear_pending_action(*entry);
  }
  if (success) success();
}

inline void companion_request_card_refresh();

// Compatibility accessor for card rendering and the existing firmware tests.
// The flag itself is owned by CompanionRuntimeService.
inline std::atomic<bool> &companion_card_refresh_requested() {
  return companion_runtime_service().refresh_flag();
}

inline void companion_request_card_refresh() {
  companion_runtime_service().request_refresh();
}

inline CompanionRuntimeSnapshot companion_runtime_snapshot() {
  return companion_runtime_service().snapshot();
}

// Commands must never fall back to another computer. A card bound to a
// forgotten or not-yet-connected computer simply fails.
inline CompanionRuntimeService *companion_runtime_for_command(const std::string &computer_id) {
  if (computer_id.empty()) return &companion_runtime_registry().primary();
  return companion_runtime_registry().find_computer(computer_id);
}

inline CompanionConnectionChangedHandler &companion_connection_changed_handler() {
  static CompanionConnectionChangedHandler handler;
  return handler;
}

// Service-wide callbacks belong to the Companion service, not to any one
// computer's runtime. Promoting another computer must not lose pairing or
// focus-registration handling.
inline std::function<void()> &companion_begin_pairing_handler() {
  static std::function<void()> handler;
  return handler;
}

inline std::function<bool()> &companion_reset_pairing_handler() {
  static std::function<bool()> handler;
  return handler;
}

inline std::function<bool(const std::string &)> &companion_revoke_computer_handler() {
  static std::function<bool(const std::string &)> handler;
  return handler;
}

inline std::function<void()> &companion_request_pairing_display_handler() {
  static std::function<void()> handler;
  return handler;
}

inline std::function<bool()> &companion_clear_app_icon_cache_handler() {
  static std::function<bool()> handler;
  return handler;
}

inline std::function<void()> &companion_focus_registrations_changed_handler() {
  static std::function<void()> handler;
  return handler;
}

inline std::function<void()> &companion_show_pairing_code_handler() {
  static std::function<void()> handler;
  return handler;
}

inline std::function<void()> &companion_pairing_changed_notice_handler() {
  static std::function<void()> handler;
  return handler;
}

// URL focus targets are shared by every displayed URL card regardless of the
// computer that owns it, so they live outside the per-computer runtimes.
inline std::vector<CompanionURLFocusTarget> &companion_focus_registrations_storage() {
  static std::vector<CompanionURLFocusTarget> targets;
  return targets;
}

inline void register_companion_connection_changed_handler(
    CompanionConnectionChangedHandler handler) {
  companion_connection_changed_handler() = std::move(handler);
}

inline std::vector<CompanionConnectionChangedHandler> &companion_connection_changed_observers() {
  static std::vector<CompanionConnectionChangedHandler> observers;
  return observers;
}

inline void add_companion_connection_changed_observer(
    CompanionConnectionChangedHandler handler) {
  if (handler) companion_connection_changed_observers().push_back(std::move(handler));
}

inline bool companion_metric_key_valid(const std::string &key) {
  return companion_metric_capability(key) != nullptr;
}

inline const char *companion_metric_label_key(const std::string &key) {
  const auto *capability = companion_metric_capability(key);
  return capability ? capability->label_key : "";
}

inline const char *companion_metric_default_unit(const std::string &key) {
  const auto *capability = companion_metric_capability(key);
  return capability ? capability->unit : "";
}

inline const char *companion_metric_icon(const std::string &entity) {
  const std::string key = entity.substr(0, entity.find(':'));
  if (key == "stat.ip_address") return "Laptop";
  if (key == "stat.battery" || key == "stat.battery_used") return "Battery Outline";
  if (key == "stat.memory" || key == "stat.memory_free") return "Memory";
  if (key == "stat.storage" || key == "stat.storage_free") return "Harddisk";
  if (key == "stat.network_throughput") return "LAN";
  return "Gauge";
}

inline const char *companion_metric_suffix_key(const std::string &entity) {
  const std::string key = entity.substr(0, entity.find(':'));
  if (key == "stat.battery_used") return "stat_used";
  if (key == "stat.battery") return "stat_remaining";
  if (key == "stat.memory_free" || key == "stat.storage_free") return "stat_free";
  if (key == "stat.network_throughput") return "";
  return "stat_used";
}

inline bool companion_metric_value(const CompanionRuntimeSnapshot &snapshot,
                                   const std::string &key, float &value) {
  if (!snapshot.connected) return false;
  const auto separator = key.find(':');
  if (separator != std::string::npos) {
    if (!companion_metric_key_valid(key)) return false;
    const auto id = key.substr(separator + 1);
    for (const auto &device : snapshot.system_metrics.storage_devices) {
      if (device.id != id) continue;
      value = key.substr(0, separator) == "stat.storage_free" ? 100.0f - device.usage_percent : device.usage_percent;
      return std::isfinite(value);
    }
    return false;
  }
  if (key == "stat.cpu") value = snapshot.system_metrics.cpu_usage_percent;
  else if (key == "stat.memory") value = snapshot.system_metrics.memory_usage_percent;
  else if (key == "stat.memory_free") value = 100.0f - snapshot.system_metrics.memory_usage_percent;
  else if (key == "stat.storage") value = snapshot.system_metrics.storage_usage_percent;
  else if (key == "stat.storage_free") value = 100.0f - snapshot.system_metrics.storage_usage_percent;
  else if (key == "stat.battery") value = snapshot.system_metrics.battery_percent;
  else if (key == "stat.battery_used") value = 100.0f - snapshot.system_metrics.battery_percent;
  else if (key == "stat.network_throughput") {
    // The Companion protocol remains in KB/s; cards display megabytes per second.
    value = snapshot.system_metrics.network_throughput_kbps / 1024.0f;
  }
  else return false;
  return std::isfinite(value);
}

inline void companion_set_system_metrics(CompanionRuntimeService &runtime,
                                         CompanionSystemMetricsSnapshot snapshot) {
  runtime.set_system_metrics(std::move(snapshot));
}

inline void companion_set_system_metrics(CompanionSystemMetricsSnapshot snapshot) {
  companion_set_system_metrics(companion_runtime_service(), std::move(snapshot));
}

inline bool companion_connected() {
  return companion_runtime_service().connected();
}

inline bool companion_connected_for(const std::string &computer_id) {
  return companion_runtime_for(computer_id).connected();
}

inline CompanionActionSender &companion_action_sender() {
  return companion_runtime_service().action_sender;
}

inline CompanionUrlSender &companion_url_sender() {
  return companion_runtime_service().url_sender;
}

inline CompanionValueSender &companion_value_sender() {
  return companion_runtime_service().value_sender;
}

inline CompanionPairingProvider &companion_pairing_provider() {
  static CompanionPairingProvider provider;
  return provider;
}

inline void companion_set_remote_definitions(CompanionRuntimeService &runtime,
                                             std::vector<CompanionRemoteDefinition> definitions) {
  size_t application_count = 0;
  definitions.erase(std::remove_if(definitions.begin(), definitions.end(),
    [&application_count](const CompanionRemoteDefinition &definition) {
      if (definition.kind != "application" ||
          definition.json.empty() || definition.json.size() > 12000 ||
          !companion_remote_definition_capacity_available(definition.kind, application_count))
        return true;
      ++application_count;
      return false;
    }), definitions.end());
  runtime.set_remote_definitions(std::move(definitions));
}

inline void companion_set_remote_definitions(std::vector<CompanionRemoteDefinition> definitions) {
  companion_set_remote_definitions(companion_runtime_service(), std::move(definitions));
}

inline std::string companion_url_card_focus_id(const std::string &url_config);

inline std::string companion_encode_url_focus_value(const std::string &url) {
  static constexpr char digits[] = "0123456789ABCDEF";
  std::string encoded;
  encoded.reserve(url.size() * 3);
  for (unsigned char byte : url) {
    const bool safe = (byte >= 'A' && byte <= 'Z') || (byte >= 'a' && byte <= 'z') ||
      (byte >= '0' && byte <= '9') || std::string("-_.!~*'()").find(static_cast<char>(byte)) != std::string::npos;
    if (safe) encoded.push_back(static_cast<char>(byte));
    else { encoded.push_back('%'); encoded.push_back(digits[byte >> 4]); encoded.push_back(digits[byte & 15]); }
  }
  return encoded;
}

inline bool companion_url_focus_target_valid(const std::string &id, const std::string &url) {
  if (id.rfind("urlcard.", 0) != 0 || id.size() != 24 || url.size() < 8 || url.size() > 128 ||
      id != companion_url_card_focus_id("url." + companion_encode_url_focus_value(url))) return false;
  const auto scheme_end = url.find("://");
  if (scheme_end == std::string::npos) return false;
  const std::string scheme = url.substr(0, scheme_end);
  if (scheme != "http" && scheme != "https") return false;
  const auto authority_end = url.find_first_of("/?#", scheme_end + 3);
  const std::string authority = url.substr(scheme_end + 3, authority_end == std::string::npos ? std::string::npos : authority_end - scheme_end - 3);
  return !authority.empty() && authority.find('@') == std::string::npos;
}

// URL focus registrations are shared by every connected computer. Each session
// receives the full list and only reports matches for its own tabs.
inline void companion_set_focus_registrations(std::vector<CompanionURLFocusTarget> targets) {
  targets.erase(std::remove_if(targets.begin(), targets.end(), [](const auto &target) {
    return !companion_url_focus_target_valid(target.id, target.url);
  }), targets.end());
  auto &stored = companion_focus_registrations_storage();
  if (stored.size() == targets.size() && std::equal(stored.begin(), stored.end(), targets.begin(),
      [](const auto &left, const auto &right) {
        return left.id == right.id && left.url == right.url;
      })) return;
  stored = std::move(targets);
  if (auto handler = companion_focus_registrations_changed_handler()) handler();
}

inline void companion_set_actions(CompanionRuntimeService &runtime,
                                  std::vector<CompanionAction> actions) {
  actions.erase(std::remove_if(actions.begin(), actions.end(),
    [](const CompanionAction &action) {
      return action.id.empty() || action.id.size() > 96 || action.label.size() > 96;
    }), actions.end());
  CompanionActionList catalogue(actions.begin(), actions.end());
  runtime.set_actions(std::move(catalogue));
}

inline void companion_set_actions(std::vector<CompanionAction> actions) {
  companion_set_actions(companion_runtime_service(), std::move(actions));
}

inline void companion_set_keyboard_actions_supported(CompanionRuntimeService &runtime,
                                                     bool supported) {
  runtime.set_keyboard_actions_supported(supported);
}

inline void companion_set_window_actions(std::vector<std::string> actions) {
  companion_runtime_service().set_window_actions(std::move(actions));
}

inline void companion_set_keyboard_actions_supported(bool supported) {
  companion_set_keyboard_actions_supported(companion_runtime_service(), supported);
}

inline constexpr char COMPANION_COUGH_ID[] = "media.cough";

inline bool companion_mute_control_valid(const std::string &control_id) {
  return control_id == "media.output_mute" || control_id == "media.input_mute";
}

inline bool companion_app_volume_control_valid(const std::string &control_id) {
  constexpr std::string_view prefix = "app.volume.";
  if (control_id.size() <= prefix.size() || control_id.size() > 107 ||
      control_id.compare(0, prefix.size(), prefix) != 0) return false;
  return std::all_of(control_id.begin() + prefix.size(), control_id.end(), [](char c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
           (c >= '0' && c <= '9') || c == '.' || c == '-';
  });
}

inline bool companion_input_device_control_valid(const std::string &id) {
  constexpr std::string_view prefix = "input.level.";
  return id.size() == prefix.size() + 64 && id.compare(0, prefix.size(), prefix) == 0 &&
    std::all_of(id.begin() + prefix.size(), id.end(), [](char c) {
      return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f');
    });
}

inline bool companion_volume_control_valid(const std::string &control_id) {
  return companion_audio_control_id(control_id) || companion_app_volume_control_valid(control_id) ||
    companion_input_device_control_valid(control_id);
}

inline bool companion_value_control_valid(const std::string &control_id) {
  return control_id == COMPANION_COUGH_ID || companion_obs_cough_control(control_id) ||
    (!companion_obs_meter_control(control_id) && companion_volume_control_valid(control_id));
}

inline bool companion_writable_value_control_valid(const std::string &control_id) {
  return companion_value_control_valid(control_id);
}

inline const char *companion_volume_control_label(const std::string &control_id) {
  if (control_id == "media.output_volume") return espdesktop_i18n("Volume");
  if (control_id == "media.input_volume") return espdesktop_i18n("Mic");
  if (control_id == "media.input_mute") return espdesktop_i18n_key("input_state");
  if (control_id == "media.output_mute") return espdesktop_i18n("Mute");
  return espdesktop_i18n("Volume");
}

inline bool companion_value(const std::string &control_id, int &value) {
  return companion_runtime_service().value(control_id, value);
}

inline bool companion_value_for(const std::string &computer_id, const std::string &control_id,
                                int &value) {
  return companion_runtime_for(computer_id).value(control_id, value);
}

inline void companion_set_value(CompanionRuntimeService &runtime, const std::string &control_id,
                                int value) {
  if (!companion_value_control_valid(control_id)) return;
  value = std::max(0, std::min(100, value));
  constexpr size_t max_mac_values = 256 + 5 + 16;
  constexpr size_t max_obs_values = 40 + 40;
  const size_t limit = control_id.rfind("obs.", 0) == 0 ? max_obs_values : max_mac_values;
  runtime.set_value(control_id, value, limit);
}

inline void companion_set_value(const std::string &control_id, int value) {
  companion_set_value(companion_runtime_service(), control_id, value);
}

inline void companion_remove_value(CompanionRuntimeService &runtime, const std::string &control_id,
                                   bool no_input_device = false) {
  if (!companion_value_control_valid(control_id)) return;
  runtime.remove_value(control_id, no_input_device);
}

inline void companion_remove_value(const std::string &control_id, bool no_input_device = false) {
  companion_remove_value(companion_runtime_service(), control_id, no_input_device);
}

inline std::atomic<bool> &companion_subpage_return_requested();

inline bool companion_set_focused_action(CompanionRuntimeService &runtime,
                                         std::string action_id) {
  if (action_id.size() > 96) action_id.clear();
  return runtime.set_focused_action(std::move(action_id));
}

inline void companion_set_focused_action(std::string action_id) {
  if (companion_set_focused_action(companion_runtime_service(), std::move(action_id)))
    companion_subpage_return_requested().store(true);
}

inline bool companion_set_focused_actions(CompanionRuntimeService &runtime,
                                          std::vector<std::string> action_ids) {
  for (auto &action_id : action_ids)
    if (action_id.size() > 96) action_id.clear();
  return runtime.set_focused_actions(std::move(action_ids));
}

inline void companion_set_focused_actions(std::vector<std::string> action_ids) {
  if (companion_set_focused_actions(companion_runtime_service(), std::move(action_ids)))
    companion_subpage_return_requested().store(true);
}

inline std::atomic<bool> &companion_subpage_return_requested() {
  return companion_runtime_service().subpage_return_requested;
}

inline bool companion_consume_subpage_return_request() {
  return companion_subpage_return_requested().exchange(false);
}

inline std::string companion_consume_closed_app_subpage_action() {
  return companion_runtime_service().consume_closed_app_subpage_action();
}

inline void companion_set_app_subpage_mode(std::string_view value) {
  using Mode = CompanionAppSubpageMode;
  companion_runtime_registry().set_app_subpage_mode_all(
      value == "focus" ? Mode::FOCUS : value == "manual" ? Mode::MANUAL : Mode::CARD);
}

inline void companion_set_return_home_on_app_switch(bool enabled) {
  companion_runtime_registry().set_return_home_on_app_switch_all(enabled);
}

inline bool companion_return_home_on_app_switch() {
  return companion_runtime_service().return_home_on_app_switch();
}

inline bool companion_app_subpage_manual() {
  return companion_runtime_service().app_subpage_mode() == CompanionAppSubpageMode::MANUAL;
}

inline std::string companion_pending_auto_subpage_action() {
  return companion_runtime_service().pending_auto_subpage_action();
}

inline std::string companion_take_wake_subpage_action() {
  return companion_runtime_service().take_wake_subpage_action();
}

inline bool companion_consume_auto_subpage_action(const std::string &action_id) {
  return companion_runtime_service().consume_auto_subpage_action(action_id);
}

inline bool companion_action_focused(const CompanionRuntimeSnapshot &snapshot,
                                    const std::string &action_id, bool visual_only = false) {
  if (action_id.empty() || action_id.rfind("shortcut.", 0) == 0 ||
      companion_apple_shortcut_action(action_id) ||
      action_id.rfind("media.", 0) == 0) return false;
  if (!snapshot.connected) return false;
  if (visual_only && snapshot.application_highlight_known &&
      action_id.rfind("folder.", 0) != 0 &&
      action_id.rfind("urlcard.", 0) != 0 && action_id.rfind("window.", 0) != 0 &&
      action_id.rfind("stat.", 0) != 0)
    return snapshot.application_highlight_id == action_id;
  return companion_reported_focus_matches(action_id, snapshot.focused_action_id, snapshot.focused_action_ids);
}

inline bool companion_action_focused(const std::string &action_id, bool visual_only = false) {
  return companion_action_focused(companion_runtime_snapshot(), action_id, visual_only);
}

inline void companion_set_focused_application(std::string application_id) {
  if (application_id.size() > 96) application_id.clear();
  const std::string focused_application_id = companion_focus_application_id(application_id);
  companion_set_focused_action(std::move(application_id));
  std::vector<CompanionActionResultHandler> successes;
  {
    auto &pending = companion_pending_actions();
    std::lock_guard<std::mutex> lock(pending.mutex);
    for (auto &entry : pending.entries) {
      if (!entry.expected_application_id.empty() &&
          entry.expected_application_id == focused_application_id) {
        successes.push_back(std::move(entry.success));
        companion_clear_pending_action(entry);
      }
    }
  }
  for (auto &success : successes) {
    if (success) success();
  }
  companion_request_card_refresh();
}

inline bool companion_application_focused(const std::string &application_id) {
  return companion_action_focused(application_id);
}

inline bool companion_action_active(const std::string &action_id, bool visual_only = false) {
  return companion_action_focused(action_id, visual_only);
}

inline bool companion_app_subpage_opens_on_press(const std::string &action_id,
                                                 const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  const auto mode = runtime.app_subpage_mode();
  return mode == CompanionAppSubpageMode::CARD
      ? runtime.connected()
      : companion_action_focused(runtime.snapshot(), action_id);
}

// Request IDs must not repeat when the active computer changes.
inline uint32_t companion_next_request_number() {
  static std::atomic<uint32_t> number{0};
  return ++number;
}

inline void companion_set_computer_connected(const std::string &computer_id, bool connected) {
  CompanionRuntimeService *found = computer_id.empty()
      ? &companion_runtime_registry().primary()
      : companion_runtime_registry().find_computer(computer_id);
  if (!found) return;
  auto &runtime = *found;
  runtime.set_connected(connected);
  if (!connected) {
    companion_cancel_action_result("", computer_id);
    if (companion_is_active_computer(computer_id))
      companion_subpage_return_requested().store(true);
    if (!computer_id.empty() && companion_active_computer() == computer_id)
      companion_set_active_computer(companion_first_connected_computer());
  }
  // Observers reflect whether any computer remains connected, not this one
  // event, so one computer leaving does not mark the whole connector offline.
  const bool any_connected = companion_runtime_registry().any_connected();
  auto &connection_changed = companion_connection_changed_handler();
  if (connection_changed) connection_changed(any_connected);
  for (const auto &observer : companion_connection_changed_observers())
    if (observer) observer(any_connected);
}

inline void companion_set_connected(bool connected) {
  companion_set_computer_connected("", connected);
}

inline void register_companion_action_sender(CompanionActionSender sender) {
  companion_action_sender() = std::move(sender);
}

inline void register_companion_url_sender(CompanionUrlSender sender) {
  companion_url_sender() = std::move(sender);
}

inline void register_companion_value_sender(CompanionValueSender sender) {
  companion_value_sender() = std::move(sender);
}

inline void register_companion_pairing_provider(CompanionPairingProvider provider) {
  companion_pairing_provider() = std::move(provider);
}

inline std::vector<std::string> companion_shortcut_parts(const std::string &action_id) {
  static const std::string prefix = "shortcut.";
  if (action_id.rfind(prefix, 0) != 0 || action_id.size() <= prefix.size() || action_id.size() > 96) return {};
  std::vector<std::string> parts;
  size_t start = prefix.size();
  while (start <= action_id.size()) {
    const size_t end = action_id.find('+', start);
    parts.push_back(action_id.substr(start, end == std::string::npos ? std::string::npos : end - start));
    if (end == std::string::npos) break;
    start = end + 1;
  }
  return parts;
}

inline bool companion_scoped_shortcut(const std::string &action_id) {
  return action_id.rfind("shortcut.scoped.", 0) == 0;
}

inline bool companion_shortcut_key_valid(const std::string &key, bool scoped) {
  if (key.size() == 1 && ((key[0] >= 'a' && key[0] <= 'z') || (key[0] >= '0' && key[0] <= '9'))) return true;
  static const std::vector<std::string> named_keys{
    "space", "enter", "tab", "escape", "delete", "forwarddelete",
    "left", "right", "up", "down", "home", "end", "pageup", "pagedown",
    "keycomma", "keyperiod", "keyslash", "keysemicolon", "keyquote", "keybackslash", "keyminus",
    "keyequal", "keybracketleft", "keybracketright", "keybackquote",
  };
  if (std::find(named_keys.begin(), named_keys.end(), key) != named_keys.end()) return true;
  if (key.size() >= 2 && key[0] == 'f') {
    const int number = std::atoi(key.c_str() + 1);
    return number >= 1 && number <= 20 && key == "f" + std::to_string(number);
  }
  if (scoped && key == "insert") return true;
  if (!scoped || key.rfind("keypad", 0) != 0) return false;
  const auto suffix = key.substr(6);
  if (suffix.size() == 1 && suffix[0] >= '0' && suffix[0] <= '9') return true;
  return suffix == "plus" || suffix == "minus" || suffix == "multiply" || suffix == "divide" ||
         suffix == "decimal" || suffix == "equal" || suffix == "enter" || suffix == "clear";
}

inline bool companion_shortcut_stroke_valid(const std::vector<std::string> &parts, bool scoped) {
  if (parts.empty() || parts.size() > (scoped ? 6 : 5)) return false;
  bool command = false, control = false, option = false, shift = false, fn = false;
  for (size_t i = 0; i + 1 < parts.size(); i++) {
    const auto &part = parts[i];
    if (part == "command" && !command) command = true;
    else if (part == "control" && !control) control = true;
    else if (part == "option" && !option) option = true;
    else if (part == "shift" && !shift) shift = true;
    else if (part == "function" && scoped && !fn) fn = true;
    else return false;
  }
  return (scoped || command || control || option) && companion_shortcut_key_valid(parts.back(), scoped);
}

inline bool companion_shortcut_action_valid(const std::string &action_id) {
  if (companion_scoped_shortcut(action_id)) {
    if (action_id.size() > 96) return false;
    size_t start = 16;
    for (int count = 0; count < 3; ++count) {
      const auto end = action_id.find('~', start);
      if (!companion_shortcut_stroke_valid(
            companion_shortcut_parts("shortcut." + action_id.substr(start, end - start)), true)) return false;
      if (end == std::string::npos) return true;
      start = end + 1;
    }
    return false;
  }
  if (action_id == "shortcut.tab" || action_id == "shortcut.escape") return true;
  if (action_id == "shortcut.shift+escape") return true;
  if (action_id == "shortcut.left" || action_id == "shortcut.right" ||
      action_id == "shortcut.space" || action_id == "shortcut.function+f") return true;
  const auto parts = companion_shortcut_parts(action_id);
  if (action_id == "shortcut.shift+f6") return true;
  if (parts.size() == 1) {
    const auto &key = parts.front();
    return key == "f6" || key == "claude-escape" || key == "escape-twice" || key == "up" || key == "down" ||
           (key.size() == 1 && key[0] >= '1' && key[0] <= '9');
  }
  return companion_shortcut_stroke_valid(parts, false);
}

inline std::string companion_shortcut_stroke_label(const std::string &stroke) {
  const auto parts = companion_shortcut_parts(stroke);
  std::string label;
  for (size_t i = 0; i + 1 < parts.size(); i++) {
    if (parts[i] == "command") label += "\U000F0633";
    else if (parts[i] == "control") label += "\U000F0634";
    else if (parts[i] == "option") label += "\U000F0635";
    else if (parts[i] == "shift") label += "\U000F0636";
    else if (parts[i] == "function") label += "Fn ";
  }
  std::string key = parts.back();
  if (key.size() == 1 && key[0] >= 'a' && key[0] <= 'z') key[0] = static_cast<char>(key[0] - 'a' + 'A');
  else if (key == "space") key = espdesktop_i18n("Space");
  else if (key == "tab") key = espdesktop_i18n("Tab");
  else if (key == "delete") key = espdesktop_i18n("Delete");
  else if (key == "home") key = espdesktop_i18n_key("keyboard_home");
  else if (key == "end") key = espdesktop_i18n("End");
  else if (key == "enter") key = espdesktop_i18n("Return");
  else if (key == "escape" || key == "claude-escape") key = espdesktop_i18n("Esc");
  else if (key == "escape-twice") key = std::string(espdesktop_i18n("Esc")) + " " + espdesktop_i18n("Esc");
  else if (key == "forwarddelete") key = espdesktop_i18n("Forward Delete");
  else if (key == "left") key = "\U000F004D";
  else if (key == "right") key = "\U000F0054";
  else if (key == "up") key = "\U000F005D";
  else if (key == "down") key = "\U000F0045";
  else if (key == "pageup") key = espdesktop_i18n("Page Up");
  else if (key == "pagedown") key = espdesktop_i18n("Page Down");
  else if (key == "keycomma") key = ",";
  else if (key == "keyperiod") key = ".";
  else if (key == "keyslash") key = "/";
  else if (key == "keysemicolon") key = ";";
  else if (key == "keyquote") key = "'";
  else if (key == "keybackslash") key = "\\";
  else if (key == "keyminus") key = "-";
  else if (key == "keyequal") key = "=";
  else if (key == "keybracketleft") key = "[";
  else if (key == "keybracketright") key = "]";
  else if (key == "keybackquote") key = "`";
  else if (!key.empty()) key[0] = static_cast<char>(std::toupper(static_cast<unsigned char>(key[0])));
  return label + key;
}

inline std::string companion_shortcut_label(const std::string &action_id) {
  if (!companion_shortcut_action_valid(action_id)) return "";
  if (!companion_scoped_shortcut(action_id)) return companion_shortcut_stroke_label(action_id);
  std::string label;
  size_t start = 16;
  while (start < action_id.size()) {
    const auto end = action_id.find('~', start);
    if (!label.empty()) label += " / ";
    label += companion_shortcut_stroke_label("shortcut." + action_id.substr(start, end - start));
    if (end == std::string::npos) break;
    start = end + 1;
  }
  return label;
}


inline bool companion_obs_status_card(const std::string &id) {
  return id.rfind("obs.status.", 0) == 0;
}

inline bool companion_obs_scene_target(std::string_view id) {
  return companion_obs_audio_uuid(id, "obs.target.");
}

inline bool companion_obs_hashed_target(std::string_view id, std::string_view prefix) {
  if (id.size() != prefix.size() + 32 || id.substr(0, prefix.size()) != prefix) return false;
  const auto key = id.substr(prefix.size());
  return std::all_of(key.begin(), key.end(), [](char ch) {
    return (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f');
  });
}

inline bool companion_obs_transition_target(std::string_view id) {
  return companion_obs_hashed_target(id, "obs.transition.select.");
}

inline bool companion_obs_source_target(std::string_view id) {
  return companion_obs_hashed_target(id, "obs.source.");
}

inline bool companion_obs_scene_card(const std::string &id) {
  return companion_obs_scene_target(id) || companion_obs_audio_uuid(id, "obs.scene.") ||
    companion_obs_audio_uuid(id, "obs.preview.");
}

inline bool companion_obs_break_active(std::string_view label) {
  return label == "Resume" || label == "Resuming…" || label.rfind("Resume · ", 0) == 0;
}

inline bool companion_obs_momentary_action(std::string_view id) {
  return id == "obs.replay" || id == "obs.take" || id == "obs.transition" || id == "obs.multiview";
}

inline bool companion_obs_tokenized_card(const std::string &id) {
  return id == "obs.take" || id == "obs.brb" || id == "obs.studio" || id == "obs.transition" ||
    id == "obs.replay.buffer" || companion_obs_output_card(id) || companion_obs_scene_target(id) ||
    companion_obs_transition_target(id) || companion_obs_source_target(id);
}

inline const CompanionAction *companion_published_action(const CompanionRuntimeSnapshot &snapshot,
                                                          const std::string &id) {
  if (!snapshot.connected && id.rfind("obs.", 0) == 0) return nullptr;
  const bool tokenized = companion_obs_tokenized_card(id);
  const auto item = std::find_if(snapshot.actions.begin(), snapshot.actions.end(), [&](const CompanionAction &action) {
    // Saved tiles outlive the short-lived action for the state they show.
    if (action.id == id) return true;
    return tokenized && action.id.size() == id.size() + 37 &&
      action.id[id.size()] == '.' && action.id.compare(0, id.size(), id) == 0;
  });
  return item == snapshot.actions.end() ? nullptr : &*item;
}

inline bool companion_window_action_valid(const std::string &action_id) {
  return companion_window_capability(action_id) != nullptr;
}

inline std::string companion_window_action_label(const std::string &action_id) {
  const auto *capability = companion_window_capability(action_id);
  return capability ? espdesktop_i18n(capability->label) : "";
}

inline bool companion_action_available(const CompanionRuntimeSnapshot &snapshot, const std::string &action_id) {
  if (action_id.empty() || companion_input_device_control_valid(action_id)) return false;
  if (!snapshot.connected) return false;
  if (companion_shortcut_action_valid(action_id)) return snapshot.keyboard_actions_supported;
  if (companion_window_action_valid(action_id)) {
    return std::find(snapshot.window_actions.begin(), snapshot.window_actions.end(), action_id) !=
           snapshot.window_actions.end();
  }
  const auto *action = companion_published_action(snapshot, action_id);
  return action && action->obs_available != false &&
    (!companion_obs_tokenized_card(action_id) || action->id != action_id);
}

inline bool companion_obs_record_stopping(const CompanionRuntimeSnapshot &snapshot) {
  const auto *action = companion_published_action(snapshot, "obs.output.record");
  return action && action->id == "obs.output.record" && action->label == "Stopping";
}

inline const char *companion_obs_output_status_id(const std::string &id) {
  if (id == "obs.output.virtualcam") return "obs.status.virtualcam";
  return id == "obs.output.record" ? "obs.status.record" : "obs.status.stream";
}

inline std::string_view companion_obs_output_status(const CompanionRuntimeSnapshot &snapshot,
                                                    const std::string &id) {
  const auto *status = companion_published_action(snapshot, companion_obs_output_status_id(id));
  if (status && status->obs_state != OBSCardState::unknown) return obs_card_presentation(status->obs_state).detail;
  if (id == "obs.output.record" && companion_obs_record_stopping(snapshot)) return "Stopping";
  if (!status) return "Unavailable";
  const auto separator = status->label.find(" · ");
  return separator == std::string::npos ? "Unavailable"
    : std::string_view(status->label).substr(separator + sizeof(" · ") - 1);
}

inline bool companion_obs_output_active(const CompanionRuntimeSnapshot &snapshot, const std::string &id) {
  const bool record = id == "obs.output.record";
  const auto *published = companion_published_action(snapshot, companion_obs_output_status_id(id));
  if (published && published->obs_state != OBSCardState::unknown) return obs_card_presentation(published->obs_state).lit;
  if (id == "obs.output.virtualcam") return companion_obs_output_status(snapshot, id) == "Active";
  if (companion_published_action(snapshot, record ? "obs.record.active" : "obs.stream.active")) return true;
  const auto status = companion_obs_output_status(snapshot, id);
  return record ? status == "Active" || status == "Paused" || status == "Stopping"
    : status == "Live" || status == "Reconnecting";
}

inline bool companion_obs_output_auto_icon(const std::string &id, const std::string &icon) {
  return icon.empty() || icon == "Auto" || icon == "Monitor" ||
    (id == "obs.output.virtualcam" ? icon == "Video" : id == "obs.output.record" ? icon == "Record" : icon == "Broadcast");
}

inline bool companion_action_available(const std::string &action_id) {
  return companion_action_available(companion_runtime_snapshot(), action_id);
}

inline std::string companion_encoded_url(const std::string &url_config) {
  static const std::string prefix = "url.";
  if (url_config.rfind(prefix, 0) != 0 || url_config.size() <= prefix.size()) return "";
  const std::string encoded = url_config.substr(prefix.size());
  if (encoded.size() > 128 ||
      (encoded.rfind("http%3A%2F%2F", 0) != 0 && encoded.rfind("https%3A%2F%2F", 0) != 0)) return "";
  if (!std::all_of(encoded.begin(), encoded.end(), [](unsigned char byte) {
        return byte >= 0x21 && byte <= 0x7e && byte != '|' && byte != ',';
      })) return "";
  return encoded;
}

inline std::string companion_default_action_label(const std::string &action_id,
                                                  const std::string &url_config = "",
                                                  const CompanionRuntimeSnapshot *state = nullptr) {
  const std::string shortcut_label = companion_shortcut_label(action_id);
  if (!shortcut_label.empty()) return shortcut_label;
  const std::string window_label = companion_window_action_label(action_id);
  if (!window_label.empty()) return window_label;
  if (!companion_encoded_url(url_config).empty()) return espdesktop_i18n("Open URL");
  const auto owned = state ? CompanionRuntimeSnapshot{} : companion_runtime_snapshot();
  const auto &snapshot = state ? *state : owned;
  const auto *action = companion_published_action(snapshot, action_id);
  if (action && !action->label.empty()) return action->label;
  if (action_id == "obs.replay" && companion_published_action(snapshot, "obs.status.program"))
    return espdesktop_i18n("Start Replay Buffer");
  if (action_id.rfind("obs.", 0) == 0) return espdesktop_i18n("Unavailable");
  return action_id.empty() ? espdesktop_i18n_key("mac_app") : action_id;
}

inline std::string companion_default_action_label_with_fallback(
    const std::string &action_id, const std::string &url_config,
    std::string &resolved_label, const CompanionRuntimeSnapshot *snapshot = nullptr) {
  std::string label = companion_default_action_label(action_id, url_config, snapshot);
  if (label == action_id && !resolved_label.empty()) return resolved_label;
  resolved_label = label;
  return label;
}

inline std::string companion_obs_control_label(const std::string &action_id, const std::string &alias,
                                               const std::string &live_label,
                                               const CompanionRuntimeSnapshot *snapshot = nullptr) {
  if (action_id == "obs.multiview") return alias.empty() ? espdesktop_i18n_key("obs_multiview") : alias;
  if (snapshot && companion_obs_output_card(action_id)) {
    const char *title = action_id == "obs.output.virtualcam" ? "Virtual Camera" : action_id == "obs.output.stream" ? "Stream"
      : companion_obs_output_active(*snapshot, action_id) ? "Recording" : "Record";
    return std::string(title) + " · " + std::string(companion_obs_output_status(*snapshot, action_id));
  }
  if (!alias.empty() && (companion_obs_scene_card(action_id) || companion_obs_transition_target(action_id) ||
      companion_obs_source_target(action_id) || companion_obs_audio_uuid(action_id, "obs.mute."))) return alias;
  if (companion_obs_audio_uuid(action_id, "obs.mute.")) return espdesktop_i18n_key("input_state");
  return live_label;
}

inline bool companion_metric_card_should_disable(bool connected, bool preserve_navigation) {
  return !connected && !preserve_navigation;
}

inline bool companion_url_available(const std::string &app_id, const std::string &url_config) {
  (void) app_id;  // URL cards use the system default and do not need an approved app.
  return companion_connected() && !companion_encoded_url(url_config).empty();
}

inline std::string companion_url_card_focus_id(const std::string &url_config) {
  const std::string encoded = companion_encoded_url(url_config);
  if (encoded.empty()) return "";
  uint64_t hash = UINT64_C(14695981039346656037);
  for (unsigned char byte : encoded) {
    hash ^= byte;
    hash *= UINT64_C(1099511628211);
  }
  char result[32];
  snprintf(result, sizeof(result), "urlcard.%016llx", static_cast<unsigned long long>(hash));
  return result;
}

inline bool companion_card_focus_allowed(const std::string &url_config) {
  return url_config.empty() || !companion_encoded_url(url_config).empty();
}

#ifdef USE_LVGL
struct CompanionCardRef {
  lv_obj_t *button = nullptr;
  lv_obj_t *text_label = nullptr;
  std::string action_id;
  std::string computer_id;
  std::string url_config;
  lv_obj_t *value_label = nullptr;
  lv_obj_t *unit_label = nullptr;
  std::string metric_key;
  std::string metric_unit;
  int precision{0};
  bool metric_description{true};
  bool preserve_navigation{false};
  bool dynamic_default_label{false};
  std::string resolved_default_label;
  bool show_focus = true;
  bool focus_draw_seen = false;
  bool last_drawn_focus = false;
  std::string required_focus_id{};
  CompanionAction rendered_obs_action{};
  std::string obs_label_alias{};
  lv_obj_t *obs_mute_icon_label = nullptr;
  const char *obs_mute_icon_off = nullptr;
  const char *obs_mute_icon_on = nullptr;
  lv_obj_t *obs_detail = nullptr;
  lv_obj_t *obs_state_icon = nullptr;
  lv_obj_t *shortcut_detail = nullptr;
  uint32_t shortcut_binding = 0;
};

struct CompanionSliderRef {
  lv_obj_t *slider = nullptr;
  lv_obj_t *icon_label = nullptr;
  std::string control_id;
  std::string computer_id;
  bool has_icon_on = false;
  const char *icon_off = nullptr;
  const char *icon_on = nullptr;
  lv_obj_t *text_label = nullptr;
  std::string base_label{};
};

inline void companion_apply_card_focus(lv_obj_t *button, const std::string &action_id,
                                       const std::string &url_config = "",
                                       bool show_focus = true,
                                       const CompanionRuntimeSnapshot *snapshot = nullptr) {
  if (!button) return;
  if (companion_obs_audio_uuid(action_id, "obs.mute.")) return;
  // A URL card targets a page inside the app, but Companion only reports the
  // frontmost app. Keep URL cards from appearing active for the wrong page.
  bool active = false;
  if (show_focus && !companion_obs_momentary_action(action_id) && companion_card_focus_allowed(url_config)) {
    const std::string focus_id = url_config.empty() ? action_id : companion_url_card_focus_id(url_config);
    if (companion_obs_scene_card(action_id) || companion_obs_output_card(action_id) || action_id == "obs.studio" ||
        action_id == "obs.brb" || action_id == "obs.replay.buffer" || companion_obs_transition_target(action_id) ||
        companion_obs_source_target(action_id)) {
      const auto owned = snapshot ? CompanionRuntimeSnapshot{} : companion_runtime_snapshot();
      const auto &current = snapshot ? *snapshot : owned;
      const auto *published = companion_published_action(current, action_id);
      if (companion_obs_output_card(action_id)) {
        active = companion_obs_output_active(current, action_id);
      } else if (published && published->obs_state != OBSCardState::unknown) {
        active = obs_card_presentation(published->obs_state).lit;
      } else if (action_id == "obs.studio" || action_id == "obs.replay.buffer") {
        const auto *mode = companion_published_action(current, action_id);
        active = mode && mode->label == "On";
      } else if (action_id == "obs.brb") {
        const auto *action = companion_published_action(current, action_id);
        active = action && companion_obs_break_active(action->label);
      } else if (companion_obs_source_target(action_id)) {
        active = companion_published_action(current, "obs.source.visible." + action_id.substr(sizeof("obs.source.") - 1));
      } else if (companion_obs_transition_target(action_id)) {
        const auto *selected = companion_published_action(current, "obs.transition.selected");
        active = selected && selected->label == action_id;
      } else {
        const std::string scene_id = action_id.substr(action_id.rfind('.') + 1);
        active = companion_action_available(current, action_id) &&
          companion_published_action(current, "obs.selected." + scene_id);
      }
    } else {
      active = snapshot ? companion_action_focused(*snapshot, focus_id, true)
                        : companion_action_active(focus_id, true);
    }
  }
  // Focus is a background visual update, never a prerequisite for a touch
  // action. Avoid resyncing descendants/redrawing cards on unchanged snapshots.
  if (lv_obj_has_state(button, LV_STATE_CHECKED) != active) {
    set_card_checked_state(button, active);
    ESP_LOGD("companion_focus", "Card %s highlight=%d at=%u", action_id.c_str(), active, unsigned(esphome::millis()));
  }
}

struct CompanionMuteRef {
  lv_obj_t *button = nullptr;
  std::string control_id;
  std::string computer_id;
  lv_obj_t *icon_label = nullptr;
  const char *icon_unmuted = nullptr;
  const char *icon_muted = nullptr;
  lv_obj_t *text_label = nullptr;
  std::string resting_label{};
  lv_obj_t *detail_label = nullptr;
};

struct CompanionViewRegistry {
  std::vector<CompanionCardRef> cards;
  std::vector<CompanionSliderRef> sliders;
  std::vector<CompanionMuteRef> mutes;
  std::string pending_focus_frame;
};

inline CompanionViewRegistry &companion_view_registry() {
  auto *core = espdesktop::active_espdesktop_app_core();
  if (core == nullptr) std::abort();
  return core->companion_view_service<CompanionViewRegistry>();
}

inline std::vector<CompanionCardRef> &companion_card_refs() {
  return companion_view_registry().cards;
}

inline std::vector<CompanionSliderRef> &companion_slider_refs() {
  return companion_view_registry().sliders;
}

inline void companion_forget_card(lv_obj_t *button) {
  auto &refs = companion_card_refs();
  refs.erase(std::remove_if(refs.begin(), refs.end(), [button](const CompanionCardRef &ref) {
    return ref.button == button;
  }), refs.end());
}

inline void companion_card_deleted(lv_event_t *event) {
  companion_forget_card(static_cast<lv_obj_t *>(lv_event_get_target(event)));
}

inline void companion_card_focus_drawn(lv_event_t *event) {
  auto *button = static_cast<lv_obj_t *>(lv_event_get_target(event));
  for (auto &ref : companion_card_refs()) {
    if (ref.button != button || !ref.metric_key.empty()) continue;
    const bool active = lv_obj_has_state(button, LV_STATE_CHECKED);
    if (!ref.focus_draw_seen || ref.last_drawn_focus != active) {
      ref.focus_draw_seen = true;
      ref.last_drawn_focus = active;
      ESP_LOGD("companion_focus", "Card %s drawn=%d at=%u", ref.action_id.c_str(), active, unsigned(esphome::millis()));
      if (active && ref.action_id == companion_runtime_service().highlighted_application())
        companion_view_registry().pending_focus_frame = ref.action_id;
    }
    return;
  }
}

// Called after the display driver confirms its completed frame is on scanout.
inline void companion_focus_frame_presented() {
  auto &pending = companion_view_registry().pending_focus_frame;
  if (pending.empty()) return;
  ESP_LOGD("companion_focus", "Frame %s presented at=%u", pending.c_str(), unsigned(esphome::millis()));
  pending.clear();
}

inline void companion_slider_deleted(lv_event_t *event) {
  lv_obj_t *slider = static_cast<lv_obj_t *>(lv_event_get_target(event));
  auto &refs = companion_slider_refs();
  refs.erase(std::remove_if(refs.begin(), refs.end(), [slider](const CompanionSliderRef &ref) {
    return ref.slider == slider;
  }), refs.end());
}

inline void companion_track_slider(lv_obj_t *slider, const std::string &control_id,
                                   lv_obj_t *icon_label, bool has_icon_on,
                                   const char *icon_off, const char *icon_on,
                                   lv_obj_t *text_label = nullptr, const std::string &base_label = {},
                                   const std::string &computer_id = "") {
  if (!slider || !companion_volume_control_valid(control_id)) return;
  auto &refs = companion_slider_refs();
  auto existing = std::find_if(refs.begin(), refs.end(), [slider](const CompanionSliderRef &ref) {
    return ref.slider == slider;
  });
  CompanionSliderRef ref{slider, icon_label, control_id, computer_id, has_icon_on, icon_off,
                         icon_on, text_label, base_label};
  if (existing != refs.end()) {
    *existing = std::move(ref);
  } else {
    refs.push_back(std::move(ref));
    lv_obj_add_event_cb(slider, companion_slider_deleted, LV_EVENT_DELETE, nullptr);
  }
  companion_request_card_refresh();
}

inline lv_obj_t *companion_create_card_detail(lv_obj_t *button) {
  auto *detail = lv_label_create(button);
  lv_obj_set_width(detail, lv_pct(100));
  lv_label_set_long_mode(detail, LV_LABEL_LONG_DOT);
  lv_obj_set_style_text_opa(detail, LV_OPA_80, LV_PART_MAIN);
  return detail;
}

inline void companion_layout_card_detail(lv_obj_t *title, lv_obj_t *detail) {
  const auto *font = lv_obj_get_style_text_font(detail, LV_PART_MAIN);
  const int height = lv_font_get_line_height(font);
  lv_obj_set_height(detail, height);
  lv_obj_align(detail, LV_ALIGN_BOTTOM_LEFT, 0, 0);
  lv_obj_align(title, LV_ALIGN_BOTTOM_LEFT, 0, -height - 2);
}

inline void companion_render_mic_detail(lv_obj_t *detail, bool available, bool muted,
                                        bool no_input_device = false) {
  if (!detail || !lv_obj_is_valid(detail)) return;
  const auto label = normalize_display_text(espdesktop_i18n_key(
    available ? (muted ? "muted" : "live") : (no_input_device ? "no_audio_input" : "unavailable")));
  if (label != lv_label_get_text(detail)) lv_label_set_text(detail, label.c_str());
}

inline void companion_render_mute(const CompanionMuteRef &ref, bool muted, bool checked) {
  if (lv_obj_has_state(ref.button, LV_STATE_CHECKED) != checked)
    set_card_checked_state(ref.button, checked);
  const char *icon = muted ? ref.icon_muted : ref.icon_unmuted;
  if (icon && ref.icon_label && lv_obj_is_valid(ref.icon_label) &&
      std::strcmp(lv_label_get_text(ref.icon_label), icon) != 0)
    lv_label_set_text(ref.icon_label, icon);
}

inline OBSCardState companion_obs_mute_state(const CompanionAction *action) {
  if (!action || action->obs_available == false) return OBSCardState::unknown;
  if (action->obs_state != OBSCardState::unknown) return action->obs_state;
  if (action->label.rfind("Muted · ", 0) == 0) return OBSCardState::audio_muted;
  if (action->label.rfind("Unmuted · ", 0) == 0) return OBSCardState::audio_live;
  return OBSCardState::unknown;
}

inline void companion_render_obs_mute(const CompanionCardRef &ref, const CompanionRuntimeSnapshot &snapshot) {
  if (!ref.obs_mute_icon_label) return;
  const auto state = companion_obs_mute_state(
    snapshot.connected ? companion_published_action(snapshot, ref.action_id) : nullptr);
  const bool muted = state == OBSCardState::audio_muted;
  const bool live = state == OBSCardState::audio_live;
  companion_render_mute({ref.button, ref.action_id, ref.computer_id, ref.obs_mute_icon_label,
                         ref.obs_mute_icon_off, ref.obs_mute_icon_on}, muted, live);
}

inline void companion_render_value_mute(const CompanionMuteRef &ref, bool available, bool muted,
                                        bool no_input_device = false) {
  const bool microphone = ref.control_id == "media.input_mute";
  companion_render_mute(ref, muted, available && (microphone ? !muted : muted));
  companion_render_mic_detail(ref.detail_label, available, muted, microphone && no_input_device);
}

inline void companion_apply_mute_state(const CompanionMuteRef &ref,
                                       const CompanionRuntimeSnapshot &snapshot) {
  const auto value = std::find_if(snapshot.values.begin(), snapshot.values.end(),
    [&ref](const CompanionValue &candidate) { return candidate.id == ref.control_id; });
  const bool available = snapshot.connected && value != snapshot.values.end();
  const bool muted = available && companion_runtime_service().displayed_mute_value(ref.control_id, value->value) > 0;
  if (lv_obj_has_state(ref.button, LV_STATE_DISABLED) == available)
    set_card_disabled_state(ref.button, !available);
  companion_render_value_mute(ref, available, muted, snapshot.connected && snapshot.no_input_device);
  if (companion_obs_cough_control(ref.control_id) && ref.text_label && lv_obj_is_valid(ref.text_label)) {
    const auto label = muted ? normalize_display_text(espdesktop_i18n("Muted")) : ref.resting_label;
    if (label != lv_label_get_text(ref.text_label)) lv_label_set_text(ref.text_label, label.c_str());
  }
}

inline void companion_paint_mute_preview(const std::string &control, int value,
                                         const std::string &computer_id = "") {
  for (const auto &ref : companion_view_registry().mutes) {
    if (!computer_id.empty() && ref.computer_id != computer_id) continue;
    if (ref.control_id == control && lv_obj_is_valid(ref.button) &&
        !lv_obj_has_state(ref.button, LV_STATE_DISABLED)) {
      companion_render_value_mute(ref, true, value > 0);
    }
  }
}

inline bool companion_erase_mute_ref(lv_obj_t *button) {
  auto &refs = companion_view_registry().mutes;
  const auto previous_size = refs.size();
  refs.erase(std::remove_if(refs.begin(), refs.end(), [button](const auto &ref) {
    return ref.button == button;
  }), refs.end());
  return refs.size() != previous_size;
}

inline void companion_mute_deleted(lv_event_t *event) {
  companion_erase_mute_ref(static_cast<lv_obj_t *>(lv_event_get_target(event)));
}

inline bool companion_forget_mute(lv_obj_t *button) {
  for (const auto &ref : companion_view_registry().mutes) {
    if (ref.button != button) continue;
    if (ref.detail_label && lv_obj_is_valid(ref.detail_label)) lv_obj_del(ref.detail_label);
    break;
  }
  if (!companion_erase_mute_ref(button)) return false;
  lv_obj_remove_event_cb(button, companion_mute_deleted);
  return true;
}

inline std::string companion_tracked_mute_control(lv_obj_t *button, lv_obj_t **text_label = nullptr,
                                                  std::string *computer_id = nullptr) {
  const auto &refs = companion_view_registry().mutes;
  const auto found = std::find_if(refs.begin(), refs.end(), [button](const auto &ref) {
    return ref.button == button;
  });
  if (text_label) *text_label = found == refs.end() ? nullptr : found->text_label;
  if (computer_id) *computer_id = found == refs.end() ? std::string{} : found->computer_id;
  return found == refs.end() ? std::string{} : found->control_id;
}

inline void companion_track_mute(lv_obj_t *button, const std::string &control_id,
                                  lv_obj_t *icon_label = nullptr,
                                  const char *icon_unmuted = nullptr,
                                  const char *icon_muted = nullptr,
                                  lv_obj_t *text_label = nullptr,
                                  const std::string &computer_id = "") {
  if (!button || !(companion_mute_control_valid(control_id) ||
                   control_id == COMPANION_COUGH_ID || companion_obs_cough_control(control_id))) return;
  companion_forget_mute(button);
  companion_view_registry().mutes.push_back(
    {button, control_id, computer_id, icon_label, icon_unmuted, icon_muted, text_label,
     text_label ? lv_label_get_text(text_label) : ""});
  lv_obj_add_event_cb(button, companion_mute_deleted, LV_EVENT_DELETE, nullptr);
  companion_request_card_refresh();
}

inline void companion_setup_mic_mute_detail(lv_obj_t *button, const lv_font_t *font) {
  for (auto &ref : companion_view_registry().mutes) {
    if (ref.button != button || !ref.text_label) continue;
    if (!ref.detail_label) {
      ref.detail_label = companion_create_card_detail(button);
      companion_apply_mute_state(ref, companion_runtime_for(ref.computer_id).snapshot());
      set_card_content_disabled(button, lv_obj_has_state(button, LV_STATE_DISABLED));
      sync_card_checked_text_color(button);
    }
    if (font) lv_obj_set_style_text_font(ref.detail_label, font, LV_PART_MAIN);
    companion_layout_card_detail(ref.text_label, ref.detail_label);
    return;
  }
}

inline void companion_track_card(lv_obj_t *button, const std::string &action_id,
                                 const std::string &url_config = "",
                                 lv_obj_t *text_label = nullptr,
                                 bool dynamic_default_label = false,
                                 bool show_focus = true,
                                 const std::string &obs_label_alias = "",
                                 lv_obj_t *obs_mute_icon_label = nullptr,
                                 const char *obs_mute_icon_off = nullptr,
                                 const char *obs_mute_icon_on = nullptr,
                                 const std::string &computer_id = "") {
  if (!button) return;
  auto &refs = companion_card_refs();
  auto existing = std::find_if(refs.begin(), refs.end(), [button](const CompanionCardRef &ref) {
    return ref.button == button;
  });
  if (existing != refs.end()) {
    if (companion_metric_key_valid(action_id) && !existing->metric_key.empty()) return;
    if (existing->action_id != action_id || existing->url_config != url_config)
      existing->resolved_default_label.clear();
    existing->action_id = action_id;
    existing->computer_id = computer_id;
    existing->url_config = url_config;
    existing->dynamic_default_label = dynamic_default_label;
    existing->obs_label_alias = obs_label_alias;
    existing->obs_detail = nullptr;
    existing->obs_state_icon = nullptr;
    existing->obs_mute_icon_label = obs_mute_icon_label;
    existing->obs_mute_icon_off = obs_mute_icon_off;
    existing->obs_mute_icon_on = obs_mute_icon_on;
    existing->show_focus = show_focus;
    if (obs_mute_icon_label || dynamic_default_label) {
      const auto state = companion_runtime_for(existing->computer_id).snapshot();
      if (obs_mute_icon_label) companion_render_obs_mute(*existing, state);
      if (dynamic_default_label) {
        (void) companion_default_action_label_with_fallback(
          action_id, url_config, existing->resolved_default_label, &state);
      }
    }
    // The periodic config tracker does not have the label pointer. Preserve
    // the pointer registered while the card was rendered so state updates can
    // continue replacing the Play/Pause label.
    if (text_label) {
      existing->text_label = text_label;
      existing->shortcut_detail = nullptr;
      existing->shortcut_binding = 0;
    }
    existing->metric_key.clear();
    existing->metric_unit.clear();
    existing->value_label = nullptr;
    existing->unit_label = nullptr;
    return;
  }
  CompanionRuntimeSnapshot state;
  if (dynamic_default_label || obs_mute_icon_label)
    state = companion_runtime_for(computer_id).snapshot();
  std::string resolved_default_label;
  if (dynamic_default_label) {
    (void) companion_default_action_label_with_fallback(
      action_id, url_config, resolved_default_label, &state);
  }
  refs.push_back({button, text_label, action_id, computer_id, url_config, nullptr, nullptr, "",
                  "", 0, false, false, dynamic_default_label, resolved_default_label, show_focus});
  refs.back().obs_label_alias = obs_label_alias;
  refs.back().obs_mute_icon_label = obs_mute_icon_label;
  refs.back().obs_mute_icon_off = obs_mute_icon_off;
  refs.back().obs_mute_icon_on = obs_mute_icon_on;
  if (obs_mute_icon_label) companion_render_obs_mute(refs.back(), state);
  lv_obj_add_event_cb(button, companion_card_deleted, LV_EVENT_DELETE, nullptr);
  lv_obj_add_event_cb(button, companion_card_focus_drawn, LV_EVENT_DRAW_POST_END, nullptr);
}

inline const char *companion_obs_status_icon(const std::string &id, const std::string &status, bool available) {
  if (!available || status == "Unknown") return "Monitor Off";
  if (id == "obs.status.program") return "Monitor";
  const bool stream = id == "obs.status.stream" || id == "obs.output.stream";
  for (const auto &entry : OBS_OUTPUT_STATUS_ICONS)
    if (status == entry.status) return id == "obs.output.virtualcam" ? entry.virtualcam : stream ? entry.stream : entry.record;
  return "Monitor Off";
}

inline bool companion_obs_scene_on_program(const CompanionRuntimeSnapshot &snapshot, const std::string &id) {
  const auto *scene = companion_published_action(snapshot, id);
  if (scene && scene->obs_state != OBSCardState::unknown)
    return scene->obs_state == OBSCardState::scene_live || scene->obs_state == OBSCardState::scene_program ||
      scene->obs_state == OBSCardState::scene_program_preview;

  const std::string scene_id = id.substr(id.rfind('.') + 1);
  if (companion_published_action(snapshot, "obs.program." + scene_id)) return true;
  const auto *studio = companion_published_action(snapshot, "obs.studio");
  return studio && studio->label == "Off" && companion_published_action(snapshot, "obs.selected." + scene_id);
}

inline void companion_render_obs_detail(CompanionCardRef &ref, const std::string &label,
                                        const CompanionRuntimeSnapshot &snapshot, bool refreshing = false) {
  if (!ref.obs_detail || !lv_obj_is_valid(ref.obs_detail) || !ref.text_label) return;
  if (companion_obs_audio_uuid(ref.action_id, "obs.mute.")) {
    if (normalize_display_text(label) != lv_label_get_text(ref.text_label))
      lv_label_set_display_text(ref.text_label, label.c_str());
    const auto *action = companion_published_action(snapshot, ref.action_id);
    const auto state = companion_obs_mute_state(action);
    const bool muted = state == OBSCardState::audio_muted;
    companion_render_mic_detail(ref.obs_detail, snapshot.connected &&
      (muted || state == OBSCardState::audio_live), muted);
    if (!refreshing) companion_layout_card_detail(ref.text_label, ref.obs_detail);
    return;
  }
  const std::string separator = " · ";
  const auto split = label.find(separator);
  const bool take = ref.action_id == "obs.take";
  const char *name = take ? "Take Live"
    : ref.action_id == "obs.replay" ? "Save Replay"
    : ref.action_id == "obs.replay.buffer" ? "Replay Buffer"
    : ref.action_id == "obs.status.program" ? "Program"
    : ref.action_id == "obs.status.stream" ? "Stream"
    : ref.action_id == "obs.status.record" ? "Recording"
    : "Break";
  const bool output = companion_obs_output_card(ref.action_id);
  const bool scene = companion_obs_scene_card(ref.action_id);
  const bool studio = ref.action_id == "obs.studio";
  const bool transition = ref.action_id == "obs.transition";
  const bool direct_transition = companion_obs_transition_target(ref.action_id);
  const bool brb = ref.action_id == "obs.brb";
  std::string primary = !ref.obs_label_alias.empty() ? ref.obs_label_alias
    : (scene || direct_transition) ? label
    : output && ref.action_id == "obs.output.virtualcam" ? espdesktop_i18n_key("label_obs_virtual_camera")
    : output ? espdesktop_i18n(label.substr(0, split))
    : studio ? espdesktop_i18n_key("label_obs_studio_mode")
    : transition ? espdesktop_i18n_key("label_obs_transition")
    : brb ? espdesktop_i18n_key("label_obs_break") : espdesktop_i18n(name);
  const bool already_on_break = brb && label == "BRB · Already on break";
  const bool scene_live = scene && companion_obs_scene_on_program(snapshot, ref.action_id);
  std::string detail = scene ? espdesktop_i18n_key(scene_live ? "live" : "label_obs_scene")
    : direct_transition ? (ref.rendered_obs_action.id.size() > ref.action_id.size()
        ? espdesktop_i18n_key("label_obs_transition") : espdesktop_i18n("Unavailable"))
    : (studio || ref.action_id == "obs.replay.buffer") ? espdesktop_i18n(label)
    : ref.action_id == "obs.replay" ? (label == name ? espdesktop_i18n("Ready") : espdesktop_i18n(label))
    : transition ? label
    : already_on_break ? ""
    : (split != std::string::npos ? label.substr(split + separator.size()) : (label == name ? "" : label));
  if (brb) {
    if (companion_obs_break_active(label)) detail = espdesktop_i18n_key("label_obs_resume");
    else if (ref.rendered_obs_action.id.rfind("obs.brb.", 0) == 0 || label == "Starting BRB…")
      detail = espdesktop_i18n("Start");
  }
  if (brb || studio || ref.action_id == "obs.replay" || ref.action_id == "obs.replay.buffer" || take) {
    const auto *action = companion_published_action(snapshot, ref.action_id);
    if (action && action->obs_state != OBSCardState::unknown) {
      const auto *text = obs_card_presentation(action->obs_state).detail;
      if (action->obs_state == OBSCardState::break_resume) detail = espdesktop_i18n_key("label_obs_resume");
      else if (*text) detail = espdesktop_i18n(text);
      else detail = action->obs_detail;
    }
    const bool take_ready = take && action && (action->obs_state == OBSCardState::take_ready ||
      (action->obs_state == OBSCardState::unknown && action->id != ref.action_id));
    if (take_ready) {
      if (!detail.empty() && (ref.obs_label_alias.empty() || ref.obs_label_alias == name))
        primary = std::string(espdesktop_i18n_key("label_obs_take")) + " " + detail;
      const auto *selected = companion_published_action(snapshot, "obs.transition");
      detail = selected ? selected->label : "";
    } else if (take && action && (action->obs_state == OBSCardState::take_same_scene ||
        (action->obs_state == OBSCardState::unknown && label == "Take Live · Already on Program"))) {
      if (ref.obs_label_alias.empty() || ref.obs_label_alias == name)
        primary = espdesktop_i18n_key("label_obs_currently_live");
      detail.clear();
    } else if (take && action && (action->obs_state == OBSCardState::take_transitioning ||
        (action->obs_state == OBSCardState::unknown && label == "Take Live · Transitioning"))) {
      if (refreshing) return;  // Keep the previous text until OBS sends the next settled state.
      detail.clear();
    }
  }
  if (ref.obs_state_icon) {
    const auto *icon = find_icon(scene ? (scene_live ? "Broadcast" : "Image Card Loading")
      : companion_obs_status_icon(ref.action_id, detail, split != std::string::npos));
    if (std::strcmp(icon, lv_label_get_text(ref.obs_state_icon)) != 0) lv_label_set_text(ref.obs_state_icon, icon);
  }
  if (output || (ref.obs_state_icon && !scene && ref.action_id != "obs.status.program")) detail = espdesktop_i18n(detail);
  if (normalize_display_text(primary) != lv_label_get_text(ref.text_label))
    lv_label_set_display_text(ref.text_label, primary.c_str());
  const bool detail_changed = normalize_display_text(detail) != lv_label_get_text(ref.obs_detail);
  if (detail_changed)
    lv_label_set_display_text(ref.obs_detail, detail.c_str());
  if (refreshing && !detail_changed) return;
  lv_obj_align(ref.obs_detail, LV_ALIGN_BOTTOM_LEFT, 0, 0);
  if (take || scene) {
    // These subtitles are one line. Position the title without forcing LVGL
    // to lay out the screen in the middle of an OBS update.
    const auto *font = lv_obj_get_style_text_font(ref.obs_detail, LV_PART_MAIN);
    lv_obj_align(ref.text_label, LV_ALIGN_BOTTOM_LEFT, 0,
                 detail.empty() ? 0 : -static_cast<int>(lv_font_get_line_height(font)) - 2);
    return;
  }
  lv_obj_update_layout(ref.obs_detail);
  lv_obj_align(ref.text_label, LV_ALIGN_BOTTOM_LEFT, 0, detail.empty() ? 0 : -lv_obj_get_height(ref.obs_detail) - 2);
}

inline bool companion_obs_keep_content_bright(const CompanionRuntimeSnapshot &snapshot, const std::string &id) {
  return companion_obs_output_card(id) && companion_obs_output_status(snapshot, id) != "Unavailable";
}

inline void companion_update_obs_detail_contrast(const CompanionCardRef &ref, bool keep_content_bright) {
  const bool disabled = lv_obj_has_state(ref.button, LV_STATE_DISABLED);
  // LVGL skips the release event if OBS makes the card unavailable during touch.
  if (disabled && companion_obs_momentary_action(ref.action_id) &&
      lv_obj_has_state(ref.button, LV_STATE_PRESSED)) {
    lv_obj_clear_state(ref.button, LV_STATE_PRESSED);
    sync_card_checked_text_color(ref.button);
  }
  if (!ref.obs_detail) return;
  const bool dim = disabled && !keep_content_bright;
  if (lv_obj_has_state(ref.text_label, LV_STATE_DISABLED) != dim ||
      lv_obj_has_state(ref.obs_detail, LV_STATE_DISABLED) != dim)
    set_card_content_disabled(ref.button, dim);
}

inline void companion_setup_obs_detail(lv_obj_t *button, const lv_font_t *font, lv_obj_t *state_icon = nullptr) {
  for (auto &ref : companion_card_refs()) {
    if (ref.button != button) continue;
    if (!ref.obs_detail) ref.obs_detail = companion_create_card_detail(button);
    ref.obs_state_icon = state_icon;
    if (font) lv_obj_set_style_text_font(ref.obs_detail, font, LV_PART_MAIN);
    if (ref.action_id == "obs.take" || companion_obs_scene_card(ref.action_id)) {
      const auto *detail_font = lv_obj_get_style_text_font(ref.obs_detail, LV_PART_MAIN);
      lv_obj_set_height(ref.obs_detail, lv_font_get_line_height(detail_font));
    }
    const auto snapshot = companion_runtime_for(ref.computer_id).snapshot();
    const auto live = companion_default_action_label(ref.action_id, "", &snapshot);
    const std::string label = companion_obs_scene_card(ref.action_id) ? lv_label_get_text(ref.text_label)
      : companion_obs_control_label(ref.action_id, ref.obs_label_alias, live, &snapshot);
    companion_render_obs_detail(ref, label, snapshot);
    companion_update_obs_detail_contrast(ref, companion_obs_keep_content_bright(snapshot, ref.action_id));
    return;
  }
}

inline void companion_set_rendered_obs_action(CompanionCardRef &ref, const CompanionRuntimeSnapshot &snapshot) {
  const auto *action = companion_published_action(snapshot, ref.action_id);
  ref.rendered_obs_action = action ? *action : CompanionAction{};
}

inline void companion_remember_rendered_obs(lv_obj_t *button, const CompanionRuntimeSnapshot &snapshot) {
  for (auto &ref : companion_card_refs()) {
    if (ref.button != button || !companion_obs_tokenized_card(ref.action_id)) continue;
    companion_set_rendered_obs_action(ref, snapshot);
    return;
  }
}

inline CompanionAction companion_rendered_obs_action(lv_obj_t *button) {
  for (const auto &ref : companion_card_refs())
    if (ref.button == button && companion_obs_tokenized_card(ref.action_id)) return ref.rendered_obs_action;
  return {};
}

inline void companion_track_metric_card(lv_obj_t *button, lv_obj_t *value_label,
                                        lv_obj_t *unit_label, const std::string &metric_key,
                                        const std::string &unit, int precision,
                                        bool preserve_navigation = false,
                                        bool metric_description = true,
                                        const std::string &computer_id = "") {
  if (!button || !companion_metric_key_valid(metric_key)) return;
  auto &refs = companion_card_refs();
  auto existing = std::find_if(refs.begin(), refs.end(), [button](const CompanionCardRef &ref) {
    return ref.button == button;
  });
  CompanionCardRef value{button, nullptr, "", computer_id, "", value_label, unit_label, metric_key,
                         unit, std::max(0, std::min(2, precision)), metric_description,
                         preserve_navigation};
  if (existing != refs.end()) {
    *existing = std::move(value);
  } else {
    refs.push_back(std::move(value));
    lv_obj_add_event_cb(button, companion_card_deleted, LV_EVENT_DELETE, nullptr);
  }
  companion_request_card_refresh();
}

inline bool companion_required_focus_ready(const std::string &required,
                                           const CompanionRuntimeSnapshot &snapshot) {
  return required.empty() || companion_action_focused(snapshot, required);
}

inline void companion_require_card_focus(lv_obj_t *button, const std::string &required) {
  for (auto &ref : companion_card_refs()) {
    if (ref.button != button) continue;
    ref.required_focus_id = required;
    const auto snapshot = companion_runtime_for(ref.computer_id).snapshot();
    const bool available = companion_action_available(snapshot, ref.action_id) &&
      companion_required_focus_ready(required, snapshot);
    if (lv_obj_has_state(button, LV_STATE_DISABLED) == available)
      set_card_disabled_state(button, !available);
    return;
  }
}

// One snapshot copy per distinct computer per refresh keeps a multi-computer
// dashboard from copying every catalogue for every card.
class CompanionSnapshotCache {
 public:
  const CompanionRuntimeSnapshot &get(const std::string &computer_id,
                                      const CompanionRuntimeSnapshot &fallback) {
    if (computer_id.empty()) return fallback;
    for (size_t index = 0; index < this->count_; index++)
      if (this->ids_[index] == computer_id) return this->snapshots_[index];
    if (this->count_ < this->snapshots_.size()) {
      this->ids_[this->count_] = computer_id;
      this->snapshots_[this->count_] = companion_runtime_for(computer_id).snapshot();
      return this->snapshots_[this->count_++];
    }
    return fallback;
  }

 private:
  std::array<std::string, COMPANION_MAX_COMPUTER_RUNTIMES> ids_{};
  std::array<CompanionRuntimeSnapshot, COMPANION_MAX_COMPUTER_RUNTIMES> snapshots_{};
  size_t count_{0};
};

inline void companion_refresh_card_focus(const CompanionRuntimeSnapshot &snapshot) {
  CompanionSnapshotCache cache;
  for (auto &ref : companion_card_refs()) {
    if (!ref.button || !lv_obj_is_valid(ref.button) || !ref.metric_key.empty()) continue;
    const CompanionRuntimeSnapshot &state = cache.get(ref.computer_id, snapshot);
    if (!ref.required_focus_id.empty()) {
      const bool available = companion_action_available(state, ref.action_id) &&
        companion_required_focus_ready(ref.required_focus_id, state);
      if (lv_obj_has_state(ref.button, LV_STATE_DISABLED) == available)
        set_card_disabled_state(ref.button, !available);
    }
    companion_apply_card_focus(ref.button, ref.action_id, ref.url_config, ref.show_focus, &state);
  }
}

inline void companion_render_slider(const CompanionSliderRef &ref, const CompanionRuntimeSnapshot &snapshot) {
  const auto value = std::find_if(snapshot.values.begin(), snapshot.values.end(),
    [&ref](const CompanionValue &candidate) { return candidate.id == ref.control_id; });
  const bool available = snapshot.connected && value != snapshot.values.end();
  if (ref.text_label && lv_obj_is_valid(ref.text_label)) {
    const auto *action = ref.base_label.empty() ? companion_published_action(snapshot, ref.control_id) : nullptr;
    const std::string &title = action ? action->label : ref.base_label;
    std::string label = title;
    if (!available) {
      if (!label.empty()) label += '\n';
      label += espdesktop_i18n("Unavailable");
    }
    const auto normalized = normalize_display_text(label);
    if (normalized != lv_label_get_text(ref.text_label))
      lv_label_set_display_text(ref.text_label, label.c_str());
  }
  if (available) {
    lv_slider_set_value(ref.slider, value->value, LV_ANIM_OFF);
    lv_obj_send_event(ref.slider, LV_EVENT_VALUE_CHANGED, nullptr);
    if (ref.has_icon_on && ref.icon_label && lv_obj_is_valid(ref.icon_label)) {
      lv_label_set_text(
        ref.icon_label, value->value > 0 ? ref.icon_on : ref.icon_off);
    }
    lv_obj_clear_state(ref.slider, LV_STATE_DISABLED);
  } else {
    lv_obj_add_state(ref.slider, LV_STATE_DISABLED);
  }
}

inline void companion_refresh_action_card(CompanionCardRef &ref,
                                          const CompanionRuntimeSnapshot &fallback,
                                          CompanionSnapshotCache &cache) {
  const CompanionRuntimeSnapshot &snapshot = cache.get(ref.computer_id, fallback);
  if (ref.text_label && lv_obj_is_valid(ref.text_label) &&
      (ref.dynamic_default_label || ref.obs_detail)) {
    // Keep the last friendly name if a disconnected Mac no longer supplies it.
    std::string label = lv_label_get_text(ref.text_label);
    if (ref.dynamic_default_label) {
      const std::string live_label = companion_default_action_label_with_fallback(
        ref.action_id, ref.url_config, ref.resolved_default_label, &snapshot);
      label = companion_obs_control_label(ref.action_id, ref.obs_label_alias, live_label, &snapshot);
    }
    if (ref.obs_detail) companion_render_obs_detail(ref, label, snapshot, true);
    else if (normalize_display_text(label) != lv_label_get_text(ref.text_label))
      lv_label_set_display_text(ref.text_label, label.c_str());
  }
  const bool available = ref.url_config.empty()
    ? companion_action_available(snapshot, ref.action_id)
    : companion_url_available(ref.action_id, ref.url_config);

  if (lv_obj_has_state(ref.button, LV_STATE_DISABLED) == available)
    set_card_disabled_state(ref.button, !available);
  companion_apply_card_focus(ref.button, ref.action_id, ref.url_config, ref.show_focus, &snapshot);
  if (ref.obs_detail || companion_obs_momentary_action(ref.action_id))
    companion_update_obs_detail_contrast(ref, companion_obs_keep_content_bright(snapshot, ref.action_id));
  companion_render_obs_mute(ref, snapshot);
}

inline void companion_refresh_cards_if_requested() {
  const bool full_refresh = companion_runtime_registry().consume_refresh_request();
  const bool focus_refresh = companion_runtime_registry().consume_focus_refresh_request();
  if (!full_refresh && !focus_refresh) return;
  auto &refs = companion_card_refs();
  // Unbound cards keep following the primary computer, matching their commands;
  // global surfaces still read the active computer.
  const auto snapshot = companion_runtime_for("").snapshot();
  if (!full_refresh) {
    companion_refresh_card_focus(snapshot);
    return;
  }
  CompanionSnapshotCache cache;
  // Keep the command and its label in sync before lower-priority card work.
  for (auto &ref : refs) {
    if (ref.action_id != "obs.take" || !ref.button || !lv_obj_is_valid(ref.button)) continue;
    const auto &state = cache.get(ref.computer_id, snapshot);
    companion_set_rendered_obs_action(ref, state);
    companion_refresh_action_card(ref, snapshot, cache);
  }
  for (auto it = refs.begin(); it != refs.end();) {
    if (!it->button || !lv_obj_is_valid(it->button)) {
      it = refs.erase(it);
      continue;
    }
    if (it->action_id == "obs.take") {
      ++it;
      continue;
    }
    if (!it->metric_key.empty()) {
      const auto &state = cache.get(it->computer_id, snapshot);
      float value = NAN;
      const bool available = companion_metric_value(state, it->metric_key, value);
      if (it->value_label) {
        char buffer[32];
        if (!available) snprintf(buffer, sizeof(buffer), "--");
        else if (it->precision == 2) snprintf(buffer, sizeof(buffer), "%.2f", value);
        else if (it->precision == 1) snprintf(buffer, sizeof(buffer), "%.1f", value);
        else snprintf(buffer, sizeof(buffer), "%.0f", value);
        std::string label = it->metric_key.rfind("stat.ip_address", 0) == 0
          ? companion_network_address(state, it->metric_key) : buffer;
        if (available && !it->unit_label) {
          label += (it->metric_unit == "%" ? "" : " ") + it->metric_unit;
          const char *suffix = it->metric_description ? companion_metric_suffix_key(it->metric_key) : "";
          if (*suffix) label += " " + std::string(espdesktop_i18n_key(suffix));
        }
        if (normalize_display_text(label) != lv_label_get_text(it->value_label))
          lv_label_set_display_text(it->value_label, label.c_str());
      }
      if (it->unit_label) {
        const std::string unit = available ? it->metric_unit : "";
        if (unit != lv_label_get_text(it->unit_label))
          lv_label_set_display_text(it->unit_label, unit.c_str());
      }
      // Match the unavailable state used by other cards when their backing
      // connection is offline. A missing optional metric (for example,
      // battery on a desktop Mac) remains enabled while Companion is online.
      const bool disabled = companion_metric_card_should_disable(state.connected, it->preserve_navigation);
      if (lv_obj_has_state(it->button, LV_STATE_DISABLED) != disabled)
        set_card_disabled_state(it->button, disabled);
      ++it;
      continue;
    }
    if (companion_obs_tokenized_card(it->action_id))
      companion_set_rendered_obs_action(*it, cache.get(it->computer_id, snapshot));
    companion_refresh_action_card(*it, snapshot, cache);
    ++it;
  }
  for (const auto &ref : companion_view_registry().mutes)
    companion_apply_mute_state(ref, cache.get(ref.computer_id, snapshot));
  auto &sliders = companion_slider_refs();
  for (auto it = sliders.begin(); it != sliders.end();) {
    if (!it->slider || !lv_obj_is_valid(it->slider)) {
      it = sliders.erase(it);
      continue;
    }
    companion_render_slider(*it, cache.get(it->computer_id, snapshot));
    ++it;
  }
}
#else
inline void companion_track_card(void *, const std::string &, const std::string & = "",
                                 void * = nullptr, bool = false, bool = true, const std::string & = "",
                                 void * = nullptr, const char * = nullptr, const char * = nullptr,
                                 const std::string & = {}) {}
inline void companion_track_metric_card(void *, void *, void *, const std::string &,
                                        const std::string &, int, bool = false, bool = true,
                                        const std::string & = {}) {}
inline void companion_setup_obs_detail(void *, const void *, void * = nullptr) {}
inline void companion_setup_mic_mute_detail(void *, const void *) {}
inline void companion_apply_card_focus(void *, const std::string &, const std::string & = "", bool = true) {}
inline bool companion_forget_mute(void *) { return false; }
inline void companion_track_mute(void *, const std::string &, void * = nullptr,
                                 const char * = nullptr, const char * = nullptr, void * = nullptr,
                                 const std::string & = {}) {}
inline void companion_track_slider(void *, const std::string &, void *, bool,
                                   const char *, const char *, void * = nullptr,
                                   const std::string & = {}, const std::string & = {}) {}
inline void companion_refresh_cards_if_requested() {}
inline void companion_paint_mute_preview(const std::string &, int, const std::string & = {}) {}
inline void companion_require_card_focus(void *, const std::string &) {}
#endif

inline bool companion_toggle_mute(const std::string &control_id,
                                  const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  int value = 0;
  if (!companion_mute_control_valid(control_id) || !runtime.connected() ||
      !runtime.value(control_id, value) || !runtime.value_sender) return false;
  const int next = runtime.displayed_mute_value(control_id, value) > 0 ? 0 : 100;
  const auto request = "mute-" + std::to_string(companion_next_request_number());
  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  if (!runtime.value_sender(control_id, next, request)) return false;
  runtime.preview_mute(control_id, next, request);
  companion_paint_mute_preview(control_id, next, computer_id);
  return true;
}

inline bool invoke_companion_action(const std::string &action_id,
                                    const std::string &request_id,
                                    const std::string &folder_open_behavior = "new_window",
                                    const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  if (companion_obs_status_card(action_id) ||
      !companion_action_available(runtime.snapshot(), action_id) || !runtime.action_sender)
    return false;
  if (companion_scoped_shortcut(action_id)) return false;
  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  return runtime.action_sender(action_id, request_id, folder_open_behavior, {});
}

// Firmware-owned action outside the user-facing catalogue. The Windows
// Companion validates the id and only ends a call when Teams is its mic source.
inline bool companion_end_active_call(const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  if (!runtime.connected() || !runtime.action_sender) return false;
  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  const auto request = "endcall-" + std::to_string(companion_next_request_number());
  return runtime.action_sender("teams.call.end", request, "new_window", {});
}

inline std::string companion_shortcut_preset_app(const std::string &preset) {
  const auto separator = preset.rfind(':');
  if (separator == std::string::npos) return {};
  const auto app = preset.substr(0, separator);
  return companion_shortcut_page_app(app) ? app : std::string{};
}

// Route even legacy single-stroke shortcuts through the Companion's
// app-scoped replay, which checks the frontmost process at delivery time.
inline std::string companion_app_scoped_shortcut(const std::string &action_id) {
  if (!companion_shortcut_action_valid(action_id)) return {};
  if (companion_scoped_shortcut(action_id)) return action_id;
  auto keys = action_id.substr(9);
  if (keys == "claude-escape") keys = "escape";
  if (keys == "escape-twice") keys = "escape~escape";
  auto scoped = "shortcut.scoped." + keys;
  return companion_shortcut_action_valid(scoped) ? scoped : std::string{};
}

inline bool companion_activate_then(const std::string &app, const std::string &request,
                                    uint32_t deadline, CompanionActionResultHandler success,
                                    const std::string &computer_id = "") {
  if (!companion_expect_action_result(request, std::move(success), deadline, computer_id))
    return false;
  if (invoke_companion_action(app, request, "new_window", computer_id)) return true;
  companion_cancel_action_result(request);
  return false;
}

// Catalogue templates can match multiple installed apps. Use the focused
// installation when possible, and only launch if there is a single match.
inline std::string companion_shortcut_launch_target(const std::string &app,
                                                    const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return {};
  const auto mac = found->snapshot();
  if (companion_action_available(mac, app)) return app;
  const bool premiere = app == "com.adobe.PremierePro";
  if (!premiere && app != "com.apple.Safari.WebApp") return {};

  std::string match;
  bool ambiguous = false;
  for (const auto &action : mac.actions) {
    const bool matches = premiere ? companion_shortcut_catalog::is_versioned_premiere_pro(action.id)
                                  : companion_shortcut_catalog::is_safari_web_app(action.id);
    if (!matches) continue;
    if (companion_action_focused(mac, action.id)) return action.id;
    ambiguous |= !match.empty() && match != action.id;
    match = action.id;
  }
  return ambiguous ? std::string{} : match;
}

inline bool invoke_companion_action_for_app(const std::string &action_id,
                                            const std::string &request_id,
                                            const std::string &subpage_application,
                                            const std::string &folder_open_behavior,
                                            const std::string &preset,
                                            uint32_t now,
                                            const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  auto app = companion_shortcut_preset_app(preset);
  if (app.empty() && companion_shortcut_action_valid(action_id)) app = subpage_application;
  if (app.empty())
    return invoke_companion_action(action_id, request_id, folder_open_behavior, computer_id);

  const auto shortcut = companion_app_scoped_shortcut(action_id);
  if (shortcut.empty() || !companion_action_available(runtime.snapshot(), shortcut) ||
      !runtime.action_sender) return false;
  const auto target = companion_shortcut_launch_target(app, computer_id);
  if (target.empty()) return false;

  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  // Use confirmed focus for subpage shortcuts. The computer also checks that
  // the approved target is still frontmost before replay.
  if (target == subpage_application &&
      companion_action_focused(runtime.snapshot(), target))
    return runtime.action_sender(shortcut, request_id, "new_window", target);

  return companion_activate_then(target, request_id, now + 10000,
    [shortcut, request_id, target, computer_id] {
      auto *found = companion_runtime_for_command(computer_id);
      if (!found) return;
      auto &runtime = *found;
      if (companion_action_available(runtime.snapshot(), shortcut) && runtime.action_sender)
        runtime.action_sender(shortcut, request_id + "-keys", "new_window", target);
    }, computer_id);
}

inline bool invoke_companion_url(const std::string &url_config,
                                 const std::string &request_id,
                                 bool new_window = false,
                                 const std::string &computer_id = "") {
  const std::string encoded_url = companion_encoded_url(url_config);
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  if (encoded_url.empty() || !runtime.connected() || !runtime.url_sender) return false;
  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  return runtime.url_sender(encoded_url, request_id, new_window);
}

inline bool invoke_companion_value(const std::string &control_id, int value,
                                   const std::string &request_id,
                                   const std::string &computer_id = "") {
  auto *found = companion_runtime_for_command(computer_id);
  if (!found) return false;
  auto &runtime = *found;
  if (!runtime.connected() || !companion_writable_value_control_valid(control_id) ||
      value < 0 || value > 100 || !runtime.value_sender ||
      (companion_mute_control_valid(control_id) && value != 0 && value != 100)) return false;
  if (!computer_id.empty()) companion_set_active_computer(computer_id);
  return runtime.value_sender(control_id, value, request_id);
}

#ifdef USE_WEBSERVER
inline bool companion_authorize_web_request(
    esphome::web_server_idf::AsyncWebServerRequest *request) {
#ifdef USE_WEBSERVER_AUTH
  auto &context = espdesktop::configuration::panel_config_http_context();
  if (!espdesktop::configuration::panel_config_http_context_ready()) {
    httpd_req_t *raw_request = *request;
    httpd_resp_set_status(raw_request, "503 Service Unavailable");
    httpd_resp_set_type(raw_request, "text/plain");
    httpd_resp_send(raw_request, "Web authentication is starting",
                    HTTPD_RESP_USE_STRLEN);
    return false;
  }
  if (!request->authenticate(context.username, context.password)) {
    request->requestAuthentication();
    return false;
  }
#endif
  return true;
}

inline std::string companion_json_escape(const std::string &value) {
  std::string result;
  result.reserve(value.size() + 8);
  for (char ch : value) {
    switch (ch) {
      case '\\': result += "\\\\"; break;
      case '\"': result += "\\\""; break;
      case '\n': result += "\\n"; break;
      case '\r': result += "\\r"; break;
      case '\t': result += "\\t"; break;
      default:
        if (static_cast<unsigned char>(ch) >= 0x20) result.push_back(ch);
    }
  }
  return result;
}

inline void companion_send_shortcut_catalogue_page(httpd_req_t *req) {
  char query[128] = {};
  char app_id[97] = {};
  char page_text[3] = {};
  if (httpd_req_get_url_query_str(req, query, sizeof(query)) != ESP_OK ||
      httpd_query_key_value(query, "appId", app_id, sizeof(app_id)) != ESP_OK ||
      (std::strcmp(app_id, "index") != 0 && !companion_shortcut_app_id_valid(app_id)) ||
      httpd_query_key_value(query, "page", page_text, sizeof(page_text)) != ESP_OK ||
      !page_text[0] || !std::all_of(page_text, page_text + std::strlen(page_text),
                                  [](char digit) { return digit >= '0' && digit <= '9'; })) {
    httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid shortcut catalogue page");
    return;
  }
  const uint32_t page = static_cast<uint32_t>(std::atoi(page_text));
  if (page > 31) {
    httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid shortcut catalogue page");
    return;
  }
  char computer_text[17] = {};
  if (httpd_query_key_value(query, "computer", computer_text, sizeof(computer_text)) != ESP_OK)
    computer_text[0] = '\0';
  const std::string requested_computer = computer_text;
  const bool valid_computer = requested_computer.size() != 16 ||
      std::all_of(requested_computer.begin(), requested_computer.end(),
                  [](char ch) { return std::isxdigit(static_cast<unsigned char>(ch)); });
  auto &runtime = companion_runtime_for(valid_computer ? requested_computer : std::string{});
  auto result = runtime.shortcut_catalogue.read(app_id, page, esphome::millis());
  using Status = CompanionShortcutCatalogue::Status;
  httpd_resp_set_hdr(req, "Cache-Control", "no-store");
  switch (result.status) {
    case Status::unavailable:
      httpd_resp_set_status(req, "404 Not Found");
      break;
    case Status::request:
      if (!runtime.shortcut_catalogue_sender ||
          !runtime.shortcut_catalogue_sender(result.request_id, app_id, page)) {
        runtime.shortcut_catalogue.cancel(result.request_id);
        httpd_resp_set_status(req, "503 Service Unavailable");
        break;
      }
      [[fallthrough]];
    case Status::pending:
      httpd_resp_set_status(req, "202 Accepted");
      break;
    case Status::ready: {
      if (result.page.json.empty()) {
        httpd_resp_set_status(req, "204 No Content");
        break;
      }
      const std::string json = "{\"catalogueVersion\":" + std::to_string(result.page.version) +
          ",\"page\":" + std::to_string(page) + ",\"complete\":" +
          (result.page.complete ? "true" : "false") + ",\"application\":" + result.page.json + "}";
      httpd_resp_set_type(req, "application/json");
      httpd_resp_send(req, json.c_str(), json.size());
      return;
    }
  }
  httpd_resp_send(req, "", 0);
}

class CompanionActionsHandler : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_GET) return false;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    const auto url = request->url_to(url_buf);
    return url == "/companion/actions" || url == "/companion/networks" ||
           url == "/companion/definitions" || url == "/companion/shortcut-page";
  }

  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    if (!companion_authorize_web_request(request)) return;
    // A large application list can produce a sizeable response alongside TLS buffers.
    std::basic_string<char, std::char_traits<char>, EspDesktopExternalAllocator<char>> json = "[";
    bool first = true;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    const std::string requested_url = request->url_to(url_buf);
    if (requested_url == "/companion/shortcut-page") {
      companion_send_shortcut_catalogue_page(*request);
      return;
    }
    const bool networks = requested_url == "/companion/networks";
    const bool definitions = requested_url == "/companion/definitions";
    // Catalogue pages can be requested for a specific paired computer. An
    // omitted ID keeps the primary computer's behaviour.
    char query_text[96] = {};
    char computer_text[17] = {};
    httpd_req_t *query_req = *request;
    if (httpd_req_get_url_query_str(query_req, query_text, sizeof(query_text)) == ESP_OK)
      httpd_query_key_value(query_text, "computer", computer_text, sizeof(computer_text));
    std::string requested_computer = computer_text;
    if (!requested_computer.empty() &&
        (requested_computer.size() != 16 ||
         !std::all_of(requested_computer.begin(), requested_computer.end(),
                      [](char ch) { return std::isxdigit(static_cast<unsigned char>(ch)); })))
      requested_computer.clear();
    auto &runtime = companion_runtime_for(requested_computer);
    const bool connected = runtime.connected();
    if (definitions) {
      constexpr size_t page_size = 4;
      constexpr size_t maximum_pages = 64;
      size_t page = 0;
      httpd_req_t *req = *request;
      char query[64] = {};
      char page_text[16] = {};
      if (httpd_req_get_url_query_str(req, query, sizeof(query)) == ESP_OK &&
          httpd_query_key_value(query, "page", page_text, sizeof(page_text)) == ESP_OK) {
        if (page_text[0] == '\0') {
          httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid catalogue page");
          return;
        }
        for (const char *digit = page_text; *digit; ++digit) {
          if (*digit < '0' || *digit > '9' || page >= maximum_pages) {
            httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid catalogue page");
            return;
          }
          page = page * 10 + static_cast<size_t>(*digit - '0');
        }
      }
      if (page >= maximum_pages) {
        httpd_resp_send_err(req, HTTPD_400_BAD_REQUEST, "Invalid catalogue page");
        return;
      }
      bool definitions_connected = false;
      bool has_more = false;
      const auto entries = runtime.remote_definitions_page(page * page_size, page_size,
                                                           definitions_connected, has_more);
      json = "{\"page\":" + std::to_string(page) + ",\"hasMore\":" +
        (has_more ? "true" : "false");
      if (runtime.windows_shortcuts()) json += ",\"shortcutPlatform\":\"windows\"";
      json += ",\"definitions\":[";
      if (definitions_connected) {
        for (const auto &definition : entries) {
          if (!first) json += ",";
          first = false;
          json += "{\"kind\":\"" + companion_json_escape(definition.kind) +
            "\",\"definition\":" + definition.json + "}";
        }
      }
      json += "]}";
    } else if (connected && networks) {
      const auto metrics = runtime.system_metrics();
      for (const auto &network : metrics.network_interfaces) {
        if (!first) json += ",";
        first = false;
        json += "{\"id\":\"" + companion_json_escape(network.id) +
          "\",\"label\":\"" + companion_json_escape(network.label) + "\"}";
      }
    }
    if (!networks && !definitions) {
      const CompanionPairingSnapshot pairing = companion_pairing_provider()
          ? companion_pairing_provider()() : CompanionPairingSnapshot{};
      std::vector<CompanionPairedComputer> computers = pairing.computers;
      if (computers.empty() && runtime.connected())
        computers.push_back({"", "", true});
      for (const auto &computer : computers) {
        auto &computer_runtime = computer.id.empty() ? runtime : companion_runtime_for(computer.id);
        if (!computer_runtime.connected()) continue;
        const std::string computer_id = computer.id;
        for (const auto &action : computer_runtime.actions()) {
          if (!first) json += ",";
          first = false;
          json += "{\"id\":\"" + companion_json_escape(action.id) +
            "\",\"label\":\"" + companion_json_escape(action.label) + "\"" +
            ",\"computer\":\"" + companion_json_escape(computer_id) +
            "\",\"computerName\":\"" + companion_json_escape(computer.name) +
            "\",\"primary\":" +
            (computer_id == companion_primary_computer() ? "true" : "false");
        if (action.obs_state != OBSCardState::unknown)
          json += std::string(",\"obsState\":\"") + obs_card_presentation(action.obs_state).id + "\"";
        if (!action.obs_detail.empty()) json += ",\"obsDetail\":\"" + companion_json_escape(action.obs_detail) + "\"";
        if (action.obs_available) json += *action.obs_available ? ",\"obsAvailable\":true" : ",\"obsAvailable\":false";
        if (action.shortcut_color) json += ",\"shortcutColor\":" + std::to_string(*action.shortcut_color);
#ifdef USE_COMPANION
        // The browser already polls this catalogue. Include cache freshness so
        // updated icons refresh open previews without downloading unchanged pixels.
        std::array<uint8_t, 32> icon_hash{};
        if (esphome::companion::app_icon_store().hash_for(action.id, &icon_hash)) {
          static constexpr char digits[] = "0123456789abcdef";
          std::string encoded_hash;
          encoded_hash.reserve(icon_hash.size() * 2);
          for (const uint8_t byte : icon_hash) {
            encoded_hash += digits[byte >> 4];
            encoded_hash += digits[byte & 0x0F];
          }
          json += ",\"iconHash\":\"" + encoded_hash + "\"";
        }
#endif
          json += "}";
        }
      }
    }
    if (!definitions) json += "]";
    httpd_req_t *req = *request;
    httpd_resp_set_status(req, "200 OK");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    httpd_resp_send(req, json.c_str(), HTTPD_RESP_USE_STRLEN);
  }
};

class CompanionFocusTargetsHandler final : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_POST) return false;
    char path[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->url_to(path) == "/companion/focus-targets";
  }
  size_t maximumBodySize() const override { return body_.size(); }
  bool canReceiveBody(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    received_ = expected_ = 0;
    valid_ = companion_authorize_web_request(request);
    return valid_;
  }
  void handleBody(esphome::web_server_idf::AsyncWebServerRequest *, uint8_t *data,
                  size_t len, size_t index, size_t total) override {
    if (index == 0) { received_ = 0; expected_ = total; valid_ = total > 0 && total <= body_.size(); }
    if (!valid_ || data == nullptr || index != received_ || len > body_.size() - received_) { valid_ = false; return; }
    std::memcpy(body_.data() + received_, data, len);
    received_ += len;
  }
  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    if (!companion_authorize_web_request(request)) return;
    const auto content_type = request->get_header("Content-Type");
    std::vector<CompanionURLFocusTarget> targets;
    const bool parsed = content_type.has_value() && *content_type == "application/json" &&
      valid_ && received_ == expected_ && esphome::json::parse_json(body_.data(), received_, [&](JsonObject root) {
        if (!root["targets"].is<JsonArrayConst>()) return false;
        const JsonArrayConst items = root["targets"].as<JsonArrayConst>();
        if (items.size() > 64) return false;
        for (JsonVariantConst value : items) {
          if (!value.is<JsonObjectConst>()) return false;
          const JsonObjectConst item = value.as<JsonObjectConst>();
          if (!item["id"].is<const char *>() || !item["url"].is<const char *>()) return false;
          const std::string id = item["id"].as<const char *>();
          const std::string url = item["url"].as<const char *>();
          if (!companion_url_focus_target_valid(id, url)) return false;
          targets.push_back({id, url});
        }
        return true;
      });
    valid_ = false;
    httpd_req_t *raw = *request;
    if (!parsed) { httpd_resp_send_err(raw, HTTPD_400_BAD_REQUEST, "Invalid Companion focus targets"); return; }
    companion_set_focus_registrations(std::move(targets));
    httpd_resp_set_type(raw, "application/json");
    httpd_resp_set_hdr(raw, "Cache-Control", "no-store");
    httpd_resp_send(raw, "{\"saved\":true}", HTTPD_RESP_USE_STRLEN);
  }
 private:
  std::array<uint8_t, 16384> body_{};
  size_t received_{0}, expected_{0};
  bool valid_{false};
};

inline std::string companion_pairing_json(const CompanionPairingSnapshot &snapshot) {
  const std::string pairing_code = snapshot.active ? snapshot.pairing_code : "";
  std::string computers = "[";
  bool first = true;
  for (const auto &computer : snapshot.computers) {
    if (!first) computers += ",";
    first = false;
    computers += "{\"id\":\"" + companion_json_escape(computer.id) + "\",\"name\":\"" +
        companion_json_escape(computer.name) + "\",\"connected\":" +
        (computer.connected ? "true" : "false") + ",\"primary\":" +
        (computer.id == companion_primary_computer() ? "true" : "false") + "}";
  }
  computers += "]";
  return std::string("{\"available\":") + (snapshot.available ? "true" : "false") +
    ",\"active\":" + (snapshot.active ? "true" : "false") +
    ",\"paired\":" + (snapshot.paired ? "true" : "false") +
    ",\"connected\":" + (snapshot.connected ? "true" : "false") +
    ",\"port\":" + std::to_string(snapshot.port) +
    ",\"system_metrics_generation\":" + std::to_string(snapshot.system_metrics_generation) +
    ",\"code_length\":" + std::to_string(COMPANION_PAIRING_CODE_LENGTH) +
    ",\"pairing_code\":\"" + companion_json_escape(pairing_code) + "\",\"mdns_name\":\"" +
    companion_json_escape(snapshot.mdns_name) + "\",\"can_add\":" +
    (snapshot.can_add_computer ? "true" : "false") + ",\"computers\":" + computers + "}";
}

class CompanionPairingHandler : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_GET) return false;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->url_to(url_buf) == "/companion/pairing";
  }

  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    const auto result = companion_pairing_status(
      companion_authorize_web_request(request),
      [] { return companion_pairing_provider() ? companion_pairing_provider()() : CompanionPairingSnapshot{}; },
      [] {
        auto &begin = companion_begin_pairing_handler();
        if (begin) begin();
      },
      request->arg("add") == "1");
    if (!result) return;
    const auto &snapshot = *result;
    if (companion_pairing_can_show_on_page_load(snapshot) &&
        request->arg("show_on_display") == "1") {
      const auto &show = companion_request_pairing_display_handler();
      if (show) show();
    }
    const std::string json = companion_pairing_json(snapshot);
    httpd_req_t *req = *request;
    httpd_resp_set_status(req, snapshot.available ? "200 OK" : "404 Not Found");
    httpd_resp_set_type(req, "application/json");
    httpd_resp_set_hdr(req, "Cache-Control", "no-store");
    httpd_resp_send(req, json.c_str(), HTTPD_RESP_USE_STRLEN);
  }
};

class CompanionPairingResetHandler : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_POST) return false;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->url_to(url_buf) == "/companion/pairing/reset";
  }

  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    if (!companion_authorize_web_request(request)) return;
    const auto &reset_pairing = companion_reset_pairing_handler();
    if (!reset_pairing || !companion_pairing_provider() || !companion_pairing_provider()().available) {
      httpd_req_t *raw_request = *request;
      httpd_resp_set_status(raw_request, "404 Not Found");
      httpd_resp_set_type(raw_request, "text/plain");
      httpd_resp_send(raw_request, "Companion pairing is unavailable", HTTPD_RESP_USE_STRLEN);
      return;
    }
    httpd_req_t *raw_request = *request;
    if (!reset_pairing()) {
      httpd_resp_send_err(raw_request, HTTPD_500_INTERNAL_SERVER_ERROR, "Could not reset Companion pairing");
      return;
    }
    if (auto display = companion_request_pairing_display_handler()) display();
    httpd_resp_set_status(raw_request, "200 OK");
    httpd_resp_set_type(raw_request, "application/json");
    httpd_resp_set_hdr(raw_request, "Cache-Control", "no-store");
    httpd_resp_send(raw_request, "{\"reset\":true}", HTTPD_RESP_USE_STRLEN);
  }
};

class CompanionPairingForgetHandler : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_POST) return false;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->url_to(url_buf) == "/companion/pairing/forget";
  }

  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    if (!companion_authorize_web_request(request)) return;
    const std::string computer = request->arg("computer");
    const bool valid = computer.size() == 16 &&
        std::all_of(computer.begin(), computer.end(),
                    [](char ch) { return std::isxdigit(static_cast<unsigned char>(ch)); });
    httpd_req_t *raw_request = *request;
    const auto &revoke = companion_revoke_computer_handler();
    const bool removed = valid && revoke && revoke(computer);
    httpd_resp_set_status(raw_request, removed ? "200 OK" : "404 Not Found");
    httpd_resp_set_type(raw_request, "application/json");
    httpd_resp_set_hdr(raw_request, "Cache-Control", "no-store");
    const char *body = removed ? "{\"forgot\":true}" : "{\"forgot\":false}";
    httpd_resp_send(raw_request, body, HTTPD_RESP_USE_STRLEN);
  }
};

class CompanionAppIconCacheClearHandler : public esphome::web_server_idf::AsyncWebHandler {
 public:
  bool canHandle(esphome::web_server_idf::AsyncWebServerRequest *request) const override {
    if (request->method() != HTTP_POST) return false;
    char url_buf[esphome::web_server_idf::AsyncWebServerRequest::URL_BUF_SIZE];
    return request->url_to(url_buf) == "/companion/app-icons/clear";
  }

  void handleRequest(esphome::web_server_idf::AsyncWebServerRequest *request) override {
    if (!companion_authorize_web_request(request)) return;
    auto &clear_cache = companion_clear_app_icon_cache_handler();
    const bool cleared = clear_cache && clear_cache();
    httpd_req_t *raw_request = *request;
    httpd_resp_set_status(raw_request, cleared ? "200 OK" : "503 Service Unavailable");
    httpd_resp_set_type(raw_request, "application/json");
    httpd_resp_set_hdr(raw_request, "Cache-Control", "no-store");
    const char *body = cleared ? "{\"cleared\":true}" : "{\"cleared\":false}";
    httpd_resp_send(raw_request, body, HTTPD_RESP_USE_STRLEN);
  }
};

inline void register_companion_actions_endpoint(
    esphome::web_server_idf::AsyncWebServer &server) {
  static bool registered = false;
  if (registered) return;
  server.addHandler(new CompanionActionsHandler());
  server.addHandler(new CompanionFocusTargetsHandler());
  server.addHandler(new CompanionPairingHandler());
  server.addHandler(new CompanionPairingResetHandler());
  server.addHandler(new CompanionPairingForgetHandler());
  server.addHandler(new CompanionAppIconCacheClearHandler());
  registered = true;
}

inline void register_companion_actions_endpoint() {
  auto *server = esphome::web_server_idf::global_async_web_server();
  if (server) register_companion_actions_endpoint(*server);
}
#else
inline void register_companion_actions_endpoint() {}
#endif

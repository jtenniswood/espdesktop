#pragma once

#include "button_grid_cough.h"

#ifdef USE_LVGL
// Keep push-to-talk responsive on displays with a multi-second LVGL long press.
constexpr uint32_t DICTATION_START_DELAY_MS = 150;

struct DictationTouch {
  lv_obj_t *button = nullptr;
  uint32_t sequence = 0;
  uint32_t pressed_at = 0;
  uint32_t last_renewal = 0;
};

inline DictationTouch &dictation_touch() {
  static DictationTouch touch;
  return touch;
}

inline CompanionCardRef *dictation_card_ref(lv_obj_t *button) {
  for (auto &ref : companion_card_refs())
    if (ref.button == button && ref.dictation) return &ref;
  return nullptr;
}

inline std::string dictation_request(uint32_t sequence) {
  return "dictation-" + std::to_string(sequence);
}

inline bool send_dictation_command(const std::string &action, const std::string &request) {
  return companion_connected() && companion_action_sender() &&
      companion_action_sender()(action, request, "new_window", {});
}

inline bool invoke_dictation_toggle(const std::string &action_id, const std::string &request) {
  if (companion_dictation_bit(action_id) == 2) {
    const auto keys = companion_yogurt_shortcut_keys(action_id);
    return send_dictation_command(keys.empty() ? "dictation.yogurt.toggle"
                                              : "dictation.yogurt.toggle." + std::string(keys), request);
  }
  return invoke_companion_action(action_id, request);
}

inline void release_dictation_button(lv_obj_t *button) {
  auto &touch = dictation_touch();
  if (!touch.button || touch.button != button) return;
  const auto sequence = touch.sequence;
  touch = {};
  if (!sequence) return;
  const auto request = dictation_request(sequence);
  if (auto *ref = dictation_card_ref(button)) ref->dictation_touch = 0;
  companion_cancel_action_result(request);
  send_dictation_command("dictation.hold.stop", request);
  companion_request_card_refresh();
}

inline void dictation_button_event(lv_event_t *event) {
  auto *button = static_cast<lv_obj_t *>(lv_event_get_target(event));
  const auto code = lv_event_get_code(event);
  if (code == LV_EVENT_RELEASED || code == LV_EVENT_PRESS_LOST || code == LV_EVENT_DELETE) {
    release_dictation_button(button);
    return;
  }
  if (code != LV_EVENT_PRESSED && code != LV_EVENT_PRESSING && code != LV_EVENT_SHORT_CLICKED) return;
  auto *ref = dictation_card_ref(button);
  if (!ref) return;
  auto &touch = dictation_touch();
  const auto now = esphome::millis();
  const bool usable = !screen_lock_enabled() && lv_obj_get_screen(button) == lv_scr_act() &&
      !lv_obj_has_flag(button, LV_OBJ_FLAG_HIDDEN) &&
      !lv_obj_has_state(button, LV_STATE_DISABLED) && cough_pointer_within(button);
  if (!usable) {
    release_dictation_button(button);
    return;
  }
  if (ref->dictation_hold && code == LV_EVENT_PRESSED && !touch.button) {
    touch.button = button;
    touch.pressed_at = now;
  } else if (ref->dictation_hold && code == LV_EVENT_PRESSING && touch.button == button &&
             !touch.sequence && now - touch.pressed_at >= DICTATION_START_DELAY_MS) {
    auto sequence = companion_next_request_number();
    if (!sequence) sequence = companion_next_request_number();
    const auto request = dictation_request(sequence);
    const auto keys = companion_yogurt_shortcut_keys(ref->action_id);
    const std::string action = companion_dictation_bit(ref->action_id) == 1 ? "dictation.hold.superwhisper.start"
        : keys.empty() ? "dictation.hold.yogurt.start" : "dictation.hold.yogurt." + std::string(keys) + ".start";
    if (!companion_expect_action_result(request, [sequence] {
          companion_dictation_confirmed_hold().store(sequence);
          companion_request_card_refresh();
        }, now + 2000, CompanionActionSuccess::PERFORMED)) {
      touch = {};
      return;
    }
    if (send_dictation_command(action, request)) {
      touch.sequence = sequence;
      touch.last_renewal = now;
      ref->dictation_touch = sequence;
    } else {
      companion_cancel_action_result(request);
      touch = {};
    }
  } else if (ref->dictation_hold && code == LV_EVENT_PRESSING && touch.button == button &&
             touch.sequence && now - touch.last_renewal >= 200) {
    touch.last_renewal = now;
    if (!send_dictation_command("dictation.hold.renew", dictation_request(touch.sequence)))
      release_dictation_button(button);
  } else if (!ref->dictation_hold && code == LV_EVENT_SHORT_CLICKED) {
    const auto request = dictation_request(companion_next_request_number());
    const auto bit = companion_dictation_bit(ref->action_id);
    if (!companion_expect_action_result(request, [bit] {
          companion_dictation_toggles().fetch_xor(bit);
          companion_request_card_refresh();
        }, now + 2000, CompanionActionSuccess::PERFORMED)) return;
    if (!invoke_dictation_toggle(ref->action_id, request)) companion_cancel_action_result(request);
  }
}

inline void unbind_dictation_button(lv_obj_t *button) {
  if (!button) return;
  release_dictation_button(button);
  lv_obj_remove_event_cb(button, dictation_button_event);
  if (auto *ref = dictation_card_ref(button)) ref->dictation = false;
}

inline void bind_dictation_button(lv_obj_t *button) {
  if (button) lv_obj_add_event_cb(button, dictation_button_event, LV_EVENT_ALL, nullptr);
}
#else
inline void unbind_dictation_button(void *) {}
inline void bind_dictation_button(void *) {}
#endif

"""Exercise the Dictation card with a display that has a three-second long press."""
from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[2]
header = (root / "components/espdesktop/button_grid_dictation.h").read_text()
shortcut_header = (root / "components/espdesktop/companion_shortcut_page.h").as_posix()
source = r'''
#include <atomic>
#include <cassert>
#include <cstdint>
#include <string>
#include <utility>
#include <vector>

#include "''' + shortcut_header + r'''"

#define USE_LVGL
enum { LV_EVENT_PRESSED, LV_EVENT_PRESSING, LV_EVENT_SHORT_CLICKED, LV_EVENT_LONG_PRESSED,
       LV_EVENT_RELEASED, LV_EVENT_PRESS_LOST, LV_EVENT_DELETE, LV_EVENT_ALL };
enum { LV_OBJ_FLAG_HIDDEN, LV_STATE_DISABLED };
struct lv_obj_t {} button, screen;
struct lv_event_t { lv_obj_t *target; int code; };
lv_obj_t *lv_event_get_target(lv_event_t *event) { return event->target; }
int lv_event_get_code(lv_event_t *event) { return event->code; }
lv_obj_t *lv_obj_get_screen(lv_obj_t *) { return &screen; }
lv_obj_t *lv_scr_act() { return &screen; }
bool lv_obj_has_flag(lv_obj_t *, int) { return false; }
bool lv_obj_has_state(lv_obj_t *, int) { return false; }
void lv_obj_remove_event_cb(lv_obj_t *, void (*)(lv_event_t *)) {}
void lv_obj_add_event_cb(lv_obj_t *, void (*)(lv_event_t *), int, void *) {}
bool screen_lock_enabled() { return false; }
bool pointer_inside = true;
bool cough_pointer_within(lv_obj_t *) { return pointer_inside; }

namespace esphome {
uint32_t now;
uint32_t millis() { return now; }
}

struct CompanionCardRef {
  lv_obj_t *button;
  bool dictation, dictation_hold;
  uint32_t dictation_touch;
  std::string action_id;
};
std::vector<CompanionCardRef> cards{{&button, true, true, 0, "yogurt"}};
auto &companion_card_refs() { return cards; }
bool companion_connected() { return true; }
std::vector<std::pair<std::string, std::string>> commands;
bool send(const std::string &action, const std::string &request, const std::string &, const std::string &) {
  commands.emplace_back(action, request);
  return true;
}
auto companion_action_sender() { return &send; }
void companion_cancel_action_result(const std::string &) {}
void companion_request_card_refresh() {}
uint32_t companion_next_request_number() { static uint32_t next = 0; return ++next; }
unsigned companion_dictation_bit(const std::string &) { return 2; }
std::atomic<uint32_t> confirmed, toggles;
auto &companion_dictation_confirmed_hold() { return confirmed; }
auto &companion_dictation_toggles() { return toggles; }
enum class CompanionActionSuccess { PERFORMED };
template <typename Callback>
bool companion_expect_action_result(const std::string &, Callback, uint32_t, CompanionActionSuccess) {
  return true;
}
bool invoke_companion_action(const std::string &, const std::string &) { return false; }
''' + header[header.index("#ifdef USE_LVGL"):] + r'''

void dispatch(int code, uint32_t now) {
  esphome::now = now;
  lv_event_t event{&button, code};
  dictation_button_event(&event);
}

int main() {
  dispatch(LV_EVENT_PRESSED, 0);
  dispatch(LV_EVENT_PRESSING, 100);
  dispatch(LV_EVENT_RELEASED, 110);
  dispatch(LV_EVENT_SHORT_CLICKED, 110);
  assert(commands.empty());

  dispatch(LV_EVENT_PRESSED, 1000);
  dispatch(LV_EVENT_PRESSING, 1149);
  assert(commands.empty());
  dispatch(LV_EVENT_PRESSING, 1150);
  assert(commands.size() == 1 && commands[0].first == "dictation.hold.yogurt.start");
  assert(cards[0].dictation_touch != 0);
  dispatch(LV_EVENT_PRESSING, 1350);
  assert(commands.size() == 2 && commands[1].first == "dictation.hold.renew");
  dispatch(LV_EVENT_LONG_PRESSED, 4000);
  dispatch(LV_EVENT_RELEASED, 4200);
  assert(commands.size() == 3 && commands[2].first == "dictation.hold.stop");
  assert(commands[0].second == commands[1].second && commands[0].second == commands[2].second);
  assert(cards[0].dictation_touch == 0);

  dispatch(LV_EVENT_PRESSED, 5000);
  pointer_inside = false;
  dispatch(LV_EVENT_PRESSING, 5100);
  pointer_inside = true;
  dispatch(LV_EVENT_PRESSING, 5200);
  dispatch(LV_EVENT_RELEASED, 5250);
  assert(commands.size() == 3);

  cards[0].dictation_hold = false;
  dispatch(LV_EVENT_PRESSED, 6000);
  dispatch(LV_EVENT_PRESSING, 6100);
  dispatch(LV_EVENT_RELEASED, 6120);
  dispatch(LV_EVENT_SHORT_CLICKED, 6120);
  assert(commands.size() == 4 && commands[3].first == "dictation.yogurt.toggle");

  cards[0].action_id = "shortcut.global.yogurt.control+option+d";
  dispatch(LV_EVENT_SHORT_CLICKED, 1600);
  assert(commands.back().first == "dictation.yogurt.toggle.control+option+d");

  cards[0].action_id = "shortcut.global.yogurt.fn";
  cards[0].dictation_hold = true;
  dispatch(LV_EVENT_PRESSED, 2000);
  dispatch(LV_EVENT_PRESSING, 2150);
  assert(commands.back().first == "dictation.hold.yogurt.fn.start");
  const auto custom_request = commands.back().second;
  dispatch(LV_EVENT_RELEASED, 2200);
  assert(commands.back() == std::make_pair(std::string("dictation.hold.stop"), custom_request));
}
'''

with tempfile.TemporaryDirectory(prefix="espdesktop-dictation-") as temp:
    cpp, binary = Path(temp) / "test.cpp", Path(temp) / "test"
    cpp.write_text(source)
    subprocess.run([sys.argv[1], "-std=c++17", "-Wall", "-Wextra", "-Werror",
                    str(cpp), "-o", str(binary)], check=True)
    subprocess.run([str(binary)], check=True)

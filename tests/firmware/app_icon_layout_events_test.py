"""Run real app-icon event handlers against label and card size changes."""
from pathlib import Path
import subprocess
import sys
import tempfile

from production_source import definition

ROOT = Path(__file__).resolve().parents[2]
source = r'''
#include <algorithm>
#include <array>
#include <cassert>
#include <cstdint>
#include <vector>
#include <string>
#include "app_icon_resampler.h"
#include "app_icon_layout.h"
#define VERSION_CODE(a,b,c) ((a)*10000+(b)*100+(c))
#define ESPHOME_VERSION_CODE VERSION_CODE(2026,9,1)
constexpr int LV_PART_MAIN = 0, LV_OBJ_FLAG_HIDDEN = 1;
constexpr int LV_ALIGN_TOP_LEFT = 0, LV_IMAGE_ALIGN_CONTAIN = 0, LV_IMAGE_ALIGN_TOP_LEFT = 1;
constexpr int LV_EVENT_LAYOUT_CHANGED = 1, LV_EVENT_SIZE_CHANGED = 2;
namespace esphome::companion { constexpr int APP_ICON_SIDE = 8, APP_ICON_PIXEL_BYTES = 8 * 8 * 3; }
struct lv_font_t { int line_height = 40; };
struct lv_obj_t;
struct lv_event_t { void *data; };
using Callback = void (*)(lv_event_t *);
struct Event { int code; Callback callback; void *data; };
struct lv_obj_t {
  int width = 100, height = 100;
  int image_align = LV_IMAGE_ALIGN_CONTAIN, scale_x = 256, scale_y = 256;
  int top = 0;
  bool hidden = false;
  void *data = nullptr;
  lv_obj_t *parent = nullptr;
  lv_font_t font;
  std::vector<Event> events;
  std::vector<lv_obj_t *> children;
};
struct CompanionAppIconImageData {
  bool app_icon_mode = true, image_loaded = true, layout_updating = false;
  uint8_t *pixels = nullptr, *display_pixels = nullptr;
  int display_side = 0;
  size_t display_bytes = 0;
  espdesktop::app_icon::Insets artwork_insets{};
  bool artwork_insets_ready = false;
  bool compact_icon = false;
  bool rendered_centered = false;
  std::string application_id;
  struct {
    bool enabled = false;
    std::vector<uint8_t> storage;
    uint8_t *allocate(size_t bytes) {
      if (!enabled) return nullptr;
      storage.resize(bytes);
      return storage.data();
    }
  } pixel_allocator;
  struct { struct { int w = 0, h = 0, stride = 0; } header; size_t data_size = 0; uint8_t *data = nullptr; } descriptor;
  void release_display_pixels() { display_side = 0; }
  unsigned source_releases = 0;
  void release_source_pixels() { if (pixels) ++source_releases; pixels = nullptr; }

  lv_obj_t *fallback_icon = nullptr, *card_label = nullptr;
};
lv_obj_t *lv_obj_get_parent(lv_obj_t *o) { return o->parent; }
int lv_obj_get_content_width(lv_obj_t *o) { return o->width; }
int lv_obj_get_content_height(lv_obj_t *o) { return o->height; }
const lv_font_t *lv_obj_get_style_text_font(lv_obj_t *o, int) { return &o->font; }
bool lv_obj_has_flag(lv_obj_t *o, int) { return o->hidden; }
int lv_obj_get_height(lv_obj_t *o) { return o->height; }
void lv_obj_set_size(lv_obj_t *o, int w, int h) { o->width = w; o->height = h; }
void lv_obj_align(lv_obj_t *o, int, int, int y) { o->top = y; }
void lv_obj_move_foreground(lv_obj_t *o) {
  auto &children = o->parent->children;
  children.erase(std::remove(children.begin(), children.end(), o), children.end());
  children.push_back(o);
}
void lv_image_set_inner_align(lv_obj_t *o, int align) {
  o->image_align = align;
  if (align == LV_IMAGE_ALIGN_CONTAIN) o->scale_x = o->scale_y = 256;
}
void lv_image_set_pivot(lv_obj_t *, int, int) {}
void lv_image_set_scale_x(lv_obj_t *o, int scale) { o->scale_x = scale; }
void lv_image_set_scale_y(lv_obj_t *o, int scale) { o->scale_y = scale; }
void lv_image_set_src(lv_obj_t *, void *) {}
void lv_image_set_antialias(lv_obj_t *, bool) {}
void *lv_event_get_user_data(lv_event_t *e) { return e->data; }
void *lv_obj_get_user_data(lv_obj_t *o) { return o->data; }
void lv_obj_add_event_cb(lv_obj_t *o, Callback callback, int code, void *data) {
  o->events.push_back({code, callback, data});
}
void emit(lv_obj_t &o, int code) {
  for (const auto &event : o.events) if (event.code == code) {
    lv_event_t e{event.data}; event.callback(&e);
  }
}
'''
source += r'''
struct {
  bool windows = false;
  bool windows_shortcuts() const { return windows; }
} companion_runtime;
auto &companion_runtime_service() { return companion_runtime; }
unsigned reloads = 0;
bool companion_apply_cached_app_icon(CompanionAppIconImageData &, lv_obj_t *) { ++reloads; return true; }
'''
layout = (ROOT / 'components/espdesktop/button_grid_layout.h').read_text()
for name in ('normalize_width_compensation_percent', 'width_compensation_scale',
             'width_compensation_vertical_axis', 'icon_width_compensation_percent'):
    line, code = definition(layout, name)
    source += f'\n#line {line} "button_grid_layout.h"\n{code}\n'
header = (ROOT / 'components/espdesktop/button_grid_cards.h').read_text()
for name in ('companion_center_app_icon_vertically', 'companion_layout_card_app_icon', 'companion_app_icon_layout_changed',
             'companion_track_app_icon_layout'):
    line, code = definition(header, name)
    source += f'\n#line {line} "button_grid_cards.h"\n{code}\n'
source += r'''
int main() {
  std::array<uint8_t, 8 * 8 * 3> pixels;
  pixels.fill(255);
  lv_obj_t button, label, icon, fallback;
  icon.parent = label.parent = &button;
  button.children = {&label, &icon};
  label.height = 20;
  CompanionAppIconImageData data;
  data.pixels = pixels.data(); data.fallback_icon = &fallback; data.card_label = &label;
  icon.data = &data;
  companion_track_app_icon_layout(&button, &label, &icon);
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.height == 70);
  assert(data.pixels == pixels.data()); // Allocation fallback keeps the original.
  assert(button.children.back() == &label);
  // A catalogue refresh wraps the app name. Only the label emits an event.
  lv_obj_move_foreground(&icon); // Simulate artwork being raised after initial load.
  label.height = 40;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.height == 50);
  assert(button.children.back() == &label);
  label.height = 20;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.height == 70);
  label.hidden = true;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.height == 100);
  button.width = button.height = 140;
  emit(button, LV_EVENT_SIZE_CHANGED);
  assert(icon.height == 140);
  label.hidden = false; label.height = 40;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.height == 90);
  button.width = 80;
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.width == 80);
  data.compact_icon = true;
  emit(button, LV_EVENT_SIZE_CHANGED);
  assert(icon.width == 40 && icon.top == 0);
  data.application_id = "windows.test";
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.top == 25);
  label.hidden = true;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.top == 50);
  label.hidden = false;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.top == 25);
  data.application_id = "com.apple.finder";
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.top == 0 && !data.rendered_centered);
  companion_runtime.windows = true;
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.top == 25 && data.rendered_centered);
  companion_runtime.windows = false;
  icon_width_compensation_percent() = 95;
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  // If the resized allocation fails, compensate the original image's fit zoom.
  assert(icon.scale_x == 1215 && icon.scale_y == 1280);
  icon_width_compensation_percent() = 100;
  data.compact_icon = false;
  // A retained final image needs neither source pixels nor another scan.
  data.display_pixels = pixels.data(); data.display_side = 80; data.pixels = nullptr;
  emit(button, LV_EVENT_LAYOUT_CHANGED);
  assert(icon.width == 80 && reloads == 0 && !data.layout_updating);
  label.height = 90;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(reloads == 1 && !data.layout_updating); // Real size change reloads the original.
  data.app_icon_mode = false; label.height = 0;
  emit(label, LV_EVENT_SIZE_CHANGED);
  assert(icon.width == 80); // Reused non-app cards do not retain layout effects.
  assert(!data.layout_updating);
  // Visible pages must not retain nine full originals beside resized images.
  // Run the actual layout function with successful allocations, not just eviction.
  std::array<CompanionAppIconImageData, 9> visible;
  for (auto &entry : visible) {
    lv_obj_t card, caption, image, glyph;
    card.width = card.height = 100;
    caption.height = 20;
    image.parent = caption.parent = &card;
    card.children = {&caption, &image};
    entry.pixels = pixels.data();
    entry.pixel_allocator.enabled = true;
    entry.fallback_icon = &glyph;
    entry.card_label = &caption;
    companion_layout_card_app_icon(entry, &image);
    assert(entry.display_pixels && entry.descriptor.data == entry.display_pixels);
    assert(!entry.pixels && entry.source_releases == 1);
    assert(entry.image_loaded && entry.artwork_insets_ready);
    const auto *finished = entry.descriptor.data;
    assert(image.image_align == LV_IMAGE_ALIGN_CONTAIN);
    assert(image.scale_x == 256 && image.scale_y == 256);
    // Rotation moves the pixel-shape correction to the other axis without
    // reloading the original or resampling the retained icon.
    icon_width_compensation_percent() = 95;
    companion_layout_card_app_icon(entry, &image);
    assert(image.image_align == LV_IMAGE_ALIGN_TOP_LEFT);
    assert(image.scale_x == 243 && image.scale_y == 256);
    width_compensation_vertical_axis() = true;
    companion_layout_card_app_icon(entry, &image);
    assert(image.scale_x == 256 && image.scale_y == 243);
    assert(entry.descriptor.data == finished && entry.source_releases == 1);
    icon_width_compensation_percent() = 100;
    width_compensation_vertical_axis() = false;
    entry.fallback_icon = entry.card_label = nullptr;
  }
}
'''
with tempfile.TemporaryDirectory(prefix='app-icon-events-') as directory:
    cpp = Path(directory) / 'test.cpp'
    binary = Path(directory) / 'test'
    cpp.write_text(source)
    subprocess.run([sys.argv[1] if len(sys.argv) > 1 else 'c++', '-std=c++17',
                    '-Wall', '-Wextra', '-Werror', '-I', str(ROOT / 'components/espdesktop'),
                    str(cpp), '-o', str(binary)], check=True)
    subprocess.run([str(binary)], check=True)
print('App icons refit on dynamic label and card resize events.')

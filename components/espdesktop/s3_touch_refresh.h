#pragma once

#if ESPDESKTOP_S3_PRIORITIZE_TOUCH
#include "esphome/components/lvgl/lvgl_esphome.h"

namespace espdesktop {

inline void prioritize_s3_touch(esphome::lvgl::LVTouchListener *listener) {
  auto *input = listener->get_drv();
  // Run input and redraw at the next LVGL loop without raising their idle rates.
  // The input timer is created after the display timer, so LVGL visits it first.
  lv_timer_ready(lv_indev_get_read_timer(input));
  lv_timer_ready(lv_display_get_refr_timer(lv_indev_get_display(input)));
}

}  // namespace espdesktop
#endif

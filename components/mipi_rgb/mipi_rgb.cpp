#if defined(USE_ESP32_VARIANT_ESP32S3) || defined(USE_ESP32_VARIANT_ESP32P4)
#include "mipi_rgb.h"
#include "rotated_rgb565.h"
#include "esphome/core/gpio.h"
#include "esphome/core/hal.h"
#include "esphome/core/helpers.h"
#include "esphome/core/log.h"
#include <cinttypes>
#include <driver/gpio.h>
#include <esp_lcd_panel_rgb.h>
#include <span>
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
#include "esphome/components/espdesktop/s3_display_benchmark.h"
#endif

namespace esphome::mipi_rgb {

static const uint8_t DELAY_FLAG = 0xFF;

// Maximum bytes to log for init commands (truncated if larger)
static constexpr size_t MIPI_RGB_MAX_CMD_LOG_BYTES = 64;
static constexpr uint8_t RGB_BOUNCE_BUFFER_ROWS = 20;
static constexpr uint8_t MADCTL_MY = 0x80;     // Bit 7 Bottom to top
static constexpr uint8_t MADCTL_MX = 0x40;     // Bit 6 Right to left
static constexpr uint8_t MADCTL_MV = 0x20;     // Bit 5 Swap axes
static constexpr uint8_t MADCTL_ML = 0x10;     // Bit 4 Refresh bottom to top
static constexpr uint8_t MADCTL_BGR = 0x08;    // Bit 3 Blue-Green-Red pixel order
static constexpr uint8_t MADCTL_XFLIP = 0x02;  // Mirror the display horizontally
static constexpr uint8_t MADCTL_YFLIP = 0x01;  // Mirror the display vertically

void MipiRgb::setup_enables_() {
  if (!this->enable_pins_.empty()) {
    for (auto *pin : this->enable_pins_) {
      pin->setup();
      pin->digital_write(true);
    }
    delay(10);
  }
  if (this->reset_pin_ != nullptr) {
    this->reset_pin_->setup();
    this->reset_pin_->digital_write(true);
    delay(5);
    this->reset_pin_->digital_write(false);
    delay(5);
    this->reset_pin_->digital_write(true);
  }
}

#ifdef USE_SPI
void MipiRgbSpi::setup() {
  this->setup_enables_();
  this->spi_setup();
  this->write_init_sequence_();
#ifndef ESPDESKTOP_S3_DISPLAY_RESET_TEST
  this->init_sequence_.clear();
#endif
  this->common_setup_();
}

#ifdef ESPDESKTOP_S3_DISPLAY_RESET_TEST
void MipiRgbSpi::reset_lcd_controller() {
  if (this->is_failed() || this->init_sequence_.empty()) {
    ESP_LOGW(TAG, "Cannot reset an unavailable LCD controller");
    return;
  }
  // Return to the default command set before replaying the software reset.
  const uint8_t select_command_set_1[] = {0x77, 0x01, 0x00, 0x00, 0x00};
  this->write_command_(CMD2_BKSEL);
  for (const uint8_t byte : select_command_set_1)
    this->write_data_(byte);
  this->write_init_sequence_();
  if (!this->is_failed()) {
    ESP_LOGI(TAG, "LCD controller reset sequence sent");
  }
}
#endif

void MipiRgbSpi::write_command_(uint8_t value) {
  this->enable();
  if (this->dc_pin_ == nullptr) {
    this->write(value, 9);
  } else {
    this->dc_pin_->digital_write(false);
    this->write_byte(value);
    this->dc_pin_->digital_write(true);
  }
  this->disable();
}

void MipiRgbSpi::write_data_(uint8_t value) {
  this->enable();
  if (this->dc_pin_ == nullptr) {
    this->write(value | 0x100, 9);
  } else {
    this->dc_pin_->digital_write(true);
    this->write_byte(value);
  }
  this->disable();
}

/**
 * this relies upon the init sequence being well-formed, which is guaranteed by the Python init code.
 */

void MipiRgbSpi::write_init_sequence_() {
  size_t index = 0;
  auto &vec = this->init_sequence_;
  while (index != vec.size()) {
    if (vec.size() - index < 2) {
      this->mark_failed(LOG_STR("Malformed init sequence"));
      return;
    }
    uint8_t cmd = vec[index++];
    uint8_t x = vec[index++];
    if (x == DELAY_FLAG) {
      ESP_LOGD(TAG, "Delay %dms", cmd);
      delay(cmd);
    } else {
      uint8_t num_args = x & 0x7F;
      if (vec.size() - index < num_args) {
        this->mark_failed(LOG_STR("Malformed init sequence"));
        return;
      }
      if (cmd == SLEEP_OUT) {
        delay(120);  // NOLINT
      }
      const auto *ptr = vec.data() + index;
      char hex_buf[format_hex_pretty_size(MIPI_RGB_MAX_CMD_LOG_BYTES)];
      ESP_LOGD(TAG, "Write command %02X, length %d, byte(s) %s", cmd, num_args,
               format_hex_pretty_to(hex_buf, ptr, num_args, '.'));
      index += num_args;
      this->write_command_(cmd);
      while (num_args-- != 0)
        this->write_data_(*ptr++);
#ifdef ESPDESKTOP_S3_DISPLAY_RESET_TEST
      // The ST7701S needs time to reload its registers after software reset.
      if (index == 2 && cmd == SW_RESET_CMD)
        delay(5);
#endif
      if (cmd == SLEEP_OUT)
        delay(10);
    }
  }
  // this->spi_teardown();  // SPI not needed after this
  delay(10);
}

void MipiRgbSpi::dump_config() {
  MipiRgb::dump_config();
  LOG_PIN("  CS Pin: ", this->cs_);
  LOG_PIN("  DC Pin: ", this->dc_pin_);
  ESP_LOGCONFIG(TAG, "  SPI Data rate: %uMHz", (unsigned) (this->data_rate_ / 1000000));
}

#endif  // USE_SPI

void MipiRgb::setup() {
  this->setup_enables_();
  this->common_setup_();
}

void MipiRgb::common_setup_() {
  esp_lcd_rgb_panel_config_t config{};
  config.flags.fb_in_psram = 1;
  // Album-art redraws are full-screen and PSRAM-heavy. A larger internal bounce
  // buffer gives the RGB DMA more headroom while JPEG decode/LVGL compete for PSRAM.
  config.bounce_buffer_size_px = this->width_ * RGB_BOUNCE_BUFFER_ROWS;
  config.num_fbs = this->double_buffered_ ? 2 : 1;
  config.timings.h_res = this->width_;
  config.timings.v_res = this->height_;
  config.timings.hsync_pulse_width = this->hsync_pulse_width_;
  config.timings.hsync_back_porch = this->hsync_back_porch_;
  config.timings.hsync_front_porch = this->hsync_front_porch_;
  config.timings.vsync_pulse_width = this->vsync_pulse_width_;
  config.timings.vsync_back_porch = this->vsync_back_porch_;
  config.timings.vsync_front_porch = this->vsync_front_porch_;
  config.timings.flags.pclk_active_neg = this->pclk_inverted_;
  config.timings.pclk_hz = this->pclk_frequency_;
  config.clk_src = LCD_CLK_SRC_PLL160M;
  size_t data_pin_count = sizeof(this->data_pins_) / sizeof(this->data_pins_[0]);
  for (size_t i = 0; i != data_pin_count; i++) {
    config.data_gpio_nums[i] = static_cast<gpio_num_t>(this->data_pins_[i]->get_pin());
  }
  config.data_width = data_pin_count;
  config.disp_gpio_num = GPIO_NUM_NC;
  if (this->hsync_pin_) {
    config.hsync_gpio_num = static_cast<gpio_num_t>(this->hsync_pin_->get_pin());
  } else {
    config.hsync_gpio_num = GPIO_NUM_NC;
  }
  if (this->vsync_pin_) {
    config.vsync_gpio_num = static_cast<gpio_num_t>(this->vsync_pin_->get_pin());
  } else {
    config.vsync_gpio_num = GPIO_NUM_NC;
  }
  if (this->de_pin_) {
    config.de_gpio_num = static_cast<gpio_num_t>(this->de_pin_->get_pin());
  } else {
    config.de_gpio_num = GPIO_NUM_NC;
  }
  config.pclk_gpio_num = static_cast<gpio_num_t>(this->pclk_pin_->get_pin());
  esp_err_t err = esp_lcd_new_rgb_panel(&config, &this->handle_);
  if (err != ESP_OK && this->double_buffered_) {
    // Preserve a working display if PSRAM cannot accommodate a second frame.
    ESP_LOGW(TAG, "Double buffering unavailable; using partial refreshes");
    this->double_buffered_ = false;
    this->handle_ = nullptr;
    config.num_fbs = 1;
    err = esp_lcd_new_rgb_panel(&config, &this->handle_);
  }
  if (err == ESP_OK && this->double_buffered_) {
    void *front = nullptr, *back = nullptr;
    err = esp_lcd_rgb_panel_get_frame_buffer(this->handle_, 2, &front, &back);
    if (err == ESP_OK) {
      // Both buffers begin with the same image before DMA starts scanning.
      std::memset(front, 0, this->width_ * this->height_ * sizeof(uint16_t));
      std::memset(back, 0, this->width_ * this->height_ * sizeof(uint16_t));
      this->frames_.reset(static_cast<uint16_t *>(front), static_cast<uint16_t *>(back),
                          this->width_, this->height_);
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
      this->frame_done_ = xQueueCreateStatic(1, sizeof(int64_t), this->frame_done_timestamp_storage_,
                                            &this->frame_done_storage_);
#else
      this->frame_done_ = xSemaphoreCreateBinaryStatic(&this->frame_done_storage_);
#endif
      esp_lcd_rgb_panel_event_callbacks_t callbacks{};
      callbacks.on_frame_buf_complete = frame_complete_;
      err = esp_lcd_rgb_panel_register_event_callbacks(this->handle_, &callbacks, this);
    }
  }
  if (err == ESP_OK)
    err = esp_lcd_panel_reset(this->handle_);
  if (err == ESP_OK)
    err = esp_lcd_panel_init(this->handle_);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "lcd setup failed: %s", esp_err_to_name(err));
    this->mark_failed(LOG_STR("lcd setup failed"));
  }
  ESP_LOGCONFIG(TAG, "MipiRgb setup complete: pclk=%" PRIu32 "Hz bounce_rows=%u", this->pclk_frequency_,
                RGB_BOUNCE_BUFFER_ROWS);
}

bool IRAM_ATTR MipiRgb::frame_complete_(esp_lcd_panel_handle_t,
                                       const esp_lcd_rgb_panel_event_data_t *, void *context) {
  auto *display = static_cast<MipiRgb *>(context);
  BaseType_t woken = pdFALSE;
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
  // Retain the first completion while the device loop is busy, as the binary semaphore does.
  const int64_t timestamp = esp_timer_get_time();
  xQueueSendFromISR(display->frame_done_, &timestamp, &woken);
#else
  xSemaphoreGiveFromISR(display->frame_done_, &woken);
#endif
  return woken == pdTRUE;
}

bool MipiRgb::take_frame_done_(TickType_t wait) {
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
  return xQueueReceive(this->frame_done_, &this->frame_done_timestamp_us_, wait) == pdTRUE;
#else
  return xSemaphoreTake(this->frame_done_, wait) == pdTRUE;
#endif
}

void MipiRgb::begin_frame() {
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
  this->finish_frame_(true);
#endif
  if (this->double_buffered_ && !this->is_failed()) this->frame_active_ = true;
}

void MipiRgb::end_frame() {
  if (!this->frame_active_ || this->is_failed()) return;
  this->frame_active_ = false;
  if (!this->frames_.dirty()) return;
  this->frames_.prepare();
  esp_err_t err = esp_lcd_panel_draw_bitmap(this->handle_, 0, 0, this->width_, this->height_,
                                           this->frames_.pending());
  if (err != ESP_OK) {
    this->mark_failed(LOG_STR("Could not present RGB frame"));
    return;
  }
  // Discard any notification from before submission. A subsequent completed
  // bounce-buffer frame has switched to the submitted image, so the old front
  // can safely become the next drawing buffer. Never overwrite it on timeout.
  this->take_frame_done_(0);
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
  ::espdesktop::s3_display_benchmark.submit();
#endif
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
  this->frame_submitted_at_ = millis();
  this->frame_pending_ = true;
#else
  if (!this->take_frame_done_(pdMS_TO_TICKS(100))) {
    this->mark_failed(LOG_STR("RGB frame completion timed out"));
    return;
  }
  [[maybe_unused]] const auto copied_bytes = this->frames_.complete();
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
  ::espdesktop::s3_display_benchmark.complete(this->frame_done_timestamp_us_, copied_bytes);
#endif
#endif
}

#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
void MipiRgb::record_benchmark_touch() { ::espdesktop::s3_display_benchmark.touch(); }
#endif

#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
void MipiRgb::finish_frame_(bool wait) {
  if (!this->frame_pending_) return;
  constexpr uint32_t frame_timeout_ms = 100;
  const uint32_t elapsed = millis() - this->frame_submitted_at_;
  const TickType_t timeout =
      wait && elapsed < frame_timeout_ms ? pdMS_TO_TICKS(frame_timeout_ms - elapsed) : 0;
  if (!this->take_frame_done_(timeout)) {
    if (wait || elapsed >= frame_timeout_ms) {
      this->frame_pending_ = false;
      this->frame_presented_ = nullptr;
      this->mark_failed(LOG_STR("RGB frame completion timed out"));
    }
    return;
  }
  this->frame_pending_ = false;
  [[maybe_unused]] const auto copied_bytes = this->frames_.complete();
#ifdef ESPDESKTOP_S3_DISPLAY_BENCHMARK
  ::espdesktop::s3_display_benchmark.complete(this->frame_done_timestamp_us_, copied_bytes);
#endif
  const auto callback = this->frame_presented_;
  this->frame_presented_ = nullptr;
  if (callback != nullptr) callback();
}

void MipiRgb::notify_frame_presented(void (*callback)()) {
  if (this->is_failed()) return;
  if (this->frame_pending_) {
    this->frame_presented_ = callback;
  } else {
    callback();
  }
}
#endif

#if defined(USE_ESP32_VARIANT_ESP32S3)
void MipiRgb::resync_scanout() {
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
  this->finish_frame_(true);
#endif
  if (this->handle_ == nullptr || this->is_failed()) {
    ESP_LOGW(TAG, "Cannot resync an unavailable RGB panel");
    return;
  }
  const esp_err_t result = esp_lcd_rgb_panel_restart(this->handle_);
  if (result != ESP_OK) {
    ESP_LOGW(TAG, "RGB scanout resync failed: %s", esp_err_to_name(result));
    return;
  }
  ESP_LOGI(TAG, "RGB scanout resync requested for the next frame");
}
#endif

#if defined(USE_ESP32_VARIANT_ESP32S3) || defined(ESPDESKTOP_S3_DISPLAY_RESET_TEST)
bool MipiRgb::copy_presented_frame(uint16_t *pixels, size_t pixel_count) const {
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
  if (this->frame_pending_) return false;
#endif
  if (this->handle_ == nullptr || this->is_failed() || this->frame_active_ ||
      pixel_count != this->width_ * this->height_) {
    return false;
  }

  const uint16_t *front = this->frames_.front();
  if (!this->double_buffered_) {
    void *buffer = nullptr;
    if (esp_lcd_rgb_panel_get_frame_buffer(this->handle_, 1, &buffer) != ESP_OK) {
      return false;
    }
    front = static_cast<const uint16_t *>(buffer);
  }
  if (front == nullptr) {
    return false;
  }
  std::memcpy(pixels, front, pixel_count * sizeof(uint16_t));
  return true;
}
#endif

void MipiRgb::loop() {
#ifdef ESPDESKTOP_S3_ASYNC_SCANOUT
  this->finish_frame_(false);
#endif
  // The ESP-IDF RGB driver already restarts on real DMA underflow when needed.
  // Continuously requesting restarts can cause visible one-frame shifts and flicker.
}

void MipiRgb::update() {
  if (this->is_failed())
    return;
  if (this->auto_clear_enabled_) {
    this->clear();
  }
  if (this->show_test_card_) {
    this->test_card();
  } else if (this->page_ != nullptr) {
    this->page_->get_writer()(*this);
  } else if (this->writer_.has_value()) {
    (*this->writer_)(*this);
  } else {
    this->stop_poller();
  }
  if (this->buffer_ == nullptr || this->x_low_ > this->x_high_ || this->y_low_ > this->y_high_)
    return;
  ESP_LOGV(TAG, "x_low %d, y_low %d, x_high %d, y_high %d", this->x_low_, this->y_low_, this->x_high_, this->y_high_);
  int w = this->x_high_ - this->x_low_ + 1;
  int h = this->y_high_ - this->y_low_ + 1;
  this->write_to_display_(this->x_low_, this->y_low_, w, h, reinterpret_cast<const uint8_t *>(this->buffer_),
                          this->x_low_, this->y_low_, this->width_ - w - this->x_low_);
  // invalidate watermarks
  this->x_low_ = this->width_;
  this->y_low_ = this->height_;
  this->x_high_ = 0;
  this->y_high_ = 0;
}

void MipiRgb::draw_pixels_at(int x_start, int y_start, int w, int h, const uint8_t *ptr, display::ColorOrder order,
                             display::ColorBitness bitness, bool big_endian, int x_offset, int y_offset, int x_pad) {
  if (w <= 0 || h <= 0 || ptr == nullptr || this->is_failed())
    return;
  const bool rotated = this->driver_rotation_ && this->rotation_ != display::DISPLAY_ROTATION_0_DEGREES;
  if (rotated && (x_start < 0 || y_start < 0 || x_offset < 0 || y_offset < 0 || x_pad < 0 ||
                  x_start > this->get_width() - w || y_start > this->get_height() - h))
    return;
  if (bitness != display::COLOR_BITNESS_565) {
    Display::draw_pixels_at(x_start, y_start, w, h, ptr, order, bitness, big_endian, x_offset, y_offset, x_pad);
    if (this->buffer_ == nullptr || this->is_failed()) return;
    // draw_pixel_at already converted and rotated these pixels in the native buffer.
    const auto area = RotatedRgb565::map(rotated ? this->rotation_ : 0, this->width_, this->height_,
                                        x_start, y_start, w, h, w);
    this->write_to_display_(area.x, area.y, area.width, area.height, reinterpret_cast<const uint8_t *>(this->buffer_),
                            area.x, area.y, this->width_ - area.width - area.x);
  } else if (rotated) {
    this->draw_rotated_pixels_(x_start, y_start, w, h, ptr, x_offset, y_offset, x_pad);
  } else {
    this->write_to_display_(x_start, y_start, w, h, ptr, x_offset, y_offset, x_pad);
  }
}

void MipiRgb::draw_rotated_pixels_(int x, int y, int w, int h, const uint8_t *pixels,
                                   int x_offset, int y_offset, int x_pad) {
  const ptrdiff_t stride = static_cast<ptrdiff_t>(x_offset) + w + x_pad;
  pixels += (static_cast<ptrdiff_t>(y_offset) * stride + x_offset) * 2;
  const auto area = RotatedRgb565::map(this->rotation_, this->width_, this->height_, x, y, w, h, stride);
  if (this->double_buffered_) {
    const bool standalone = !this->frame_active_;
    if (standalone) this->begin_frame();
    if (this->is_failed()) return;
    this->frames_.write_rect(area.x, area.y, area.width, area.height, [&](uint16_t *back) {
      area.copy(pixels, back, this->width_, 0, 0, area.width, area.height);
    });
    if (standalone) this->end_frame();
    return;
  }
  // Low-memory startup fallback: the IDF single-buffer API accepts packed rectangles.
  // Stage a small tile on the stack so rotation still works without a second frame.
  constexpr int tile = 16;
  uint16_t scratch[tile * tile];
  for (int top = 0; top < area.height; top += tile) {
    const int rows = std::min(tile, area.height - top);
    for (int left = 0; left < area.width; left += tile) {
      const int cols = std::min(tile, area.width - left);
      area.copy(pixels, scratch, cols, left, top, cols, rows);
      const int px = area.x + left, py = area.y + top;
      const auto err = esp_lcd_panel_draw_bitmap(this->handle_, px, py, px + cols, py + rows, scratch);
      if (err != ESP_OK) {
        ESP_LOGE(TAG, "Rotated RGB draw failed: %s", esp_err_to_name(err));
        return;
      }
    }
  }
}

void MipiRgb::write_to_display_(int x_start, int y_start, int w, int h, const uint8_t *ptr, int x_offset, int y_offset,
                                int x_pad) {
  if (this->double_buffered_) {
    const bool standalone = !this->frame_active_;
    if (standalone) this->begin_frame();
    if (this->is_failed()) return;
    if (!this->frames_.write(x_start, y_start, w, h, ptr, x_offset, y_offset, x_pad)) {
      ESP_LOGW(TAG, "Invalid buffered RGB draw area");
    }
    if (standalone) this->end_frame();
    return;
  }
  esp_err_t err = ESP_OK;
  auto stride = (x_offset + w + x_pad) * 2;
  ptr += y_offset * stride + x_offset * 2;  // skip to the first pixel
  // x_ and y_offset are offsets into the source buffer, unrelated to our own offsets into the display.
  if (x_offset == 0 && x_pad == 0) {
    err = esp_lcd_panel_draw_bitmap(this->handle_, x_start, y_start, x_start + w, y_start + h, ptr);
  } else {
    // draw line by line
    for (int y = 0; y != h; y++) {
      err = esp_lcd_panel_draw_bitmap(this->handle_, x_start, y + y_start, x_start + w, y + y_start + 1, ptr);
      if (err != ESP_OK)
        break;
      ptr += stride;  // next line
    }
  }
  if (err != ESP_OK)
    ESP_LOGE(TAG, "lcd_lcd_panel_draw_bitmap failed: %s", esp_err_to_name(err));
}

bool MipiRgb::check_buffer_() {
  if (this->is_failed())
    return false;
  if (this->buffer_ != nullptr)
    return true;
  // this is dependent on the enum values.
  RAMAllocator<uint16_t> allocator;
  this->buffer_ = allocator.allocate(this->height_ * this->width_);
  if (this->buffer_ == nullptr) {
    this->mark_failed(LOG_STR("Could not allocate buffer for display!"));
    return false;
  }
  return true;
}

void MipiRgb::draw_pixel_at(int x, int y, Color color) {
  if (!this->get_clipping().inside(x, y) || this->is_failed())
    return;

  switch (this->rotation_) {
    case display::DISPLAY_ROTATION_0_DEGREES:
      break;
    case display::DISPLAY_ROTATION_90_DEGREES:
      std::swap(x, y);
      x = this->width_ - x - 1;
      break;
    case display::DISPLAY_ROTATION_180_DEGREES:
      x = this->width_ - x - 1;
      y = this->height_ - y - 1;
      break;
    case display::DISPLAY_ROTATION_270_DEGREES:
      std::swap(x, y);
      y = this->height_ - y - 1;
      break;
  }
  if (x >= this->get_width_internal() || x < 0 || y >= this->get_height_internal() || y < 0) {
    return;
  }
  if (!this->check_buffer_())
    return;
  size_t pos = (y * this->width_) + x;
  uint16_t new_color = convert_big_endian(display::ColorUtil::color_to_565(color));
  if (this->buffer_[pos] == new_color)
    return;
  this->buffer_[pos] = new_color;
  // low and high watermark may speed up drawing from buffer
  if (x < this->x_low_)
    this->x_low_ = x;
  if (y < this->y_low_)
    this->y_low_ = y;
  if (x > this->x_high_)
    this->x_high_ = x;
  if (y > this->y_high_)
    this->y_high_ = y;
}
void MipiRgb::fill(Color color) {
  if (!this->check_buffer_())
    return;

  // If clipping is active, fall back to base implementation
  if (this->get_clipping().is_set()) {
    Display::fill(color);
    return;
  }

  auto *ptr_16 = reinterpret_cast<uint16_t *>(this->buffer_);
  uint16_t new_color = convert_big_endian(display::ColorUtil::color_to_565(color));
  std::fill_n(ptr_16, this->width_ * this->height_, new_color);
  this->x_low_ = 0;
  this->y_low_ = 0;
  this->x_high_ = this->width_ - 1;
  this->y_high_ = this->height_ - 1;
}

int MipiRgb::get_width() {
  switch (this->rotation_) {
    case display::DISPLAY_ROTATION_90_DEGREES:
    case display::DISPLAY_ROTATION_270_DEGREES:
      return this->get_height_internal();
    case display::DISPLAY_ROTATION_0_DEGREES:
    case display::DISPLAY_ROTATION_180_DEGREES:
    default:
      return this->get_width_internal();
  }
}

int MipiRgb::get_height() {
  switch (this->rotation_) {
    case display::DISPLAY_ROTATION_0_DEGREES:
    case display::DISPLAY_ROTATION_180_DEGREES:
      return this->get_height_internal();
    case display::DISPLAY_ROTATION_90_DEGREES:
    case display::DISPLAY_ROTATION_270_DEGREES:
    default:
      return this->get_width_internal();
  }
}

static const char *get_pin_name(GPIOPin *pin, std::span<char, GPIO_SUMMARY_MAX_LEN> buffer) {
  if (pin == nullptr)
    return "None";
  pin->dump_summary(buffer.data(), buffer.size());
  return buffer.data();
}

void MipiRgb::dump_pins_(uint8_t start, uint8_t end, const char *name, uint8_t offset) {
  char pin_summary[GPIO_SUMMARY_MAX_LEN];
  for (uint8_t i = start; i != end; i++) {
    this->data_pins_[i]->dump_summary(pin_summary, sizeof(pin_summary));
    ESP_LOGCONFIG(TAG, "  %s pin %d: %s", name, offset++, pin_summary);
  }
}

void MipiRgb::dump_config() {
  ESP_LOGCONFIG(TAG, "Complete-frame presentation: %s",
                YESNO(this->double_buffered_ && this->frames_.available()));
  char reset_buf[GPIO_SUMMARY_MAX_LEN];
  char de_buf[GPIO_SUMMARY_MAX_LEN];
  char pclk_buf[GPIO_SUMMARY_MAX_LEN];
  char hsync_buf[GPIO_SUMMARY_MAX_LEN];
  char vsync_buf[GPIO_SUMMARY_MAX_LEN];
  ESP_LOGCONFIG(TAG,
                "MIPI_RGB LCD"
                "\n  Model: %s"
                "\n  Width: %u"
                "\n  Height: %u"
                "\n  Rotation: %d degrees"
                "\n  PCLK Inverted: %s"
                "\n  HSync Pulse Width: %u"
                "\n  HSync Back Porch: %u"
                "\n  HSync Front Porch: %u"
                "\n  VSync Pulse Width: %u"
                "\n  VSync Back Porch: %u"
                "\n  VSync Front Porch: %u"
                "\n  Invert Colors: %s"
                "\n  Pixel Clock: %uMHz"
                "\n  Reset Pin: %s"
                "\n  DE Pin: %s"
                "\n  PCLK Pin: %s"
                "\n  HSYNC Pin: %s"
                "\n  VSYNC Pin: %s",
                this->model_, this->width_, this->height_, this->rotation_, YESNO(this->pclk_inverted_),
                this->hsync_pulse_width_, this->hsync_back_porch_, this->hsync_front_porch_, this->vsync_pulse_width_,
                this->vsync_back_porch_, this->vsync_front_porch_, YESNO(this->invert_colors_),
                (unsigned) (this->pclk_frequency_ / 1000000), get_pin_name(this->reset_pin_, reset_buf),
                get_pin_name(this->de_pin_, de_buf), get_pin_name(this->pclk_pin_, pclk_buf),
                get_pin_name(this->hsync_pin_, hsync_buf), get_pin_name(this->vsync_pin_, vsync_buf));

  this->dump_pins_(8, 13, "Blue", 0);
  this->dump_pins_(13, 16, "Green", 0);
  this->dump_pins_(0, 3, "Green", 3);
  this->dump_pins_(3, 8, "Red", 0);
}

}  // namespace esphome::mipi_rgb
#endif  // defined(USE_ESP32_VARIANT_ESP32S3) || defined(USE_ESP32_VARIANT_ESP32P4)

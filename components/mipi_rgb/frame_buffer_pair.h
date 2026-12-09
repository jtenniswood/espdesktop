#pragma once

#include <algorithm>
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
#include <array>
#endif
#include <cstddef>
#include <cstdint>
#include <cstring>
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
#include <bitset>
#endif

namespace esphome::mipi_rgb {

// LVGL may flush a page in many rotated strips. Keep them off the scanned
// buffer until the driver presents the complete refresh at a frame boundary.
class FrameBufferPair {
 public:
  void reset(uint16_t *front, uint16_t *back, int width, int height) {
    this->front_ = front;
    this->back_ = back;
    this->width_ = width;
    this->height_ = height;
    this->dirty_ = false;
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
    this->stale_ = {};
    this->strip_axis_ = StripAxis::NONE;
    this->overwritten_.reset();
    this->copied_bytes_ = 0;
#endif
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
    this->region_count_ = 0;
    this->region_pixels_ = 0;
#endif
  }

  bool available() const { return this->front_ && this->back_; }
  bool dirty() const { return this->dirty_; }
  const uint16_t *front() const { return this->front_; }
  const uint16_t *pending() const { return this->back_; }

  bool write(int x, int y, int width, int height, const uint8_t *pixels,
             int x_offset, int y_offset, int x_pad) {
    if (!pixels || x_offset < 0 || y_offset < 0 || x_pad < 0) return false;
    return this->write_rect(x, y, width, height, [&](uint16_t *dest) {
      const size_t stride = (static_cast<size_t>(x_offset) + width + x_pad) * sizeof(uint16_t);
      pixels += static_cast<size_t>(y_offset) * stride + x_offset * sizeof(uint16_t);
      const size_t row_bytes = width * sizeof(uint16_t);
      if (width == this->width_ && stride == row_bytes) {
        std::memcpy(dest, pixels, row_bytes * height);
      } else {
        for (int row = 0; row < height; ++row) {
          std::memcpy(dest + static_cast<size_t>(row) * this->width_,
                      pixels + row * stride, row_bytes);
        }
      }
    });
  }

  // Repair and track the whole LVGL strip once even when the writer works in tiles.
  template<typename Writer>
  bool write_rect(int x, int y, int width, int height, Writer write_pixels) {
    if (!this->available() || x < 0 || y < 0 || width <= 0 || height <= 0 ||
        x > this->width_ || width > this->width_ - x ||
        y > this->height_ || height > this->height_ - y) return false;
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
    const int limit = static_cast<int>(this->overwritten_.size());
    if (width == this->width_ && this->height_ <= limit) {
      this->track_strip_(StripAxis::ROWS, y, height);
    } else if (height == this->height_ && this->width_ <= limit) {
      this->track_strip_(StripAxis::COLUMNS, x, width);
    } else {
      // Repair the old frame before a partial write so its new pixels remain intact.
      this->prepare();
    }
#endif
    write_pixels(this->back_ + static_cast<size_t>(y) * this->width_ + x);
    if (!this->dirty_) {
      this->left_ = x;
      this->top_ = y;
      this->right_ = x + width;
      this->bottom_ = y + height;
    } else {
      this->left_ = std::min(this->left_, x);
      this->top_ = std::min(this->top_, y);
      this->right_ = std::max(this->right_, x + width);
      this->bottom_ = std::max(this->bottom_, y + height);
    }
    this->dirty_ = true;
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
    if (this->region_count_ < this->regions_.size()) {
      this->regions_[this->region_count_++] = {x, y, x + width, y + height};
      this->region_pixels_ += static_cast<size_t>(width) * height;
    } else {
      this->region_count_ = this->regions_.size() + 1;
    }
#endif
    return true;
  }

  // Restore any pixels from the previous frame that the next one still needs.
  void prepare() {
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
    const auto damage = this->stale_;
    if (damage.top == damage.bottom) return;
    if (this->strip_axis_ == StripAxis::NONE) {
      this->copied_bytes_ += this->copy_(damage.left, damage.top, damage.right, damage.bottom);
    } else {
      const bool columns = this->strip_axis_ == StripAxis::COLUMNS;
      const int end = columns ? damage.right : damage.bottom;
      int pos = columns ? damage.left : damage.top;
      while (pos < end) {
        while (pos < end && this->overwritten_[pos]) ++pos;
        const int start = pos;
        while (pos < end && !this->overwritten_[pos]) ++pos;
        if (start < pos) {
          this->copied_bytes_ += columns ? this->copy_(start, damage.top, pos, damage.bottom)
                                         : this->copy_(damage.left, start, damage.right, pos);
        }
      }
    }
    this->stale_ = {};
#endif
  }

  // Call only after the RGB driver signals the old front buffer is reusable.
  // Copy just the changed rectangle so partial updates start from the same
  // image next time, without a whole-frame copy for every clock/status update.
  size_t complete() {
    if (!this->dirty_) return 0;
    std::swap(this->front_, this->back_);
    this->dirty_ = false;
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
    const auto copied_bytes = this->copied_bytes_;
    this->copied_bytes_ = 0;
    const bool defer =
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
        this->overwritten_.count() == static_cast<size_t>(
            this->strip_axis_ == StripAxis::COLUMNS ? this->width_ : this->height_);
#else
        true;
#endif
    this->overwritten_.reset();
    this->strip_axis_ = StripAxis::NONE;
    if (defer) {
      this->stale_ = {this->left_, this->top_, this->right_, this->bottom_};
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
      this->region_count_ = 0;
      this->region_pixels_ = 0;
#endif
      return copied_bytes;
    }
    return copied_bytes + this->copy_current_();
#else
    return this->copy_current_();
#endif
  }

 protected:
  size_t copy_current_() {
#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
    const size_t bounding_pixels = static_cast<size_t>(this->right_ - this->left_) *
                                   (this->bottom_ - this->top_);
    const auto region_count = this->region_count_;
    const auto region_pixels = this->region_pixels_;
    this->region_count_ = 0;
    this->region_pixels_ = 0;
    if (region_count <= this->regions_.size() && region_pixels < bounding_pixels) {
      for (size_t i = 0; i < region_count; ++i) {
        const auto &region = this->regions_[i];
        this->copy_(region.left, region.top, region.right, region.bottom);
      }
      return region_pixels * sizeof(uint16_t);
    }
#endif
    return this->copy_(this->left_, this->top_, this->right_, this->bottom_);
  }

  size_t copy_(int left, int top, int right, int bottom) {
    const size_t row_bytes = (right - left) * sizeof(uint16_t);
    const size_t bytes = row_bytes * (bottom - top);
    size_t offset = static_cast<size_t>(top) * this->width_ + left;
    if (right - left == this->width_) {
      std::memcpy(this->back_ + offset, this->front_ + offset, bytes);
    } else {
      for (int row = top; row < bottom; ++row, offset += this->width_) {
        std::memcpy(this->back_ + offset, this->front_ + offset, row_bytes);
      }
    }
    return bytes;
  }

#if ESPDESKTOP_S3_COPY_DIRTY_REGIONS
  struct Region {
    int left, top, right, bottom;
  };
  std::array<Region, 16> regions_{};
  size_t region_count_ = 0;
  size_t region_pixels_ = 0;
#endif
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
  enum class StripAxis : uint8_t { NONE, ROWS, COLUMNS };

  void track_strip_(StripAxis axis, int start, int length) {
    if (this->strip_axis_ != axis) {
      // Finish outstanding repairs before reusing the same bits for the other orientation.
      if (this->strip_axis_ != StripAxis::NONE) {
        this->prepare();
        this->overwritten_.reset();
      }
      this->strip_axis_ = axis;
    }
    for (int pos = start; pos < start + length; ++pos) this->overwritten_.set(pos);
  }

  struct Damage {
    int left = 0, top = 0, right = 0, bottom = 0;
  };
  Damage stale_{};
  std::bitset<480> overwritten_{};
  size_t copied_bytes_ = 0;
#endif
  uint16_t *front_ = nullptr;
  uint16_t *back_ = nullptr;
  int width_ = 0;
  int height_ = 0;
  int left_ = 0, top_ = 0, right_ = 0, bottom_ = 0;
  bool dirty_ = false;
#if ESPDESKTOP_S3_DEFER_FRAME_COPIES
  StripAxis strip_axis_ = StripAxis::NONE;
#endif
};

}  // namespace esphome::mipi_rgb

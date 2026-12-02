#pragma once

#include <algorithm>
#include <cstddef>
#include <cstdint>

namespace esphome::mipi_rgb {

// Map a logical rectangle to native panel coordinates. The two steps index
// its source pixels as we move across and down the destination rectangle.
struct RotatedRgb565 {
  int x, y, width, height;
  ptrdiff_t first, across, down;

  static RotatedRgb565 map(int degrees, int panel_width, int panel_height, int x, int y,
                           int w, int h, ptrdiff_t stride) {
    switch (degrees) {
      case 90:
        return {panel_width - y - h, x, h, w, (h - 1) * stride, -stride, 1};
      case 180:
        return {panel_width - x - w, panel_height - y - h, w, h, (h - 1) * stride + w - 1, -1, -stride};
      case 270:
        return {y, panel_height - x - w, h, w, w - 1, stride, -1};
      default:
        return {x, y, w, h, 0, 1, stride};
    }
  }

  // Small blocks keep the source rows resident in the S3 data cache during a
  // quarter turn. Destination pixels in each row are always contiguous.
  void copy(const uint8_t *src, uint16_t *dst, size_t dst_stride,
            int left, int top, int w, int h) const {
    if (this->across == -1) {
      for (int row = 0; row < h; ++row) {
        auto last = this->first + (top + row) * this->down - left;
        copy_reversed_row_(src + (last + 1) * 2, dst + row * dst_stride, w);
      }
      return;
    }
    // Each source word holds pixels from two adjacent destination rows. Two
    // such words form a 2 x 2 square that can be transposed with aligned I/O.
    if ((this->down == 1 || this->down == -1) && w >= 2 && h >= 2 &&
        w % 2 == 0 && h % 2 == 0 && dst_stride % 2 == 0 && this->across % 2 == 0) {
      // The 270° walk starts at the second pixel in the first source word.
      const auto first_pair = this->first + top * this->down + left * this->across
                              + std::min<ptrdiff_t>(0, this->down);
      const auto *pairs = src + first_pair * 2;
      if ((reinterpret_cast<uintptr_t>(pairs) | reinterpret_cast<uintptr_t>(dst)) % 4 == 0) {
        this->copy_quarter_turn_pairs_(pairs, dst, dst_stride, w, h);
        return;
      }
    }
    for (int by = 0; by < h; by += block) {
      const int bottom = std::min(by + block, h);
      for (int bx = 0; bx < w; bx += block) {
        const int right = std::min(bx + block, w);
        for (int row = by; row < bottom; ++row) {
          auto index = this->first + (top + row) * this->down + (left + bx) * this->across;
          auto *out = dst + row * dst_stride + bx;
          for (int col = bx; col < right; ++col, index += this->across) {
            // Keep the wire bytes intact even with byte-aligned input. The explicit
            // builtin lets the S3 compiler inline fixed-size copies in this loop.
            __builtin_memcpy(out++, src + index * 2, sizeof(uint16_t));
          }
        }
      }
    }
  }

 private:
  static constexpr int block = 16;

  void copy_quarter_turn_pairs_(const uint8_t *src, uint16_t *dst, size_t stride, int w, int h) const {
    const ptrdiff_t across = this->across;
    const ptrdiff_t down = this->down;
    for (int by = 0; by < h; by += block) {
      const int bottom = std::min(by + block, h);
      for (int bx = 0; bx < w; bx += block) {
        const int right = std::min(bx + block, w);
        for (int row = by; row < bottom; row += 2) {
          auto *first = dst + row * stride + bx;
          auto *second = first + stride;
          if (down < 0) std::swap(first, second);
          auto index = row * down + bx * across;
          for (int col = bx; col < right; col += 2) {
            uint32_t a, b;
            __builtin_memcpy(&a, __builtin_assume_aligned(src + index * 2, 4), sizeof(uint32_t));
            __builtin_memcpy(&b, __builtin_assume_aligned(src + (index + across) * 2, 4), sizeof(uint32_t));
            // Interleave whole pixels, preserving the two wire bytes of each.
#if __BYTE_ORDER__ == __ORDER_LITTLE_ENDIAN__
            const uint32_t upper = (a & 0xffffU) | (b << 16);
            const uint32_t lower = (a >> 16) | (b & 0xffff0000U);
#else
            const uint32_t upper = (a & 0xffff0000U) | (b >> 16);
            const uint32_t lower = (a << 16) | (b & 0xffffU);
#endif
            __builtin_memcpy(__builtin_assume_aligned(first, 4), &upper, sizeof(uint32_t));
            __builtin_memcpy(__builtin_assume_aligned(second, 4), &lower, sizeof(uint32_t));
            index += 2 * across;
            first += 2;
            second += 2;
          }
        }
      }
    }
  }

  static void copy_reversed_row_(const uint8_t *end, uint16_t *dst, int count) {
    // RGB565 pixels are commonly word-aligned in LVGL strips. Reverse two at a
    // time, keeping the bytes of each pixel intact. Padded input can be unaligned.
    if ((reinterpret_cast<uintptr_t>(end) | reinterpret_cast<uintptr_t>(dst)) % 4 == 0) {
      while (count >= 2) {
        uint32_t pair;
        end -= sizeof(pair);
        __builtin_memcpy(&pair, __builtin_assume_aligned(end, 4), sizeof(pair));
        pair = (pair << 16) | (pair >> 16);
        __builtin_memcpy(__builtin_assume_aligned(dst, 4), &pair, sizeof(pair));
        dst += 2;
        count -= 2;
      }
    }
    while (count-- > 0) {
      end -= sizeof(uint16_t);
      __builtin_memcpy(dst++, end, sizeof(uint16_t));
    }
  }
};

}  // namespace esphome::mipi_rgb

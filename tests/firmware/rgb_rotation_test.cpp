#include <algorithm>
#include <cassert>
#include <cstdint>
#include <cstring>
#include <vector>

#include "../../components/mipi_rgb/frame_buffer_pair.h"
#include "../../components/mipi_rgb/rotated_rgb565.h"

using esphome::mipi_rgb::FrameBufferPair;
using esphome::mipi_rgb::RotatedRgb565;

static void check_rotations(int width, int height, size_t byte_offset, int padding) {
  std::vector<uint16_t> front(width * height), back(width * height), expected(width * height);
  auto single_buffer = expected;
  FrameBufferPair frames;
  frames.reset(front.data(), back.data(), width, height);

  for (int angle : {0, 90, 180, 270, 90, 0}) {
    const int logical_width = angle % 180 ? height : width;
    const int logical_height = angle % 180 ? width : height;
    auto draw = [&](int x, int y, int w, int h, int seed) {
      const int stride = w + padding;
      // Cover both word-aligned LVGL strips and odd-byte input with padded rows.
      std::vector<uint8_t> bytes(byte_offset + (h + 2) * stride * sizeof(uint16_t), 0xee);
      auto *src = bytes.data() + byte_offset + (stride + 2) * sizeof(uint16_t);
      for (int sy = 0; sy < h; ++sy) {
        for (int sx = 0; sx < w; ++sx) {
          const uint16_t pixel = seed + sy * w + sx;
          std::memcpy(src + (sy * stride + sx) * 2, &pixel, sizeof(pixel));
          const int lx = x + sx, ly = y + sy;
          int px = lx, py = ly;
          switch (angle) {
            case 90: px = width - 1 - ly; py = lx; break;
            case 180: px = width - 1 - lx; py = height - 1 - ly; break;
            case 270: px = ly; py = height - 1 - lx; break;
          }
          expected[py * width + px] = pixel;
        }
      }
      const auto area = RotatedRgb565::map(angle, width, height, x, y, w, h, stride);
      assert(frames.write_rect(area.x, area.y, area.width, area.height, [&](uint16_t *target) {
        area.copy(src, target, width, 0, 0, area.width, area.height);
      }));
      // Exercise tightly packed IDF tiles, including partial tiles at the right and bottom.
      constexpr int tile = 16;
      uint16_t staging[tile * tile];
      for (int top = 0; top < area.height; top += tile) {
        for (int left = 0; left < area.width; left += tile) {
          const int cols = std::min(tile, area.width - left);
          const int rows = std::min(tile, area.height - top);
          area.copy(src, staging, cols, left, top, cols, rows);
          for (int row = 0; row < rows; ++row)
            std::copy_n(staging + row * cols, cols, single_buffer.begin() + (area.y + top + row) * width + area.x + left);
        }
      }
    };
    auto present = [&] {
      frames.prepare();
      frames.complete();
      assert(std::equal(expected.begin(), expected.end(), frames.front()));
      assert(single_buffer == expected);
    };
    const auto before = expected;
    for (int y = 0; y < logical_height; y += 11)
      draw(0, y, logical_width, std::min(11, logical_height - y), 1000 + y * logical_width);
    assert(std::equal(before.begin(), before.end(), frames.front()));
    present();
    draw(3, 4, 19, 23, 9000);
    draw(2, 5, 20, 16, 8000);
    // Even source/destination strides exercise the 2 x 2 transpose across
    // multiple cache blocks. Moving one pixel shifts the destination alignment.
    draw(2, 2, 30, 34, 7000);
    draw(3, 3, 30, 34, 6000);
    draw(logical_width - 1, logical_height - 1, 1, 1, 60001);
    present();
  }
}

int main() {
  for (size_t offset : {0, 1, 2}) {
    check_rotations(53, 37, offset, 5);
    check_rotations(64, 48, offset, 4);
  }
}

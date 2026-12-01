#pragma once

#include <cstddef>
#include <cstdint>

#include "panel_config_storage_backend.h"
#include "configuration_buffer.h"
#include "panel_flash_layout.h"

#ifdef USE_ESP32
#include <nvs.h>
#include <esp_partition.h>
#endif

namespace espdesktop::configuration {

// ESP-IDF NVS binding. It uses its own namespace in ESPHome's existing NVS
// partition, so it neither collides with restored text entities nor requires
// a partition-table migration during the compatibility releases.
class EspIdfPanelConfigBlobStorage final : public BlobStorage {
 public:
  // Existing profiles keep their compact NVS backing. Profiles with a large
  // fixed-capacity document can opt into the reserved beginning of the
  // already-deployed card_images partition without changing its layout.
  EspIdfPanelConfigBlobStorage() = default;
  ~EspIdfPanelConfigBlobStorage() override;
  EspIdfPanelConfigBlobStorage(const EspIdfPanelConfigBlobStorage &) = delete;
  EspIdfPanelConfigBlobStorage &operator=(const EspIdfPanelConfigBlobStorage &) = delete;
  bool begin();
  bool begin_read_only_nvs();
  bool begin_card_images_partition(size_t slot_capacity);
  BlobLoadResult load_blob(uint8_t slot, uint8_t *output,
                           size_t capacity) override;
  bool save_blob(uint8_t slot, const uint8_t *data, size_t size) override;
  bool sync() override;
  StoreStatus sync_failure() const override { return sync_failure_; }
  bool supports_range_io() const override;
  bool prepare_range_slot(uint8_t slot, size_t size) override;
  bool read_range(uint8_t slot, size_t offset, uint8_t *output,
                  size_t size) override;
  bool write_range(uint8_t slot, size_t offset, const uint8_t *data,
                   size_t size) override;

private:
  static const char *slot_key(uint8_t slot);

#ifdef USE_ESP32
  static constexpr const char *CARD_IMAGES_PARTITION_LABEL = "card_images";
  static constexpr size_t FLASH_ERASE_SIZE = PANEL_FLASH_SECTOR_BYTES;
  static constexpr size_t PARTITION_SLOT_HEADER_SIZE = PANEL_CONFIG_FLASH_HEADER_BYTES;
  static constexpr uint32_t PARTITION_COMMIT_MARKER = 0x50434647;

  size_t partition_slot_stride() const;
  size_t partition_slot_offset(uint8_t slot) const;
  bool load_partition_blob(uint8_t slot, uint8_t *output, size_t capacity);
  bool save_partition_blob(uint8_t slot, const uint8_t *data, size_t size);
  bool erase_partition_slot(uint8_t slot, size_t size);

  nvs_handle_t handle_{0};
  const esp_partition_t *partition_{nullptr};
  size_t partition_slot_capacity_{0};
  size_t partition_base_{0};
  bool partition_backed_{false};
#endif
  bool ready_{false};
  StoreStatus sync_failure_{StoreStatus::SYNC_FAILED};
};

// Read the newest committed layout, including layouts awaiting migration.
LoadResult read_panel_config_at_boot(
    bool prefer_card_images, size_t flash_slot_capacity, uint8_t *output, size_t output_capacity,
    ConfigurationBuffer::Allocate allocate, ConfigurationBuffer::Release release);

// Copy the newest previously committed layout before the service can import
// legacy text entities. Keep the old copy intact through interrupted upgrades.
StoreStatus migrate_expanded_panel_config(
    ConfigurationStore &destination, uint8_t *scratch, size_t scratch_size,
    ConfigurationBuffer::Allocate allocate, ConfigurationBuffer::Release release);

}  // namespace espdesktop::configuration

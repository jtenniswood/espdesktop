#pragma once

#ifdef USE_ESPDESKTOP_NATIVE_CARD_BUTTONS
#include <new>
#include <string>
#include "esphome/components/button/button.h"

namespace espdesktop::home_assistant {

class NativeCardButton final : public esphome::button::Button {
 public:
  void configure(std::string id, std::string name, uint32_t key) {
    id_ = std::move(id);
    name_storage_ = std::move(name);
    configure_entity_(name_storage_.c_str(), key,
                      id_.empty() ? (1U << esphome::ENTITY_FIELD_INTERNAL_SHIFT) : 0);
  }

  bool assigned() const { return !id_.empty(); }

 protected:
  void press_action() override;

 private:
  std::string id_;
  std::string name_storage_;
};

#ifdef ESPDESKTOP_STATIC_NATIVE_CARD_BUTTONS
struct alignas(NativeCardButton) NativeCardButtonStorage {
  unsigned char bytes[sizeof(NativeCardButton)];
};

extern NativeCardButtonStorage native_card_button_storage[ESPDESKTOP_NATIVE_CARD_BUTTON_CAPACITY];

void initialize_native_card_buttons();

inline NativeCardButton &native_card_button_slot(size_t index) {
  return *std::launder(reinterpret_cast<NativeCardButton *>(native_card_button_storage[index].bytes));
}

inline bool is_native_card_button_slot(const void *entity) {
  const auto start = reinterpret_cast<uintptr_t>(native_card_button_storage);
  const auto address = reinterpret_cast<uintptr_t>(entity);
  return address >= start && address - start < sizeof(native_card_button_storage);
}
#endif

}  // namespace espdesktop::home_assistant
#endif

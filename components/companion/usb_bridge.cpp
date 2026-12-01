#include "esphome/core/defines.h"

#ifdef USE_COMPANION_USB
#include "usb_bridge.h"

#include <algorithm>
#include <cerrno>
#include <cstring>
#include <esp_crc.h>
#include <fcntl.h>
#include <sdkconfig.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <unistd.h>
#ifdef USE_COMPANION_USB_UART
#include "esphome/core/hal.h"
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif
#ifdef USE_COMPANION_USB_JTAG
#include <driver/usb_serial_jtag.h>
#endif

namespace esphome::companion {

bool is_usb_socket(int fd) {
  sockaddr_storage peer{};
  socklen_t length = sizeof(peer);
  if (getpeername(fd, reinterpret_cast<sockaddr *>(&peer), &length) != 0) return false;
  if (peer.ss_family == AF_INET && length >= sizeof(sockaddr_in)) {
    const auto &ipv4 = reinterpret_cast<const sockaddr_in &>(peer);
    return ntohl(ipv4.sin_addr.s_addr) == INADDR_LOOPBACK;
  }
#ifdef CONFIG_LWIP_IPV6
  if (peer.ss_family == AF_INET6 && length >= sizeof(sockaddr_in6)) {
    // A dual-stack listener can report the IPv4 loopback as a mapped address.
    constexpr uint8_t mapped_loopback[16] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 255, 255, 127, 0, 0, 1};
    const auto &ipv6 = reinterpret_cast<const sockaddr_in6 &>(peer);
    return std::memcmp(&ipv6.sin6_addr, mapped_loopback, sizeof(mapped_loopback)) == 0;
  }
#endif
  return false;
}

bool CompanionUSBBridge::setup(uint16_t port) {
  this->port_ = port;
#ifdef USE_COMPANION_USB_UART
  if (this->uart_) {
    // Keep draining the UART while the display loop is busy drawing icons.
    // At 460800 baud, a stalled relay can fill the receive buffer in under half a second.
    return xTaskCreate([](void *context) {
      auto *bridge = static_cast<CompanionUSBBridge *>(context);
      while (true) {
        bridge->forward_(millis());
        vTaskDelay(1);
      }
    }, "companion_uart", 4096, this, 2, nullptr) == pdPASS;
  }
#endif
#ifdef USE_COMPANION_USB_JTAG
  usb_serial_jtag_driver_config_t config{.tx_buffer_size = 4096, .rx_buffer_size = 16384};
  return usb_serial_jtag_driver_install(&config) == ESP_OK;
#else
  return false;
#endif
}

size_t CompanionUSBBridge::read_serial_(uint8_t *data, size_t capacity) {
#ifdef USE_COMPANION_USB_UART
  if (this->uart_) {
    const size_t size = std::min(capacity, this->uart_->available());
    return size != 0 && this->uart_->read_array(data, size) ? size : 0;
  }
#endif
#ifdef USE_COMPANION_USB_JTAG
  return std::max(0, usb_serial_jtag_read_bytes(data, capacity, 0));
#else
  return 0;
#endif
}

size_t CompanionUSBBridge::write_serial_(const uint8_t *data, size_t length) {
#ifdef USE_COMPANION_USB_UART
  if (this->uart_) {
    const size_t size = std::min(length, this->uart_->available_for_write());
    if (size) this->uart_->write_array(data, size);
    return size;
  }
#endif
#ifdef USE_COMPANION_USB_JTAG
  return std::max(0, usb_serial_jtag_write_bytes(data, length, 0));
#else
  return 0;
#endif
}

void CompanionUSBBridge::close_(bool notify_peer) {
  if (this->socket_ >= 0) ::close(this->socket_);
  this->socket_ = -1;
  this->write_size_ = this->write_offset_ = 0;
  this->checked_data_ = false;
  this->next_sequence_ = 0;
  this->pending_ack_.reset();
  if (!notify_peer) this->output_size_ = this->output_offset_ = 0;
  else this->queue_frame_(CLOSE);
}

void CompanionUSBBridge::queue_frame_(Frame kind, const uint8_t *data, size_t length) {
  this->output_size_ = this->output_offset_ = 0;
  this->output_[this->output_size_++] = END;
  this->output_[this->output_size_++] = kind;
  for (size_t i = 0; i < length; i++) {
    const auto byte = data[i];
    if (byte == END || byte == ESC) {
      this->output_[this->output_size_++] = ESC;
      this->output_[this->output_size_++] = byte == END ? 0xdc : 0xdd;
    } else {
      this->output_[this->output_size_++] = byte;
    }
  }
  this->output_[this->output_size_++] = END;
}

void CompanionUSBBridge::receive_frame_(uint16_t port, uint32_t now) {
  const auto kind = this->input_[0];
  if ((kind == OPEN || kind == OPEN_CHECKED) && this->input_size_ == 1) {
    this->close_(false);
    this->socket_ = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (this->socket_ < 0 || fcntl(this->socket_, F_SETFL, O_NONBLOCK) < 0) {
      this->close_(true);
      return;
    }
    sockaddr_in address{};
    address.sin_family = AF_INET;
    address.sin_port = htons(port);
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (::connect(this->socket_, reinterpret_cast<const sockaddr *>(&address), sizeof(address)) < 0 &&
        errno != EINPROGRESS) {
      this->close_(true);
      return;
    }
    this->last_input_ = now;
    this->checked_data_ = kind == OPEN_CHECKED;
    this->queue_frame_(static_cast<Frame>(kind));
  } else if (kind == DATA && !this->checked_data_ && this->socket_ >= 0 &&
             this->input_size_ > 1 && this->input_size_ <= MAX_PAYLOAD + 1) {
    this->last_input_ = now;
    this->data_offset_ = 1;
    this->write_offset_ = 0;
    this->write_size_ = this->input_size_ - 1;
  } else if (kind == DATA_CHECKED && this->checked_data_ && this->socket_ >= 0) {
    this->receive_checked_data_(now);
  } else if (kind == CLOSE && this->input_size_ == 1) {
    this->close_(false);
  }
}

void CompanionUSBBridge::receive_checked_data_(uint32_t now) {
  if (this->input_size_ <= 6) return;
  const size_t crc_offset = this->input_size_ - 4;
  uint32_t crc = 0;
  for (size_t byte = 0; byte < 4; ++byte)
    crc |= uint32_t{this->input_[crc_offset + byte]} << (8 * byte);
  if (esp_crc32_le(0, this->input_.data() + 1, crc_offset - 1) != crc) return;

  const uint8_t sequence = this->input_[1];
  if (sequence == this->next_sequence_) {
    this->data_offset_ = 2;
    this->write_offset_ = 0;
    this->write_size_ = crc_offset - this->data_offset_;
    ++this->next_sequence_;
  } else if (sequence != static_cast<uint8_t>(this->next_sequence_ - 1)) {
    return;
  }
  // If the host missed an ACK, acknowledge the retry without forwarding the
  // encrypted bytes twice. Wait for any new bytes to reach the socket first.
  this->last_input_ = now;
  this->pending_ack_ = sequence;
}

void CompanionUSBBridge::receive_byte_(uint8_t byte, uint16_t port, uint32_t now) {
  if (byte == END) {
    if (this->in_frame_ && !this->escaped_ && this->input_size_ != 0) this->receive_frame_(port, now);
    this->in_frame_ = true;
    this->input_size_ = 0;
    this->escaped_ = false;
    return;
  }
  if (!this->in_frame_) return;
  if (this->escaped_) {
    if (byte != 0xdc && byte != 0xdd) {
      this->in_frame_ = false;
      return;
    }
    byte = byte == 0xdc ? END : ESC;
    this->escaped_ = false;
  } else if (byte == ESC) {
    this->escaped_ = true;
    return;
  }
  if (this->input_size_ == this->input_.size()) {
    this->in_frame_ = false;
    return;
  }
  this->input_[this->input_size_++] = byte;
}

void CompanionUSBBridge::loop(uint32_t now) {
#ifdef USE_COMPANION_USB_UART
  if (this->uart_) return;
#endif
  this->forward_(now);
}

void CompanionUSBBridge::forward_(uint32_t now) {
  // The Mac's WebSocket heartbeat supplies input every 15 seconds. Let the
  // panel recover even when pulling USB prevents the host from sending CLOSE.
  if (this->socket_ >= 0 && now - this->last_input_ >= 40000) this->close_(true);

  for (size_t budget = 0; budget < 4096 && this->write_size_ == 0; budget++) {
    if (this->serial_offset_ == this->serial_size_) {
      this->serial_offset_ = 0;
      this->serial_size_ = this->read_serial_(this->serial_input_.data(), this->serial_input_.size());
      if (this->serial_size_ == 0) break;
    }
    this->receive_byte_(this->serial_input_[this->serial_offset_++], this->port_, now);
  }

  if (this->write_size_ != 0) {
    const auto written = ::send(this->socket_, this->input_.data() + this->data_offset_ + this->write_offset_,
                                this->write_size_ - this->write_offset_, 0);
    if (written > 0) {
      this->write_offset_ += written;
      if (this->write_offset_ == this->write_size_) this->write_offset_ = this->write_size_ = 0;
    } else if (written == 0 || (errno != EAGAIN && errno != EWOULDBLOCK && errno != ENOTCONN && errno != EINPROGRESS)) {
      this->close_(true);
    }
  }

  if (this->pending_ack_ && this->write_size_ == 0 && this->output_size_ == 0) {
    const uint8_t sequence = *this->pending_ack_;
    this->pending_ack_.reset();
    this->queue_frame_(ACK, &sequence, 1);
  } else if (this->socket_ >= 0 && this->output_size_ == 0) {
    const auto size = ::recv(this->socket_, this->socket_input_.data(), this->socket_input_.size(), 0);
    if (size > 0) this->queue_frame_(DATA, this->socket_input_.data(), size);
    else if (size == 0 || (errno != EAGAIN && errno != EWOULDBLOCK && errno != ENOTCONN && errno != EINPROGRESS))
      this->close_(true);
  }

  if (this->output_size_ != 0) {
    this->output_offset_ += this->write_serial_(this->output_.data() + this->output_offset_,
                                               this->output_size_ - this->output_offset_);
    if (this->output_offset_ == this->output_size_) this->output_offset_ = this->output_size_ = 0;
  }
}

}  // namespace esphome::companion
#endif

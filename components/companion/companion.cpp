#include "companion.h"
#include "../espdesktop/screen_lock_state.h"
#include "companion_discovery.h"
#include "../espdesktop/companion_protocol_generated.h"
#include "app_icon_store.h"

#include "esphome/core/application.h"
#include "esphome/core/helpers.h"
#include "esphome/core/log.h"
#include "esphome/components/json/json_util.h"

#include "../espdesktop/companion_controls.h"

#include <esp_random.h>
#include <mbedtls/ctr_drbg.h>
#include <mbedtls/entropy.h>
#include <mbedtls/pk.h>
#include <mbedtls/sha256.h>
#include <mbedtls/x509_crt.h>

#include <algorithm>
#include <cmath>
#include <cstring>
#include <memory>
#include <new>
#include <sys/socket.h>
#include <unistd.h>

namespace esphome::companion {

static const char *const TAG = "companion";
static CompanionService *global_companion_service = nullptr;
static std::mutex app_icon_state_mutex;
static std::vector<std::string> app_icon_requests;
static std::vector<std::string> enabled_app_icons;
static std::vector<std::string> requested_app_icons;
static bool app_icon_catalogue_ready = false;
static bool app_icon_catalogue_provisional = false;
static constexpr uint32_t RETRY_DELAY_MS = 30 * 1000;
static constexpr size_t MAX_WEBSOCKET_FRAME_BYTES = COMPANION_MAXIMUM_TEXT_FRAME_BYTES;
static constexpr size_t MAX_LEGACY_AUTH_FRAME_BYTES = 512;
static constexpr char LEGACY_PROTOCOL_ROUTE[] = "/companion/v*";
static constexpr size_t MAX_APP_ICON_CHUNK_BYTES = COMPANION_APP_ICON_CHUNK_BYTES;
static constexpr uint32_t AUTHENTICATION_TIMEOUT_MS = 15 * 1000;
static constexpr char PAIRING_ALPHABET[] = "ABCDEFGHJKLMNPQRSTUVWXYZ";

static bool safe_field(const std::string &value, size_t limit) {
  if (value.empty() || value.size() > limit) return false;
  return std::all_of(value.begin(), value.end(), [](unsigned char byte) {
    return byte >= 0x20 && byte <= 0x7e && byte != '|' && byte != ',';
  });
}

static bool safe_application_id(const std::string &value) {
  return !value.empty() && value.size() <= APP_ICON_MAX_APPLICATION_ID_BYTES &&
      std::all_of(value.begin(), value.end(), [](unsigned char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') ||
               (c >= '0' && c <= '9') || c == '.' || c == '_' || c == '-';
      });
}

static bool app_icon_is_referenced(const std::string &application_id) {
  std::lock_guard<std::mutex> lock(app_icon_state_mutex);
  return std::find(app_icon_requests.begin(), app_icon_requests.end(), application_id) != app_icon_requests.end();
}

static bool safe_utf8_field(const std::string &value, size_t limit) {
  if (value.empty() || value.size() > limit) return false;
  return std::all_of(value.begin(), value.end(), [](unsigned char byte) {
    return byte >= 0x20 && byte != '|' && byte != ',';
  });
}

static std::string hex(const uint8_t *value, size_t length) {
  static constexpr char digits[] = "0123456789abcdef";
  std::string result;
  result.reserve(length * 2);
  for (size_t i = 0; i < length; i++) {
    result.push_back(digits[value[i] >> 4]);
    result.push_back(digits[value[i] & 15]);
  }
  return result;
}

static bool constant_time_equal(const std::string &left, const std::string &right) {
  if (left.size() != right.size()) return false;
  unsigned char different = 0;
  for (size_t i = 0; i < left.size(); i++) different |= left[i] ^ right[i];
  return different == 0;
}

static bool parse_hex_sha256(const std::string &value, std::array<uint8_t, 32> &result) {
  if (value.size() != 64) return false;
  auto nibble = [](char byte) -> int {
    if (byte >= '0' && byte <= '9') return byte - '0';
    if (byte >= 'a' && byte <= 'f') return byte - 'a' + 10;
    if (byte >= 'A' && byte <= 'F') return byte - 'A' + 10;
    return -1;
  };
  for (size_t i = 0; i < result.size(); i++) {
    const int high = nibble(value[i * 2]);
    const int low = nibble(value[i * 2 + 1]);
    if (high < 0 || low < 0) return false;
    result[i] = static_cast<uint8_t>((high << 4) | low);
  }
  return true;
}

static bool parse_hex_id(const std::string &value,
                         std::array<uint8_t, COMPANION_CREDENTIAL_ID_SIZE> &result) {
  if (value.size() != COMPANION_CREDENTIAL_ID_SIZE * 2) return false;
  const auto nibble = [](char byte) -> int {
    if (byte >= '0' && byte <= '9') return byte - '0';
    if (byte >= 'a' && byte <= 'f') return byte - 'a' + 10;
    if (byte >= 'A' && byte <= 'F') return byte - 'A' + 10;
    return -1;
  };
  for (size_t i = 0; i < result.size(); i++) {
    const int high = nibble(value[i * 2]);
    const int low = nibble(value[i * 2 + 1]);
    if (high < 0 || low < 0) return false;
    result[i] = static_cast<uint8_t>((high << 4) | low);
  }
  return true;
}

void CompanionService::setup() {
  global_companion_service = this;
  this->preferences_ = global_preferences->make_preference<CompanionIdentityPreference>(fnv1a_hash("companion_identity"));
  this->preferences_.load(&this->identity_);
  if (!this->ensure_identity_()) {
    ESP_LOGE(TAG, "Could not create the panel TLS identity");
    this->mark_failed();
    return;
  }
  this->sequence_preferences_ =
      global_preferences->make_preference<uint32_t>(fnv1a_hash("companion_auth_sequence"));
  if (!this->sequence_preferences_.load(&this->last_sequence_))
    this->last_sequence_ = 0;
  this->credentials_preferences_ = global_preferences->make_preference<CompanionCredentialsPreference>(
      fnv1a_hash("companion_credentials_v1"));
  const bool loaded_credentials =
      this->credentials_preferences_.load(&this->credentials_) && this->credentials_.valid();
  if (!loaded_credentials)
    this->credentials_.clear();
  if (this->credentials_.count == 0 && this->identity_.paired) {
    uint8_t id[COMPANION_CREDENTIAL_ID_SIZE]{};
    esp_fill_random(id, sizeof(id));
    if (this->credentials_.add(this->identity_.credential, id, "Computer") < 0 ||
        !this->credentials_preferences_.save(&this->credentials_)) {
      ESP_LOGE(TAG, "Could not migrate the Companion credential");
      this->credentials_.clear();
    }
  }
  if (this->credentials_.count > 0) {
    this->sync_legacy_identity_locked_(0);
  } else {
    this->identity_.paired = 0;
    this->last_sequence_ = 0;
    std::fill(std::begin(this->identity_.credential), std::end(this->identity_.credential), 0);
  }
  this->client_identities_preferences_ =
      global_preferences->make_preference<CompanionClientIdentitiesPreference>(
          fnv1a_hash("companion_client_identities"));
  if (!this->client_identities_preferences_.load(&this->client_identities_) ||
      !this->client_identities_.valid())
    this->client_identities_ = {};
  this->pairing_code_preferences_ =
      // A separate key lets older firmware keep its original code format after a downgrade.
      global_preferences->make_preference<PairingCode>(fnv1a_hash("companion_pairing_code_v2"));
  PairingCode saved_code{};
  if (this->credentials_.count == 0 && this->pairing_code_preferences_.load(&saved_code)) {
    this->pairing_code_.assign(saved_code.begin(), saved_code.end());
  }
  this->focus_targets_preferences_ = global_preferences->make_preference<CompanionFocusTargetsPreference>(
      fnv1a_hash("companion_focus_targets"));
  this->restore_focus_targets_();
  if (this->credentials_.count > 0)
    companion_set_primary_computer(this->computer_id_for_credential_locked_(0));
  this->bind_runtime_(companion_primary_computer());
  companion_focus_registrations_changed_handler() = [this] {
    this->save_focus_targets_();
    this->publish_focus_targets_all_();
  };
  companion_begin_pairing_handler() = [this] { this->begin_pairing(); };
  companion_reset_pairing_handler() = [this] { return this->reset_and_begin_pairing(); };
  companion_revoke_computer_handler() = [this](const std::string &computer_id) {
    return this->revoke_credential(computer_id);
  };
  companion_request_pairing_display_handler() = [this] {
    this->defer("show-pairing-code", [] {
      if (auto handler = companion_show_pairing_code_handler()) handler();
    });
  };
  companion_clear_app_icon_cache_handler() = [] { return clear_companion_app_icon_cache(); };
  register_companion_pairing_provider([this] {
    std::lock_guard<std::mutex> lock(this->pairing_mutex_);
    const bool pairing_active = this->pairing_active_locked_();
    std::vector<CompanionPairedComputer> computers;
    computers.reserve(this->credentials_.count);
    for (size_t index = 0; index < this->credentials_.count; index++) {
      const auto &entry = this->credentials_.entries[index];
      computers.push_back({hex(entry.id.data(), entry.id.size()), entry.name.data(),
                           this->session_.connected(index)});
    }
    return CompanionPairingSnapshot{
      true,
      pairing_active,
      this->credentials_.count > 0,
      !computers.empty() && std::any_of(computers.begin(), computers.end(),
                                        [](const auto &computer) { return computer.connected; }),
      this->port_,
      companion_runtime_registry().primary().system_metrics_generation(),
      pairing_active ? this->pairing_code_ : "",
      App.get_name() + ".local",
      this->credentials_.count < COMPANION_MAX_CREDENTIALS,
      std::move(computers),
      this->windows_companion_.load(),
    };
  });
  register_companion_actions_endpoint();
  if (!this->start_server_()) {
    this->mark_failed();
    return;
  }
#ifdef USE_COMPANION_USB
  if (this->usb_bridge_ && !this->usb_bridge_->setup(this->port_)) {
    this->usb_bridge_.reset();
    ESP_LOGE(TAG, "Could not start Companion USB serial");
  }
#endif
  // ESPHome owns mDNS initialization and network-interface lifecycle. It starts
  // later than Companion, so retry registration until that shared responder is ready.
  this->set_interval("discovery", 5000, [this] { this->advertise_discovery_(); });
}

void CompanionService::on_shutdown() {
  if (!this->server_) return;

  // Join the HTTPS task while EspDesktopApp still owns the Companion runtime.
  // Closing an authenticated session calls back into that runtime.
  const esp_err_t result = httpd_ssl_stop(this->server_);
  if (result != ESP_OK) {
    ESP_LOGW(TAG, "Could not stop Companion HTTPS server: %s", esp_err_to_name(result));
    return;
  }
  this->server_ = nullptr;
  this->server_task_.store(nullptr);
}

std::string CompanionService::computer_id_for_credential_locked_(size_t index) const {
  if (index >= this->credentials_.count) return {};
  const auto &entry = this->credentials_.entries[index];
  return hex(entry.id.data(), entry.id.size());
}

int CompanionService::credential_index_for_socket_(int socket_fd) const {
  return this->session_.credential_index(socket_fd);
}

std::string CompanionService::computer_id_for_socket_(int socket_fd) const {
  const int index = this->session_.credential_index(socket_fd);
  if (index < 0) return {};
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  return this->computer_id_for_credential_locked_(static_cast<size_t>(index));
}

int CompanionService::socket_for_computer_(const std::string &computer_id) {
  std::string target = computer_id;
  if (target.empty()) target = companion_primary_computer();
  if (target.empty()) return this->session_.authenticated_socket();
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  for (size_t index = 0; index < this->credentials_.count; index++) {
    if (this->computer_id_for_credential_locked_(index) == target)
      return this->session_.authenticated_socket(index);
  }
  return -1;
}

void CompanionService::forget_computer_epoch_(const std::string &computer_id) {
  std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
  for (auto &entry : this->computer_epochs_)
    if (entry.id == computer_id) entry = {};
}

uint32_t CompanionService::next_computer_epoch_(const std::string &computer_id) {
  std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
  for (auto &entry : this->computer_epochs_) {
    if (entry.id == computer_id) return ++entry.epoch;
  }
  for (auto &entry : this->computer_epochs_) {
    if (entry.id.empty()) {
      entry.id = computer_id;
      entry.epoch = 1;
      return entry.epoch;
    }
  }
  this->computer_epochs_[0] = {computer_id, this->computer_epochs_[0].epoch + 1};
  return this->computer_epochs_[0].epoch;
}

bool CompanionService::computer_epoch_current_(const std::string &computer_id,
                                               uint32_t epoch) const {
  std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
  for (const auto &entry : this->computer_epochs_)
    if (entry.id == computer_id) return entry.epoch == epoch;
  return false;
}

void CompanionService::bind_runtime_(const std::string &computer_id) {
  auto &runtime = companion_runtime_create(computer_id);
  // The primary runtime resolves an empty ID at call time, so its senders keep
  // working when the first computer is paired after boot or the primary moves.
  const std::string target =
      computer_id.empty() || computer_id == companion_primary_computer() ? std::string() : computer_id;
  if (runtime.action_sender && runtime.sender_target == target) return;
  runtime.sender_target = target;
  runtime.action_sender = [this, target](const std::string &action, const std::string &request,
                                         const std::string &folder_open_behavior,
                                         const std::string &shortcut_app_id) {
    return this->invoke_(target, action, request, folder_open_behavior, shortcut_app_id);
  };
  runtime.url_sender = [this, target](const std::string &url, const std::string &request,
                                      bool new_window) {
    return this->invoke_url_(target, url, request, new_window);
  };
  runtime.value_sender = [this, target](const std::string &control, int value,
                                        const std::string &request) {
    return this->invoke_value_(target, control, value, request);
  };
  runtime.shortcut_catalogue_sender =
      [this, target](uint32_t request_id, const std::string &app_id, uint32_t page) {
        const int socket_fd = this->socket_for_computer_(target);
        if (socket_fd < 0) return false;
        return this->send_(socket_fd, json::build_json([&](JsonObject root) {
          root["type"] = "shortcut.catalogue.request";
          root["protocol"] = COMPANION_PROTOCOL_VERSION;
          root["requestId"] = request_id;
          root["appId"] = app_id;
          root["page"] = page;
        }));
      };
}

CompanionService::SessionRuntime *CompanionService::session_for_socket_(int socket_fd) {
  return const_cast<SessionRuntime *>(
      static_cast<const CompanionService *>(this)->session_for_socket_(socket_fd));
}

const CompanionService::SessionRuntime *CompanionService::session_for_socket_(
    int socket_fd) const {
  for (const auto &session : this->session_runtimes_)
    if (session.socket == socket_fd && session.socket >= 0) return &session;
  return nullptr;
}

CompanionService::SessionRuntime *CompanionService::session_for_credential_(
    size_t credential_index) {
  for (auto &session : this->session_runtimes_)
    if (session.socket >= 0 && static_cast<size_t>(session.credential_index) == credential_index)
      return &session;
  return nullptr;
}

void CompanionService::clear_session_(SessionRuntime &session, bool keep_socket) {
  const auto index = static_cast<size_t>(&session - this->session_runtimes_.data());
  if (index < this->icon_enabled_snapshots_.size())
    this->icon_enabled_snapshots_[index].clear();
  session.reset(keep_socket);
}

CompanionService::SessionRuntime *CompanionService::attach_session_(
    int socket_fd, size_t credential_index, const std::string &computer_id) {
  std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
  // A reconnecting computer may still have its previous entry until the old
  // socket's close callback runs. Reuse that slot instead of taking another.
  for (auto &session : this->session_runtimes_) {
    // Computers without an ID come from legacy pairings, where the credential
    // index is the only way to tell them apart.
    const bool same_computer = computer_id.empty()
        ? static_cast<size_t>(session.credential_index) == credential_index
        : session.computer_id == computer_id;
    if (session.socket >= 0 && session.socket != socket_fd && same_computer)
      this->clear_session_(session);
  }
  for (auto &session : this->session_runtimes_) {
    if (session.socket == socket_fd) {
      this->clear_session_(session, true);
      session.credential_index = static_cast<int>(credential_index);
      session.computer_id = computer_id;
      return &session;
    }
  }
  for (auto &session : this->session_runtimes_) {
    if (session.socket < 0) {
      this->clear_session_(session, true);
      session.socket = socket_fd;
      session.credential_index = static_cast<int>(credential_index);
      session.computer_id = computer_id;
      return &session;
    }
  }
  return nullptr;
}

void CompanionService::loop() {
  companion_expire_action_results(millis());
  const uint32_t now = millis();
#ifdef USE_COMPANION_USB
  if (this->usb_bridge_) {
    this->usb_bridge_->loop(now);
    this->usb_editor_.update_wifi();
  }
#endif
  const uint32_t authentication_deadline = this->authentication_expires_at_.load();
  if (authentication_deadline != 0 &&
      static_cast<int32_t>(millis() - authentication_deadline) >= 0 &&
      !this->authentication_expiry_queued_.exchange(true)) {
    if (!this->server_ || httpd_queue_work(this->server_, &CompanionService::authentication_expiry_work_, this) != ESP_OK)
      this->authentication_expiry_queued_.store(false);
  }
}

void CompanionService::advertise_discovery_() {
  if (this->discovery_advertised_ || !this->server_) return;
  uint8_t digest[32]{};
  if (mbedtls_sha256(this->identity_.certificate, this->identity_.certificate_len, digest, 0) != 0) return;
  const std::string fingerprint = hex(digest, sizeof(digest));
  const std::string name = App.get_friendly_name().empty() ? App.get_name() : App.get_friendly_name();
  // This adds to the existing responder; never call mdns_init/free or replace
  // ESPHome's hostname, HTTP, or native API announcements.
  if (register_discovery(this->port_, name, fingerprint) == ESP_OK) {
    this->discovery_advertised_ = true;
    this->cancel_interval("discovery");
  }
}

void CompanionService::dump_config() {
  uint8_t fingerprint[32]{};
  mbedtls_sha256(this->identity_.certificate, this->identity_.certificate_len, fingerprint, 0);
  ESP_LOGCONFIG(TAG, "Companion:\n  Secure WebSocket port: %u\n  Device certificate: %s\n  Paired computers: %u",
                this->port_, hex(fingerprint, sizeof(fingerprint)).c_str(),
                static_cast<unsigned>(this->credentials_.count));
}

bool CompanionService::ensure_identity_() {
  if (this->identity_.version == 1 && this->identity_.certificate_len &&
      this->identity_.private_key_len) {
    // A paired Mac pins the existing certificate fingerprint.
    if (this->identity_.paired) return true;
    mbedtls_x509_crt saved_certificate;
    mbedtls_x509_crt_init(&saved_certificate);
    const bool parsed = this->identity_.certificate_len <= sizeof(this->identity_.certificate) &&
        mbedtls_x509_crt_parse_der(&saved_certificate, this->identity_.certificate,
                                 this->identity_.certificate_len) == 0;
    const auto &serial = saved_certificate.serial;
    const bool canonical_serial = parsed && serial.len > 0 && (serial.p[0] & 0x80) == 0 &&
        (serial.p[0] != 0 || (serial.len > 1 && (serial.p[1] & 0x80) != 0));
    mbedtls_x509_crt_free(&saved_certificate);
    if (canonical_serial) return true;
  }

  mbedtls_entropy_context entropy;
  mbedtls_ctr_drbg_context drbg;
  mbedtls_pk_context key;
  mbedtls_x509write_cert certificate;
  mbedtls_entropy_init(&entropy);
  mbedtls_ctr_drbg_init(&drbg);
  mbedtls_pk_init(&key);
  mbedtls_x509write_crt_init(&certificate);
  unsigned char personalization[] = "espdesktop-companion";
  bool success = false;
  do {
    if (mbedtls_ctr_drbg_seed(&drbg, mbedtls_entropy_func, &entropy,
                              personalization, sizeof(personalization)) != 0) break;
    if (mbedtls_pk_setup(&key, mbedtls_pk_info_from_type(MBEDTLS_PK_ECKEY)) != 0) break;
    if (mbedtls_ecp_gen_key(MBEDTLS_ECP_DP_SECP256R1, mbedtls_pk_ec(key), mbedtls_ctr_drbg_random, &drbg) != 0) break;
    mbedtls_x509write_crt_set_version(&certificate, MBEDTLS_X509_CRT_VERSION_3);
    mbedtls_x509write_crt_set_md_alg(&certificate, MBEDTLS_MD_SHA256);
    mbedtls_x509write_crt_set_subject_key(&certificate, &key);
    mbedtls_x509write_crt_set_issuer_key(&certificate, &key);
    if (mbedtls_x509write_crt_set_subject_name(&certificate, "CN=EspDesktop") != 0) break;
    if (mbedtls_x509write_crt_set_issuer_name(&certificate, "CN=EspDesktop") != 0) break;
    unsigned char serial[16];
    esp_fill_random(serial, sizeof(serial));
    // Keep the DER INTEGER positive and prevent redundant leading zero bytes.
    serial[0] = (serial[0] & 0x3f) | 0x40;
    if (mbedtls_x509write_crt_set_serial_raw(&certificate, serial, sizeof(serial)) != 0) break;
    if (mbedtls_x509write_crt_set_validity(&certificate, "20260101000000", "20360101000000") != 0) break;
    if (mbedtls_x509write_crt_set_basic_constraints(&certificate, 0, -1) != 0) break;
    if (mbedtls_x509write_crt_set_key_usage(&certificate, MBEDTLS_X509_KU_DIGITAL_SIGNATURE | MBEDTLS_X509_KU_KEY_ENCIPHERMENT) != 0) break;

    std::array<uint8_t, 1024> certificate_buffer{};
    const int certificate_length = mbedtls_x509write_crt_der(&certificate, certificate_buffer.data(), certificate_buffer.size(),
                                                               mbedtls_ctr_drbg_random, &drbg);
    if (certificate_length <= 0 || certificate_length > static_cast<int>(sizeof(this->identity_.certificate))) break;
    std::array<uint8_t, 384> key_buffer{};
    const int key_length = mbedtls_pk_write_key_der(&key, key_buffer.data(), key_buffer.size());
    if (key_length <= 0 || key_length > static_cast<int>(sizeof(this->identity_.private_key))) break;
    this->identity_ = {};
    this->identity_.version = 1;
    this->identity_.certificate_len = certificate_length;
    this->identity_.private_key_len = key_length;
    std::memcpy(this->identity_.certificate, certificate_buffer.data() + certificate_buffer.size() - certificate_length, certificate_length);
    std::memcpy(this->identity_.private_key, key_buffer.data() + key_buffer.size() - key_length, key_length);
    success = this->preferences_.save(&this->identity_);
  } while (false);
  mbedtls_x509write_crt_free(&certificate);
  mbedtls_pk_free(&key);
  mbedtls_ctr_drbg_free(&drbg);
  mbedtls_entropy_free(&entropy);
  return success;
}

bool CompanionService::start_server_() {
  httpd_ssl_config_t config = HTTPD_SSL_CONFIG_DEFAULT();
  // One socket for each concurrently connected computer, plus pairing attempts.
  config.httpd.max_open_sockets = COMPANION_MAX_CONCURRENT_SESSIONS + 2;
  // Detect a Mac that disappears without closing its WebSocket (power or
  // network loss), so connection-driven screensavers can still activate.
  config.httpd.keep_alive_enable = true;
  config.httpd.keep_alive_idle = 5;
  config.httpd.keep_alive_interval = 5;
  config.httpd.keep_alive_count = 3;
  // Never evict an authenticated Companion session just to admit an
  // unauthenticated socket. Excess connections are rejected instead.
  config.httpd.lru_purge_enable = false;
  // The main web UI owns ESP-IDF's default HTTPD control port. Each HTTPD
  // instance needs a distinct internal control socket even when its public
  // listener uses a different port.
  config.httpd.ctrl_port += 1;
  config.httpd.close_fn = &CompanionService::session_close_;
  config.httpd.uri_match_fn = [](const char *route, const char *uri, size_t len) {
    const std::string_view path(uri, len);
    return std::strcmp(route, LEGACY_PROTOCOL_ROUTE) == 0
        ? legacy_protocol_for_path(path, COMPANION_PROTOCOL_VERSION) != 0
        : path == route;
  };
  config.port_secure = this->port_;
  config.servercert = this->identity_.certificate;
  config.servercert_len = this->identity_.certificate_len;
  config.prvtkey_pem = this->identity_.private_key;
  config.prvtkey_len = this->identity_.private_key_len;
  if (httpd_ssl_start(&this->server_, &config) != ESP_OK) return false;
  const httpd_uri_t websocket = {
      .uri = COMPANION_PROTOCOL_PATH, .method = HTTP_GET, .handler = &CompanionService::websocket_handler_, .user_ctx = this,
      .is_websocket = true, .handle_ws_control_frames = false, .ws_post_handshake_cb = &CompanionService::websocket_opened_};
  if (httpd_register_uri_handler(this->server_, &websocket) != ESP_OK) return false;
  const httpd_uri_t legacy_websocket = {
      .uri = LEGACY_PROTOCOL_ROUTE, .method = HTTP_GET, .handler = &CompanionService::legacy_websocket_handler_,
      .user_ctx = this, .is_websocket = true, .handle_ws_control_frames = false,
      .ws_post_handshake_cb = &CompanionService::websocket_opened_};
  if (httpd_register_uri_handler(this->server_, &legacy_websocket) != ESP_OK) return false;
#ifdef USE_COMPANION_USB
  const httpd_uri_t usb_pairing = {
    .uri = "/companion/usb-pairing", .method = HTTP_POST,
    .handler = [](httpd_req_t *request) -> esp_err_t {
      if (!is_usb_socket(httpd_req_to_sockfd(request)))
        return httpd_resp_send_err(request, HTTPD_404_NOT_FOUND, "Not found");
      if (request->content_len != 0)
        return httpd_resp_send_err(request, HTTPD_400_BAD_REQUEST, "Expected an empty request");
      const auto &runtime = companion_runtime_service();
      const auto snapshot = companion_pairing_status(true,
          [&] { return runtime.pairing_provider ? runtime.pairing_provider() : CompanionPairingSnapshot{}; },
          [&] { if (runtime.begin_pairing) runtime.begin_pairing(); });
      if (companion_pairing_can_show_on_display(*snapshot) && runtime.request_pairing_display)
        runtime.request_pairing_display();
      // The touchscreen provides the code and confirms any reset.
      const auto response = json::build_json([&](JsonObject object) {
        object["available"] = snapshot->available;
        object["active"] = snapshot->active;
        object["paired"] = snapshot->paired;
        object["code_length"] = COMPANION_PAIRING_CODE_LENGTH;
      });
      httpd_resp_set_type(request, "application/json");
      httpd_resp_set_hdr(request, "Cache-Control", "no-store");
      return httpd_resp_send(request, response.c_str(), response.size());
    },
  };
  if (httpd_register_uri_handler(this->server_, &usb_pairing) != ESP_OK) return false;
#endif
  uint8_t digest[32]{};
  return mbedtls_sha256(this->identity_.certificate, this->identity_.certificate_len, digest, 0) == 0 &&
      this->home_assistant_.start(
          [this](std::function<void()> callback) { this->defer(std::move(callback)); },
          this->server_, hex(digest, sizeof(digest)));
}

void CompanionService::session_close_(httpd_handle_t server, int socket_fd) {
  (void) server;
  if (global_companion_service) {
    global_companion_service->forget_unauthenticated_socket_(socket_fd);
    // The per-socket session entry still knows the computer even when the
    // credential was just revoked or its socket replaced.
    global_companion_service->set_computer_connected_(std::string(), false, socket_fd);
  }
  shutdown(socket_fd, SHUT_RD);
  close(socket_fd);
}

void CompanionService::authentication_expiry_work_(void *context) {
  auto *service = static_cast<CompanionService *>(context);
  if (!service) return;
  service->authentication_expiry_queued_.store(false);
  const uint32_t now = millis();
  for (auto &session : service->unauthenticated_sessions_) {
    if (session.socket < 0 || static_cast<int32_t>(now - session.expires_at) < 0) continue;
    const int socket_fd = session.socket;
    session = {};
    session.socket = -1;
    httpd_sess_trigger_close(service->server_, socket_fd);
  }
  service->update_authentication_deadline_();
}

esp_err_t CompanionService::websocket_handler_(httpd_req_t *request) {
  auto *service = static_cast<CompanionService *>(request->user_ctx);
  return service ? service->handle_websocket_(request) : ESP_FAIL;
}

esp_err_t CompanionService::legacy_websocket_handler_(httpd_req_t *request) {
  auto *service = static_cast<CompanionService *>(request->user_ctx);
  return service ? service->handle_websocket_(request, true) : ESP_FAIL;
}

esp_err_t CompanionService::websocket_opened_(httpd_req_t *request) {
  auto *service = static_cast<CompanionService *>(request->user_ctx);
  if (!service) return ESP_FAIL;
  service->server_task_.store(xTaskGetCurrentTaskHandle());
  const std::string_view uri(request->uri);
  const int legacy_protocol = legacy_protocol_for_path(uri.substr(0, uri.find('?')), COMPANION_PROTOCOL_VERSION);
  const int socket_fd = httpd_req_to_sockfd(request);
  // ESP-IDF calls the route handler for frames and the post-handshake hook
  // for upgrades, where the original URI is still available.
  service->track_unauthenticated_socket_(socket_fd, legacy_protocol);
  return service->send_(socket_fd, "{\"type\":\"hello\",\"protocol\":" +
      std::to_string(legacy_protocol != 0 ? legacy_protocol : COMPANION_PROTOCOL_VERSION) + "}") ? ESP_OK : ESP_FAIL;
}

esp_err_t CompanionService::handle_websocket_(httpd_req_t *request, bool legacy) {
  if (request->method == HTTP_GET) {
    httpd_resp_send_err(request, HTTPD_400_BAD_REQUEST, "Expected a WebSocket upgrade");
    return ESP_FAIL;
  }
  const int socket_fd = httpd_req_to_sockfd(request);
  httpd_ws_frame_t frame{};
  if (httpd_ws_recv_frame(request, &frame, 0) != ESP_OK) return ESP_FAIL;
  const size_t max_frame_bytes = legacy ? MAX_LEGACY_AUTH_FRAME_BYTES
      : (frame.type == HTTPD_WS_TYPE_BINARY ? MAX_APP_ICON_CHUNK_BYTES + 12 : MAX_WEBSOCKET_FRAME_BYTES);
  if (frame.len > max_frame_bytes) {
    ESP_LOGW(TAG, "Rejected oversized Companion frame (%u bytes)", static_cast<unsigned>(frame.len));
    return ESP_FAIL;
  }
  std::vector<uint8_t> payload(frame.len + 1, 0);
  frame.payload = payload.data();
  if (httpd_ws_recv_frame(request, &frame, frame.len) != ESP_OK) return ESP_FAIL;
  if (frame.type == HTTPD_WS_TYPE_CLOSE) {
    this->set_computer_connected_(std::string(), false, socket_fd);
    return ESP_OK;
  }
  if (legacy) {
    if (frame.type == HTTPD_WS_TYPE_TEXT)
      this->handle_legacy_message_(socket_fd, reinterpret_cast<const char *>(payload.data()));
    this->expire_unauthenticated_socket_(socket_fd);
    return ESP_OK;
  }
  if (frame.type == HTTPD_WS_TYPE_BINARY) {
    if (this->session_.credential_index(socket_fd) < 0) {
      this->send_(socket_fd, "{\"type\":\"error\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"authenticate_first\"}");
      this->expire_unauthenticated_socket_(socket_fd);
      return ESP_OK;
    }
    this->handle_binary_(socket_fd, payload.data(), frame.len);
    return ESP_OK;
  }
  if (frame.type != HTTPD_WS_TYPE_TEXT) return ESP_OK;
  this->handle_message_(socket_fd, reinterpret_cast<const char *>(payload.data()));
  return ESP_OK;
}

void CompanionService::handle_legacy_message_(int socket_fd, const char *message) {
  const auto session = std::find_if(this->unauthenticated_sessions_.begin(), this->unauthenticated_sessions_.end(),
                                    [socket_fd](const auto &entry) { return entry.socket == socket_fd; });
  if (session == this->unauthenticated_sessions_.end() || session->legacy_protocol == 0) return;
  const int protocol = session->legacy_protocol;
  json::parse_json(message, [this, socket_fd, protocol](JsonObject root) -> bool {
    using companion_protocol::number_valid;
    if (!number_valid(root["protocol"], protocol, protocol, true) ||
        std::string_view(root["type"] | "") != "auth.request" ||
        !number_valid(root["sequence"], 1, UINT32_MAX, true)) return false;
    uint32_t last_sequence = 0;
    std::unique_lock<std::mutex> pairing_lock(this->pairing_mutex_);
    const auto result = this->authenticate_locked_(std::string(), root["sequence"].as<uint32_t>(), root["nonce"] | "",
        root["signature"] | "", last_sequence, /*record_sequence=*/false);
    pairing_lock.unlock();
    const std::string error = "{\"type\":\"error\",\"protocol\":" + std::to_string(protocol);
    if (result == AuthenticationResult::STALE_SEQUENCE) {
      this->send_(socket_fd, error + ",\"code\":\"authentication_sequence\",\"lastSequence\":" +
          std::to_string(last_sequence) + "}");
    } else if (result == AuthenticationResult::AUTHENTICATED) {
      this->send_(socket_fd, error + ",\"code\":\"mac_update_required\"}");
    } else {
      return false;
    }
    return true;
  });
}

CompanionService::AuthenticationResult CompanionService::authenticate_locked_(
    const std::string &computer_id, uint32_t sequence, const std::string &nonce,
    const std::string &signature, uint32_t &last_sequence, bool record_sequence,
    size_t *credential_index) {
  if (credential_index != nullptr) *credential_index = 0;
  if (this->credentials_.count == 0 || sequence == 0 || !safe_field(nonce, 96) || signature.size() != 64)
    return AuthenticationResult::FAILED;
  // Sign a stable protocol-v3 authentication payload. The sequence is strictly
  // increasing, so a captured authenticated frame cannot be replayed.
  const std::string signed_message = "auth.request|" + std::to_string(sequence) + "|" + nonce;
  uint8_t digest[32]{};
  const auto matches = [&](size_t index) {
    const auto &entry = this->credentials_.entries[index];
    mbedtls_md_hmac(mbedtls_md_info_from_type(MBEDTLS_MD_SHA256), entry.key.data(), entry.key.size(),
                    reinterpret_cast<const unsigned char *>(signed_message.data()), signed_message.size(), digest);
    return constant_time_equal(hex(digest, sizeof(digest)), signature);
  };
  const auto finish = [&](size_t index) -> AuthenticationResult {
    last_sequence = this->credentials_.entries[index].sequence;
    if (sequence <= last_sequence) return AuthenticationResult::STALE_SEQUENCE;
    // A compatibility check proves possession of the pairing without starting
    // a session or changing the counter that the updated app will use.
    if (!record_sequence) {
      if (!this->session_.connected()) companion_runtime_service().set_mac_update_required(true);
      if (credential_index != nullptr) *credential_index = index;
      return AuthenticationResult::AUTHENTICATED;
    }
    auto updated = this->credentials_;
    updated.entries[index].sequence = sequence;
    if (!this->credentials_preferences_.save(&updated)) {
      ESP_LOGE(TAG, "Could not persist the Companion authentication sequence");
      return AuthenticationResult::STORAGE_FAILED;
    }
    this->credentials_ = updated;
    if (index == 0) {
      this->last_sequence_ = sequence;
      if (!this->sequence_preferences_.save(&this->last_sequence_))
        ESP_LOGW(TAG, "Could not write the legacy Companion sequence");
    }
    last_sequence = sequence;
    if (credential_index != nullptr) *credential_index = index;
    return AuthenticationResult::AUTHENTICATED;
  };
  if (!computer_id.empty()) {
    std::array<uint8_t, COMPANION_CREDENTIAL_ID_SIZE> id{};
    if (!parse_hex_id(computer_id, id)) return AuthenticationResult::FAILED;
    const int index = this->credentials_.find_id(id.data());
    if (index < 0 || !matches(static_cast<size_t>(index))) return AuthenticationResult::FAILED;
    return finish(static_cast<size_t>(index));
  }
  for (size_t index = 0; index < this->credentials_.count; index++) {
    if (matches(index)) return finish(index);
  }
  return AuthenticationResult::FAILED;
}

void CompanionService::defer_session_(int socket_fd, std::function<void()> callback,
                                      const char *label) {
  const int credential = this->session_.credential_index(socket_fd);
  const uint32_t generation =
      credential >= 0 ? this->session_.generation(static_cast<size_t>(credential)) : 0;
  const uint32_t queued_at = millis();
  this->defer([this, credential, generation, queued_at, label,
               callback = std::move(callback)]() {
    if (credential < 0 || !this->session_.current(static_cast<size_t>(credential), generation))
      return;
    const uint32_t started = millis();
    callback();
    const uint32_t finished = millis();
    if (started - queued_at > 100 || finished - started > 40)
      ESP_LOGD(TAG, "Deferred %s waited=%u ran=%u ms at=%u", label,
               unsigned(started - queued_at), unsigned(finished - started), unsigned(finished));
  });
}

void CompanionService::handle_message_(int socket_fd, const std::string &message) {
  if (message.empty() || message.front() != '{') {
    this->send_(socket_fd, "{\"type\":\"error\",\"protocol\":" +
        std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"json_required\"}");
    this->expire_unauthenticated_socket_(socket_fd);
    return;
  }
  this->handle_json_(socket_fd, message);
}

void CompanionService::handle_json_(int socket_fd, const std::string &message) {
  bool parsed = json::parse_json(message, [this, socket_fd](JsonObject root) -> bool {
    const auto state = this->session_.credential_index(socket_fd) >= 0
      ? companion_protocol::SessionState::CONNECTED
      : (std::string(root["type"] | "") == "pair.request" && this->pairing_active()
        ? companion_protocol::SessionState::PAIRING : companion_protocol::SessionState::AUTHENTICATING);
    const auto decoded = companion_protocol::decode(root, companion_protocol::Direction::MAC_TO_PANEL, state);
    if (!decoded) return false;
    auto send_error = [this, socket_fd](const char *code, uint32_t last_sequence = 0) {
      std::string response = "{\"type\":\"error\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"" + code + "\"";
      if (last_sequence != 0) response += ",\"lastSequence\":" + std::to_string(last_sequence);
      this->send_(socket_fd, response + "}");
    };

    if (const auto *payload = std::get_if<companion_protocol::AuthRequest>(&*decoded)) {
      const std::string computer_id = payload->computerId.value_or("");
      const uint32_t sequence = payload->sequence;
      const std::string nonce = payload->nonce;
      const std::string signature = payload->signature;
      uint32_t last_sequence = 0;
      size_t credential_index = 0;
      std::unique_lock<std::mutex> pairing_lock(this->pairing_mutex_);
      const auto authentication = this->authenticate_locked_(
          computer_id, sequence, nonce, signature, last_sequence, true, &credential_index);
      if (authentication == AuthenticationResult::STALE_SEQUENCE) {
        send_error("authentication_sequence", last_sequence);
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      if (authentication != AuthenticationResult::AUTHENTICATED) {
        const char *code = this->credentials_.count > 0 ? "authentication_failed" : "pairing_reset";
        if (authentication == AuthenticationResult::STORAGE_FAILED) code = "authentication_storage_failed";
        send_error(code);
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      if (!this->session_.connected(credential_index) &&
          this->session_.connected_count() >= COMPANION_MAX_CONCURRENT_SESSIONS) {
        send_error("session_limit");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      const auto attach = this->session_.authenticate(socket_fd, credential_index);
      if (!attach.attached) {
        send_error("session_limit");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      if (attach.replaced_socket >= 0 && attach.replaced_socket != socket_fd)
        httpd_sess_trigger_close(this->server_, attach.replaced_socket);
      const std::string accepted_computer_id =
          this->computer_id_for_credential_locked_(credential_index);
      if (credential_index == 0 && companion_primary_computer() != accepted_computer_id)
        companion_set_primary_computer(accepted_computer_id);
      const std::string active_computer = companion_active_computer();
      if (active_computer.empty() ||
          (active_computer != accepted_computer_id &&
           !companion_runtime_for(active_computer).connected()))
        companion_set_active_computer(accepted_computer_id);
      this->windows_companion_.store(false);
      this->attach_session_(socket_fd, credential_index, accepted_computer_id);
      pairing_lock.unlock();
      this->forget_unauthenticated_socket_(socket_fd);
      this->bind_runtime_(accepted_computer_id);
      this->set_computer_connected_(accepted_computer_id, true);
      std::string accepted = "{\"type\":\"auth.accepted\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"capabilityVersion\":" +
          std::to_string(COMPANION_CAPABILITY_VERSION) + ",\"computerId\":\"" +
          accepted_computer_id + "\"";
#ifdef USE_COMPANION_USB
      if (this->usb_bridge_) accepted += ",\"usbEditor\":true";
#ifdef USE_WIFI
      if (this->usb_bridge_) accepted += ",\"usbWifiAddress\":true";
#endif
#endif
      this->send_(socket_fd, accepted + "}");
      this->publish_catalogue_(socket_fd);
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::PairRequest>(&*decoded)) {
      const std::string code = payload->code;
      const std::string requested_name = payload->name.value_or("");
      const uint32_t now = millis();
      std::unique_lock<std::mutex> pairing_lock(this->pairing_mutex_);
      if (!safe_field(code, 16) || !this->pairing_active_locked_() ||
          this->credentials_.count >= COMPANION_MAX_CREDENTIALS) {
        send_error("pairing_failed");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      if (this->last_failed_pairing_at_ && now - *this->last_failed_pairing_at_ < RETRY_DELAY_MS) {
        send_error("pairing_throttled");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      if (!constant_time_equal(code, this->pairing_code_)) {
        this->last_failed_pairing_at_ = now;
        send_error("pairing_failed");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      auto updated = this->credentials_;
      const std::string client_id = payload->clientId.value_or("");
      const bool client_id_valid = safe_field(client_id, COMPANION_CLIENT_ID_SIZE);
      std::array<uint8_t, COMPANION_CREDENTIAL_ID_SIZE> id{};
      bool reused_id = false;
      if (client_id_valid) {
        // A companion that pairs again (for example after a reinstall) keeps
        // the computer ID its cards are bound to. The pairing code still
        // authorizes the addition, and the credential itself is always new.
        if (const auto *known = this->client_identities_.find(client_id);
            known != nullptr &&
            std::any_of(known->computer_id.begin(), known->computer_id.end(),
                        [](uint8_t byte) { return byte != 0; }) &&
            updated.find_id(known->computer_id.data()) < 0) {
          id = known->computer_id;
          reused_id = true;
        }
      }
      if (!reused_id) {
        for (int attempt = 0; attempt < 8; attempt++) {
          esp_fill_random(id.data(), id.size());
          if (updated.find_id(id.data()) < 0) break;
        }
        if (updated.find_id(id.data()) >= 0) {
          send_error("pairing_storage_failed");
          this->expire_unauthenticated_socket_(socket_fd);
          return true;
        }
      }
      std::array<uint8_t, COMPANION_CREDENTIAL_KEY_SIZE> key{};
      esp_fill_random(key.data(), key.size());
      const int added = updated.add(key.data(), id.data(), requested_name);
      auto next_code = generate_pairing_code_();
      while (std::equal(next_code.begin(), next_code.end(), this->pairing_code_.begin(), this->pairing_code_.end()))
        next_code = generate_pairing_code_();
      if (added < 0 || !this->credentials_preferences_.save(&updated)) {
        send_error("pairing_storage_failed");
        this->expire_unauthenticated_socket_(socket_fd);
        return true;
      }
      const auto &entry = updated.entries[static_cast<size_t>(added)];
      const std::string credential_hex = hex(entry.key.data(), entry.key.size());
      const std::string computer_id = hex(entry.id.data(), entry.id.size());
      this->credentials_ = updated;
      if (client_id_valid) {
        auto identities = this->client_identities_;
        identities.remember(client_id, id.data());
        if (!this->client_identities_preferences_.save(&identities))
          ESP_LOGW(TAG, "Could not save the Companion client identity");
        else
          this->client_identities_ = identities;
      }
      this->pairing_code_.clear();
      this->last_failed_pairing_at_.reset();
      if (!this->pairing_code_preferences_.save(&next_code))
        ESP_LOGW(TAG, "Could not rotate the Companion pairing code");
      if (this->credentials_.count == 1) {
        std::fill(std::begin(this->identity_.credential), std::end(this->identity_.credential), 0);
        std::copy(entry.key.begin(), entry.key.end(), std::begin(this->identity_.credential));
        this->identity_.paired = 1;
        this->last_sequence_ = entry.sequence;
        if (!this->preferences_.save(&this->identity_) ||
            !this->sequence_preferences_.save(&this->last_sequence_))
          ESP_LOGW(TAG, "Could not write the legacy Companion credential");
      }
      const bool became_primary = this->credentials_.count == 1;
      pairing_lock.unlock();
      if (became_primary) {
        companion_set_primary_computer(computer_id);
        this->bind_runtime_(computer_id);
      }
      companion_runtime_registry().primary().set_mac_update_required(false);
      this->defer([] {
        if (auto handler = companion_pairing_changed_notice_handler())
          handler();
      });
      this->send_(socket_fd, "{\"type\":\"pair.accepted\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"credential\":\"" + credential_hex +
          "\",\"computerId\":\"" + computer_id + "\"}");
      return true;
    }

    const int session_credential = this->session_.credential_index(socket_fd);
    if (session_credential < 0) {
      send_error("authenticate_first");
      this->expire_unauthenticated_socket_(socket_fd);
      return true;
    }
    const std::string computer_id = this->computer_id_for_socket_(socket_fd);
    auto &runtime = companion_runtime_for(computer_id);

    if (std::holds_alternative<companion_protocol::PairReset>(*decoded)) {
      std::lock_guard<std::mutex> lock(this->pairing_mutex_);
      if (!this->revoke_credential_locked_(static_cast<size_t>(session_credential))) {
        send_error("pairing_reset_failed");
      }
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::Capabilities>(&*decoded)) {
      bool keyboard_actions = false;
      bool keyboard_actions_capability_received = false;
      bool windows_shortcuts = false;
      bool app_icons_supported = false;
      bool app_icons_alpha_supported = false;
      bool app_icons_high_resolution_supported = false;
      bool focus_targets_supported = false;
      bool shortcut_catalogue_supported = false;
      bool windows_companion = false;
      std::vector<std::string> window_actions;
      for (const auto &capability : payload->values) {
        if (capability == COMPANION_APP_ICONS_CAPABILITY) {
          app_icons_supported = true;
        } else if (capability == COMPANION_APP_ICONS_ALPHA_CAPABILITY) {
          app_icons_alpha_supported = true;
        } else if (capability == COMPANION_APP_ICONS_HIGH_RESOLUTION_CAPABILITY) {
          app_icons_high_resolution_supported = true;
        } else if (capability == "keyboard_shortcuts") {
          keyboard_actions = true;
          keyboard_actions_capability_received = true;
        } else if (capability == "keyboard_shortcuts_unavailable") {
          keyboard_actions = false;
          keyboard_actions_capability_received = true;
        } else if (capability == "windows_shortcuts") {
          windows_shortcuts = true;
        } else if (capability == "url_card_focus") {
          focus_targets_supported = true;
        } else if (capability == "shortcut_catalogue_on_demand") {
          shortcut_catalogue_supported = true;
        } else if (capability == "windows_companion") {
          windows_companion = true;
        } else if (companion_window_action_valid(capability)) {
          window_actions.push_back(capability);
        }
      }
      auto *session = this->session_for_socket_(socket_fd);
      if (!session) return false;
      session->app_icons_supported.store(app_icons_supported && app_icons_alpha_supported &&
                                         app_icons_high_resolution_supported);
      session->focus_targets_supported.store(focus_targets_supported);
      runtime.shortcut_catalogue.set_supported(shortcut_catalogue_supported);
      this->windows_companion_.store(windows_companion);
      const bool icons_supported = app_icons_supported && app_icons_alpha_supported &&
                                   app_icons_high_resolution_supported;
      const bool previously_supported = this->app_icons_supported_.exchange(icons_supported);
      // The computer sends capabilities before a full catalogue, including
      // rescans with the same app IDs.
      this->app_icon_catalogue_refresh_pending_.store(true);
      if (icons_supported && !previously_supported) {
        std::vector<std::string> configured_icons;
        {
          std::lock_guard<std::mutex> lock(app_icon_state_mutex);
          if (app_icon_catalogue_ready) configured_icons = app_icon_requests;
        }
        for (const auto &id : configured_icons) this->request_app_icon(id);
      }
      this->defer_session_(socket_fd, [this, keyboard_actions,
                            keyboard_actions_capability_received, focus_targets_supported,
                            shortcut_catalogue_supported, windows_shortcuts, windows_companion,
                            computer_id, window_actions = std::move(window_actions)]() mutable {
        auto &runtime = companion_runtime_for(computer_id);
        const bool was_windows = runtime.windows_shortcuts();
        runtime.set_windows_shortcuts(windows_shortcuts || windows_companion);
        if (runtime.windows_shortcuts() != was_windows) companion_app_icon_ready("com.apple.finder");
        if (shortcut_catalogue_supported) companion_set_remote_definitions(runtime, {});
        if (keyboard_actions_capability_received)
          companion_set_keyboard_actions_supported(runtime, keyboard_actions);
        runtime.set_window_actions(std::move(window_actions));
        this->focus_targets_supported_.store(focus_targets_supported);
      });
      this->publish_focus_targets_(socket_fd);
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::CataloguePage>(&*decoded)) {
      auto *session = this->session_for_socket_(socket_fd);
      if (!session) return false;
      const uint32_t catalogue_generation = payload->generation;
      const uint16_t page = payload->page;
      const bool complete = payload->complete;
      const bool obs_only = payload->scope.has_value();
      if (catalogue_generation == 0 ||
          (page != 0 && (catalogue_generation != session->catalogue_generation ||
                         page != session->catalogue_next_page ||
                         obs_only != session->catalogue_obs_only)))
        return false;
      if (obs_only && std::any_of(payload->items.begin(), payload->items.end(),
          [](const auto &item) { return item.id.rfind("obs.", 0) != 0; })) return false;
      if (page == 0) {
        session->catalogue_actions.clear();
        session->catalogue_limits = {};
        session->catalogue_enabled_icons.clear();
        session->catalogue_generation = catalogue_generation;
        session->catalogue_next_page = 0;
        session->catalogue_obs_only = obs_only;
      }
      for (const auto &item : payload->items) {
        const std::string id = item.id;
        const std::string label = item.label;
        if (!safe_field(id, 96) || !safe_utf8_field(label, 96) || id.rfind("webapp.", 0) == 0) continue;
        const bool input = companion_input_device_control_valid(id);
        const bool retain_action = session->catalogue_limits.retain(id, input);
        if (retain_action) {
          const auto detail = item.obsDetail && safe_utf8_field(*item.obsDetail, 96) ? *item.obsDetail : std::string{};
          const auto state = item.obsState ? obs_card_state(*item.obsState) : OBSCardState::unknown;
          const auto shortcut_color = companion_apple_shortcut_action(id) ? item.shortcutColor : std::nullopt;
          session->catalogue_actions.push_back({id, label, state, detail, item.obsAvailable, shortcut_color});
        }
        // Keep icon eligibility for configured cards even when their app is
        // outside the bounded browser catalogue. The reference set is bounded
        // by the panel configuration rather than the computer's app count.
        if (!obs_only && (retain_action || app_icon_store().is_referenced(id)) &&
            id.rfind("folder.", 0) != 0 && !input && id.rfind("shortcut.", 0) != 0 &&
            !companion_apple_shortcut_action(id) &&
            id.rfind("window.", 0) != 0 && id.rfind("metrics.", 0) != 0 &&
            id.rfind("urlcard.", 0) != 0 && id.rfind("obs.", 0) != 0 &&
            std::find(session->catalogue_enabled_icons.begin(), session->catalogue_enabled_icons.end(), id) ==
                session->catalogue_enabled_icons.end())
          session->catalogue_enabled_icons.push_back(id);
      }
      session->catalogue_next_page = page + 1;
      if (complete) {
        auto actions = std::move(session->catalogue_actions);
        if (obs_only) {
          this->defer_session_(socket_fd, [actions = std::move(actions), computer_id]() mutable {
            CompanionActionList obs_actions(actions.begin(), actions.end());
            companion_runtime_for(computer_id).set_obs_actions(std::move(obs_actions));
          }, "OBS catalogue");
          return true;
        }
        this->defer_session_(socket_fd, [actions = std::move(actions), computer_id]() mutable {
          companion_set_actions(companion_runtime_for(computer_id), std::move(actions));
        }, "catalogue");
        // The icon cache is shared: enable the union of every connected
        // computer's application cards.
        std::vector<std::string> enabled_icons;
        {
          std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
          for (size_t index = 0; index < this->session_runtimes_.size(); index++) {
            const auto &other = this->session_runtimes_[index];
            this->icon_enabled_snapshots_[index] = other.catalogue_enabled_icons;
            if (other.socket < 0) continue;
            for (const auto &id : other.catalogue_enabled_icons) {
              if (std::find(enabled_icons.begin(), enabled_icons.end(), id) == enabled_icons.end())
                enabled_icons.push_back(id);
            }
          }
        }
        const bool refresh_icons = this->app_icon_catalogue_refresh_pending_.exchange(false);
        const bool first_catalogue = this->first_app_icon_catalogue_in_session_.exchange(false);
        const bool provisional = payload->appsProvisional.value_or(false);
        std::vector<std::string> configured_icons;
        bool refresh_configured_icons;
        {
          std::lock_guard<std::mutex> lock(app_icon_state_mutex);
          // The first catalogue after reconnect must retry interrupted icon transfers.
          const bool same_catalogue_state =
              !first_catalogue && app_icon_catalogue_ready && app_icon_catalogue_provisional == provisional;
          if (!refresh_icons && same_catalogue_state && enabled_app_icons == this->catalogue_enabled_icons_)
            return true;
          refresh_configured_icons = !companion_can_skip_catalogue_icon_refresh(
              same_catalogue_state, enabled_app_icons, this->catalogue_enabled_icons_, app_icon_requests);
          enabled_app_icons = this->catalogue_enabled_icons_;
          app_icon_catalogue_ready = true;
          app_icon_catalogue_provisional = provisional;
          enabled_icons = enabled_app_icons;
          if (refresh_configured_icons) {
            configured_icons = app_icon_requests;
            requested_app_icons.clear();
          }
        }
        app_icon_store().set_enabled_applications(enabled_icons, !provisional);
        if (!refresh_configured_icons) return true;
        this->defer_session_(socket_fd, [] { companion_app_icon_ready(""); }, "icons");
        for (const auto &id : configured_icons) {
          if (std::find(enabled_icons.begin(), enabled_icons.end(), id) == enabled_icons.end()) continue;
          this->request_app_icon(id);
        }
      }
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::AppIconBegin>(&*decoded)) {
      std::array<uint8_t, 32> expected{};
      if (!app_icon_is_referenced(payload->appId)) {
        if (payload->generation != 0)
          this->send_(socket_fd, "{\"type\":\"app_icon.abort\",\"protocol\":" +
              std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"appId\":\"" + payload->appId +
              "\",\"generation\":" + std::to_string(payload->generation) + "}");
        return true;
      }
      if (payload->byteLength != APP_ICON_PIXEL_BYTES || payload->format != "rgb565a8" ||
          !parse_hex_sha256(payload->sha256, expected) || payload->generation == 0) return false;
      this->reset_app_icon_transfer_();
      this->app_icon_buffer_ = this->app_icon_allocator_.allocate(APP_ICON_PIXEL_BYTES);
      if (!this->app_icon_buffer_) {
        this->send_(socket_fd, "{\"type\":\"app_icon.abort\",\"protocol\":" +
            std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"appId\":\"" + payload->appId +
            "\",\"generation\":" + std::to_string(payload->generation) + "}");
        ESP_LOGW(TAG, "App icon transfer skipped: external memory unavailable");
        return true;
      }
      this->app_icon_application_id_ = payload->appId;
      this->app_icon_sha256_ = expected;
      this->app_icon_generation_ = payload->generation;
      this->app_icon_offset_ = 0;
      this->app_icon_socket_ = socket_fd;
      if (!this->send_(socket_fd, "{\"type\":\"app_icon.ack\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"generation\":" +
          std::to_string(payload->generation) + ",\"nextOffset\":0}")) {
        this->set_computer_connected_(computer_id, false, socket_fd);
        httpd_sess_trigger_close(this->server_, socket_fd);
      }
      return true;
    }
    if (const auto *payload = std::get_if<companion_protocol::AppIconUnchanged>(&*decoded)) {
      if (!app_icon_is_referenced(payload->appId)) return false;
      std::array<uint8_t, 32> hash{};
      if (!parse_hex_sha256(payload->sha256, hash)) return false;
      return true;
    }
    if (const auto *payload = std::get_if<companion_protocol::AppIconUnavailable>(&*decoded)) {
      {
        std::lock_guard<std::mutex> lock(app_icon_state_mutex);
        requested_app_icons.erase(
            std::remove(requested_app_icons.begin(), requested_app_icons.end(), payload->appId),
            requested_app_icons.end());
      }
      if (payload->appId == this->app_icon_application_id_) this->reset_app_icon_transfer_();
      return true;
    }
    if (const auto *payload = std::get_if<companion_protocol::AppIconEnd>(&*decoded)) {
      if (payload->appId != this->app_icon_application_id_ ||
          payload->generation != this->app_icon_generation_ ||
          this->app_icon_offset_ != APP_ICON_PIXEL_BYTES) return false;
      std::array<uint8_t, 32> actual{};
      mbedtls_sha256(this->app_icon_buffer_, APP_ICON_PIXEL_BYTES, actual.data(), 0);
      std::string evicted_application_id;
      if (actual == this->app_icon_sha256_ &&
          app_icon_store().save(payload->appId, actual, this->app_icon_buffer_, APP_ICON_PIXEL_BYTES,
                                &evicted_application_id)) {
        if (!evicted_application_id.empty()) {
          std::lock_guard<std::mutex> lock(app_icon_state_mutex);
          requested_app_icons.erase(
              std::remove(requested_app_icons.begin(), requested_app_icons.end(), evicted_application_id),
              requested_app_icons.end());
        }
        const std::string application_id = payload->appId;
        this->defer_session_(socket_fd, [application_id] {
          companion_app_icon_ready(application_id);
        }, "icon");
      } else {
        this->send_(socket_fd, "{\"type\":\"app_icon.abort\",\"protocol\":" +
            std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"appId\":\"" + payload->appId +
            "\",\"generation\":" + std::to_string(payload->generation) + "}");
      }
      this->reset_app_icon_transfer_();
      return true;
    }
    if (const auto *payload = std::get_if<companion_protocol::AppIconAbort>(&*decoded)) {
      if (payload->appId == this->app_icon_application_id_ &&
          payload->generation == this->app_icon_generation_) {
        this->reset_app_icon_transfer_();
      }
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::ShortcutCataloguePage>(&*decoded)) {
      if (payload->json && !companion_json_payload_valid(*payload->json, 12000)) return false;
      runtime.shortcut_catalogue.receive({
          payload->requestId, payload->appId, payload->page, payload->catalogueVersion,
          payload->complete, payload->json.value_or("")});
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::CatalogueDefinitionsPage>(&*decoded)) {
      auto *session = this->session_for_socket_(socket_fd);
      if (!session) return false;
      const uint32_t generation = payload->generation;
      const uint16_t page = payload->page;
      if (generation == 0 || (page != 0 && generation != session->definitions_generation) ||
          page != (page == 0 ? 0 : session->definitions_next_page)) return false;
      if (page == 0) {
        session->remote_definitions.clear();
        session->application_definition_count = 0;
        session->definitions_generation = generation;
        session->definitions_next_page = 0;
      }
      for (const auto &item : payload->items) {
        const std::string kind = item.kind;
        const std::string json = item.json;
        if (companion_remote_definition_capacity_available(kind, session->application_definition_count) &&
            companion_json_payload_valid(json, 12000)) {
          JsonDocument document;
          const auto error = deserializeJson(document, json);
          const std::string id = document["appId"].as<std::string>();
          if (error || id.empty() || id.size() > 96) {
            continue;
          }
          session->remote_definitions.push_back({kind, id, json});
          ++session->application_definition_count;
        }
      }
      session->definitions_next_page = page + 1;
      if (payload->complete) {
        auto definitions = std::move(session->remote_definitions);
        session->remote_definitions.clear();
        this->defer_session_(socket_fd, [definitions = std::move(definitions), computer_id]() mutable {
          companion_set_remote_definitions(companion_runtime_for(computer_id),
                                           std::move(definitions));
        }, "definitions");
      }
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::ActionResult>(&*decoded)) {
      const std::string request_id = payload->requestId;
      const std::string status = payload->status;
      if (!safe_field(request_id, 64) || !safe_field(status, 32)) return false;
      this->defer_session_(socket_fd, [request_id, status, computer_id]() {
        companion_deliver_action_result(request_id, status, computer_id);
      });
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::ValueState>(&*decoded)) {
      const std::string control_id = payload->controlId;
      if (!companion_value_control_valid(control_id)) return false;
      if (!payload->available) {
        const bool no_input_device = payload->noInputDevice.value_or(false);
        this->defer_session_(socket_fd, [control_id, no_input_device, computer_id] {
          companion_remove_value(companion_runtime_for(computer_id), control_id, no_input_device);
        });
        return true;
      }
      const int value = payload->value ? static_cast<int>(*payload->value) : -1;
      if (value < 0 || value > 100) return false;
      this->defer_session_(socket_fd, [control_id, value, computer_id] {
        companion_set_value(companion_runtime_for(computer_id), control_id, value);
      });
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::FocusChanged>(&*decoded)) {
      const std::string action_id = payload->actionId;
      if (!action_id.empty() && !safe_field(action_id, 96)) return false;
      std::vector<std::string> action_ids = payload->actionIds.value_or(std::vector<std::string>{});
      if (action_ids.empty() && !action_id.empty()) action_ids.push_back(action_id);
      if (action_ids.size() > 64 || std::any_of(action_ids.begin(), action_ids.end(),
          [](const std::string &value) { return !safe_field(value, 96); })) return false;
      const bool application_only = payload->applicationOnly.value_or(false);
      const uint32_t received_at = millis();
      this->defer_session_(socket_fd, [action_id, application_only, received_at,
                                      action_ids = std::move(action_ids), computer_id]() mutable {
        auto &runtime = companion_runtime_for(computer_id);
        if (application_only) {
          runtime.set_application_highlight(action_id);
          ESP_LOGD(TAG, "Application focus received: %s at=%u", action_id.c_str(), unsigned(received_at));
        } else if (companion_set_focused_actions(runtime, std::move(action_ids)) &&
                   companion_is_active_computer(computer_id)) {
          companion_subpage_return_requested().store(true);
        }
      });
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::SessionLock>(&*decoded)) {
      // Serialize queueing with explicit pairing revocation so an in-flight
      // message cannot restore the lock after the former computer loses trust.
      std::lock_guard<std::mutex> lock(this->pairing_mutex_);
      if (this->credentials_.count == 0 || this->session_.credential_index(socket_fd) < 0) return false;
      if (computer_id != companion_primary_computer()) return true;
      this->defer_session_(socket_fd, [locked = payload->locked, awake = payload->displayAwake]() {
        screen_lock_set_mac_locked(locked, awake);
      });
      return true;
    }

    if (const auto *payload = std::get_if<companion_protocol::TimezoneChanged>(&*decoded)) {
      const std::string timezone = payload->identifier;
      if (!safe_field(timezone, 96)) return false;
      // The display clock follows the computer the user is interacting with.
      if (!computer_id.empty() && !companion_is_active_computer(computer_id)) return true;
      this->defer_session_(socket_fd, [timezone]() { companion_set_timezone_id(timezone); });
      return true;
    }

    const uint32_t generation = root["generation"] | 0;
    if (generation == 0) return false;

    if (const auto *payload = std::get_if<companion_protocol::SystemMetrics>(&*decoded)) {
      if (!payload->available.value_or(true)) {
        this->defer_session_(socket_fd, [computer_id] {
          companion_set_system_metrics(companion_runtime_for(computer_id), {});
        });
        return true;
      }
      CompanionSystemMetricsSnapshot snapshot;
      snapshot.generation = generation;
      snapshot.cpu_usage_percent = payload->cpuUsagePercent.value_or(NAN);
      snapshot.memory_usage_percent = payload->memoryUsagePercent.value_or(NAN);
      snapshot.storage_usage_percent = payload->storageUsagePercent.value_or(NAN);
      if (payload->storageDevices) {
        for (const auto &device : *payload->storageDevices)
          snapshot.storage_devices.push_back({device.id, device.label, static_cast<float>(device.usagePercent)});
      }
      snapshot.battery_percent = payload->batteryPercent.value_or(NAN);
      snapshot.network_throughput_kbps = payload->networkThroughputKBps.value_or(NAN);
      if (payload->networkInterfaces) {
        for (const auto &network : *payload->networkInterfaces)
          snapshot.network_interfaces.push_back({network.id, network.label, network.address});
      }
      const std::array<float, 3> required{{
          snapshot.cpu_usage_percent,
          snapshot.memory_usage_percent,
          snapshot.storage_usage_percent,
      }};
      if (std::any_of(required.begin(), required.end(), [](float value) {
            return !std::isfinite(value) || value < 0.0f || value > 100.0f;
          })) return false;
      if (std::isfinite(snapshot.battery_percent) &&
          (snapshot.battery_percent < 0.0f || snapshot.battery_percent > 100.0f)) return false;
      if (std::isfinite(snapshot.network_throughput_kbps) &&
          (snapshot.network_throughput_kbps < 0.0f || snapshot.network_throughput_kbps > 1.0e9f)) return false;
      this->defer_session_(socket_fd, [snapshot = std::move(snapshot), computer_id]() mutable {
        companion_set_system_metrics(companion_runtime_for(computer_id), std::move(snapshot));
      });
      return true;
    }

    // Protocol v4 peers may still offer now-playing updates. Decline artwork
    // before the older Mac starts sending binary chunks.
    if (const auto *payload = std::get_if<companion_protocol::ArtworkBegin>(&*decoded)) {
      this->send_(socket_fd, "{\"type\":\"artwork.abort\",\"protocol\":" +
          std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"generation\":" +
          std::to_string(payload->generation) + "}");
      return true;
    }
    if (std::holds_alternative<companion_protocol::NowPlaying>(*decoded) ||
        std::holds_alternative<companion_protocol::ArtworkEnd>(*decoded) ||
        std::holds_alternative<companion_protocol::ArtworkAbort>(*decoded)) return true;
    return false;
  });
  if (!parsed) {
    ESP_LOGW(TAG, "Rejected invalid Companion JSON message");
    this->send_(socket_fd, "{\"type\":\"error\",\"protocol\":" +
        std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"invalid_message\"}");
  }
}

void CompanionService::handle_binary_(int socket_fd, const uint8_t *data, size_t size) {
#ifdef USE_COMPANION_USB
  if (this->usb_editor_.handle(this->server_, socket_fd, data, size)) return;
#endif
  if (this->app_icon_generation_ != 0) {
    if (socket_fd != this->app_icon_socket_) return;
    if (size < 13 || size > MAX_APP_ICON_CHUNK_BYTES + 12 || std::memcmp(data, "ICON", 4) != 0) {
      this->reset_app_icon_transfer_();
      return;
    }
    const uint32_t generation = (static_cast<uint32_t>(data[4]) << 24) |
        (static_cast<uint32_t>(data[5]) << 16) | (static_cast<uint32_t>(data[6]) << 8) | data[7];
    const uint32_t offset = (static_cast<uint32_t>(data[8]) << 24) |
        (static_cast<uint32_t>(data[9]) << 16) | (static_cast<uint32_t>(data[10]) << 8) | data[11];
    const size_t chunk_size = size - 12;
    if (generation != this->app_icon_generation_ || offset != this->app_icon_offset_ ||
        chunk_size == 0 || chunk_size > MAX_APP_ICON_CHUNK_BYTES ||
        this->app_icon_offset_ + chunk_size > APP_ICON_PIXEL_BYTES) {
      this->reset_app_icon_transfer_();
      return;
    }
    if (!this->app_icon_buffer_) {
      this->reset_app_icon_transfer_();
      return;
    }
    std::memcpy(this->app_icon_buffer_ + this->app_icon_offset_, data + 12, chunk_size);
    this->app_icon_offset_ += chunk_size;
    if (!this->send_(socket_fd, "{\"type\":\"app_icon.ack\",\"protocol\":" +
        std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"generation\":" +
        std::to_string(generation) + ",\"nextOffset\":" + std::to_string(this->app_icon_offset_) + "}")) {
      this->set_computer_connected_(this->computer_id_for_socket_(socket_fd), false, socket_fd);
      httpd_sess_trigger_close(this->server_, socket_fd);
    }
  }
}

void CompanionService::reset_app_icon_transfer_() {
  if (this->app_icon_buffer_) {
    this->app_icon_allocator_.deallocate(this->app_icon_buffer_, APP_ICON_PIXEL_BYTES);
    this->app_icon_buffer_ = nullptr;
  }
  this->app_icon_application_id_.clear();
  this->app_icon_generation_ = 0;
  this->app_icon_offset_ = 0;
  this->app_icon_socket_ = -1;
}

bool CompanionService::send_(int socket_fd, std::string message) {
  if (!this->server_ || socket_fd < 0) return false;
  if (xTaskGetCurrentTaskHandle() == this->server_task_.load()) {
    return this->send_on_server_(socket_fd, message);
  }
  const int index = this->session_.credential_index(socket_fd);
  if (index < 0) return false;
  const uint32_t generation = this->session_.generation(index);
  struct PendingMessage {
    CompanionService *service;
    int socket_fd;
    int credential_index;
    uint32_t generation;
    std::string text;
  };
  auto pending = std::unique_ptr<PendingMessage>(
      new (std::nothrow) PendingMessage{this, socket_fd, index, generation, std::move(message)});
  if (!pending) return false;

  // ESP-IDF writes WebSocket headers and payloads directly, despite the
  // async function name. Send on the HTTP server task so TLS writes cannot
  // overlap. Do not block the display loop, which also runs the USB relay.
  if (httpd_queue_work(this->server_, [](void *argument) {
        std::unique_ptr<PendingMessage> message(static_cast<PendingMessage *>(argument));
        auto &service = *message->service;
        if (!service.session_.current(message->credential_index, message->generation) ||
            service.session_.authenticated_socket(message->credential_index) != message->socket_fd) return;
        if (!service.send_on_server_(message->socket_fd, message->text))
          httpd_sess_trigger_close(service.server_, message->socket_fd);
      }, pending.get()) != ESP_OK) return false;
  pending.release();
  return true;
}

bool CompanionService::send_on_server_(int socket_fd, const std::string &message) {
  httpd_ws_frame_t frame{};
  frame.type = HTTPD_WS_TYPE_TEXT;
  frame.payload = reinterpret_cast<uint8_t *>(const_cast<char *>(message.data()));
  frame.len = message.size();
  const esp_err_t result = httpd_ws_send_frame_async(this->server_, socket_fd, &frame);
  if (result != ESP_OK) {
    ESP_LOGW(TAG, "Failed to send Companion message: %s", esp_err_to_name(result));
    return false;
  }
  return true;
}

void CompanionService::track_unauthenticated_socket_(int socket_fd, int legacy_protocol) {
  const uint32_t deadline = millis() + AUTHENTICATION_TIMEOUT_MS;
  for (auto &session : this->unauthenticated_sessions_) {
    if (session.socket == socket_fd) {
      session.expires_at = deadline;
      session.legacy_protocol = legacy_protocol;
      this->update_authentication_deadline_();
      return;
    }
  }
  for (auto &session : this->unauthenticated_sessions_) {
    if (session.socket < 0) {
      session = {socket_fd, deadline, legacy_protocol};
      this->update_authentication_deadline_();
      return;
    }
  }
  // LRU purging can replace a socket before its close callback is delivered.
  this->unauthenticated_sessions_[0] = {socket_fd, deadline, legacy_protocol};
  this->update_authentication_deadline_();
}

void CompanionService::forget_unauthenticated_socket_(int socket_fd) {
  for (auto &session : this->unauthenticated_sessions_) {
    if (session.socket == socket_fd) {
      session = {};
    }
  }
  this->update_authentication_deadline_();
}

void CompanionService::expire_unauthenticated_socket_(int socket_fd) {
  for (auto &session : this->unauthenticated_sessions_) {
    if (session.socket == socket_fd) session.expires_at = millis();
  }
  this->update_authentication_deadline_();
}

void CompanionService::update_authentication_deadline_() {
  uint32_t earliest = 0;
  const uint32_t now = millis();
  for (const auto &session : this->unauthenticated_sessions_) {
    if (session.socket < 0) continue;
    if (earliest == 0 || static_cast<int32_t>(session.expires_at - earliest) < 0)
      earliest = session.expires_at;
  }
  // Preserve an already-expired deadline so loop() queues cleanup immediately.
  this->authentication_expires_at_.store(earliest == 0 ? 0 :
      (static_cast<int32_t>(now - earliest) >= 0 ? now : earliest));
}

void CompanionService::set_computer_connected_(const std::string &computer_id, bool connected,
                                               int closing_socket) {
  if (!connected) {
#ifdef USE_COMPANION_USB
    this->usb_editor_.disconnect(closing_socket);
#endif
    std::string id = computer_id;
    if (closing_socket >= 0) {
      // Clear the socket's catalogue assembly on the HTTP task regardless of
      // whether it is still the computer's authenticated socket.
      {
        std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
        if (auto *session = this->session_for_socket_(closing_socket)) {
          id = session->computer_id;
          this->clear_session_(*session);
        }
      }
      // A socket replaced by the same computer's newer connection, or one
      // whose credential was just revoked, is no longer mapped. Its runtime
      // state is handled by the revocation path, so stop here.
      const int index = this->session_.credential_index(closing_socket);
      if (index < 0) return;
      if (id.empty()) id = this->computer_id_for_socket_(closing_socket);
      this->session_.disconnect_socket(closing_socket);
    } else {
      this->session_.clear();
    }
    this->app_icon_catalogue_refresh_pending_.store(true);
    this->first_app_icon_catalogue_in_session_.store(true);
    this->reset_app_icon_transfer_();
    const bool any_remaining = this->session_.connected_count() > 0;
    if (!any_remaining) this->focus_targets_supported_ = false;
    const uint32_t epoch = this->next_computer_epoch_(id);
    this->defer([this, id, any_remaining, epoch] {
      if (!this->computer_epoch_current_(id, epoch)) return;
      if (!id.empty()) {
        companion_reset_computer_runtime(id);
        companion_set_computer_connected(id, false);
      } else {
        companion_set_computer_connected("", false);
      }
      // Discard a stale awake state, but keep a sleeping panel dark until a
      // computer reconnects and reports that its display woke or unlocked.
      if (!any_remaining && screen_lock_mac_display_awake() == true) screen_lock_mac_display_awake().reset();
      if (!any_remaining) companion_set_timezone_id("");
    });
    return;
  }
  this->app_icon_catalogue_refresh_pending_.store(true);
  const uint32_t epoch = this->next_computer_epoch_(computer_id);
  this->defer([this, id = computer_id, epoch] {
    if (!this->computer_epoch_current_(id, epoch)) return;
    companion_cancel_action_result("", id);
    companion_set_computer_connected(id, true);
  });
}

void CompanionService::publish_catalogue_(int socket_fd) {
  this->send_(socket_fd, "{\"type\":\"catalogue.request\",\"protocol\":" +
      std::to_string(COMPANION_PROTOCOL_VERSION) + "}");
}

void CompanionService::publish_focus_targets_(int socket_fd) {
  {
    std::lock_guard<std::mutex> lock(this->session_runtimes_mutex_);
    const auto *session = this->session_for_socket_(socket_fd);
    if (!session || !session->focus_targets_supported.load()) return;
  }
  // URL focus registrations are shared; every connected computer receives the
  // same list and reports focus for the tabs it owns.
  const auto &targets = companion_focus_registrations_storage();
  companion_protocol::FocusTargets payload;
  for (const auto &target : targets) {
    if (!safe_field(target.id, 96) || target.url.size() < 8 || target.url.size() > 128) continue;
    payload.items.push_back({target.id, target.url});
  }
  this->send_(socket_fd, json::build_json([&payload](JsonObject root) {
    companion_protocol::encode(root, payload);
  }));
}

void CompanionService::publish_focus_targets_all_() {
  const auto sockets = this->session_.sockets();
  for (const int socket_fd : sockets)
    if (socket_fd >= 0) this->publish_focus_targets_(socket_fd);
}

void CompanionService::restore_focus_targets_() {
  auto stored = std::unique_ptr<CompanionFocusTargetsPreference>(
      new (std::nothrow) CompanionFocusTargetsPreference{});
  if (!stored || !this->focus_targets_preferences_.load(stored.get()) || stored->version != 1 ||
      stored->url_count > 64) return;
  std::vector<CompanionURLFocusTarget> targets;
  targets.reserve(stored->url_count);
  for (size_t i = 0; i < stored->url_count; ++i) {
    const char *value = stored->urls[i];
    const auto *end = static_cast<const char *>(std::memchr(value, '\0', sizeof(stored->urls[i])));
    if (!end) continue;
    const std::string url(value, static_cast<size_t>(end - value));
    const std::string id = companion_url_card_focus_id(
        "url." + companion_encode_url_focus_value(url));
    if (companion_url_focus_target_valid(id, url)) targets.push_back({id, url});
  }
  companion_set_focus_registrations(std::move(targets));
}

void CompanionService::save_focus_targets_() {
  const auto &targets = companion_focus_registrations_storage();
  auto stored = std::unique_ptr<CompanionFocusTargetsPreference>(
      new (std::nothrow) CompanionFocusTargetsPreference{});
  if (!stored) {
    ESP_LOGW(TAG, "Could not allocate Companion browser focus registration storage");
    return;
  }
  size_t url_count = 0;
  for (const auto &target : targets) {
    if (url_count >= 64 || !companion_url_focus_target_valid(target.id, target.url)) continue;
    std::memcpy(stored->urls[url_count], target.url.c_str(), target.url.size() + 1);
    ++url_count;
  }
  stored->url_count = static_cast<uint8_t>(url_count);
  if (!this->focus_targets_preferences_.save(stored.get()))
    ESP_LOGW(TAG, "Could not persist Companion browser focus registrations");
}

bool CompanionService::invoke_(const std::string &computer_id, const std::string &action_id,
                               const std::string &request_id,
                               const std::string &folder_open_behavior,
                               const std::string &shortcut_app_id) {
  const int socket_fd = this->socket_for_computer_(computer_id);
  if (socket_fd < 0 || !safe_field(action_id, 96) || !safe_field(request_id, 64) ||
      (folder_open_behavior != "new_window" && folder_open_behavior != "same_window")) return false;
  companion_protocol::ActionInvoke payload;
  payload.requestId = request_id;
  payload.kind = "action";
  payload.actionId = action_id;
  if (!shortcut_app_id.empty()) {
    if (!safe_application_id(shortcut_app_id)) return false;
    payload.appId = shortcut_app_id;
  }
  if (action_id.rfind("folder.", 0) == 0) payload.folderOpenBehavior = folder_open_behavior;
  return this->send_(socket_fd, json::build_json([&payload](JsonObject root) {
    companion_protocol::encode(root, payload);
  }));
}

bool CompanionService::invoke_url_(const std::string &computer_id, const std::string &encoded_url,
                                   const std::string &request_id, bool new_window) {
  const int socket_fd = this->socket_for_computer_(computer_id);
  if (socket_fd < 0 || !safe_field(encoded_url, 128) || !safe_field(request_id, 64)) return false;
  companion_protocol::ActionInvoke payload;
  payload.requestId = request_id;
  payload.kind = "url";
  payload.appId = "system.default_browser";  // Required by older Companion versions.
  payload.encodedUrl = encoded_url;
  if (new_window) payload.urlOpenBehavior = "new_window";
  return this->send_(socket_fd, json::build_json([&payload](JsonObject root) {
    companion_protocol::encode(root, payload);
  }));
}

bool CompanionService::invoke_value_(const std::string &computer_id, const std::string &control_id,
                                     int value, const std::string &request_id) {
  const int socket_fd = this->socket_for_computer_(computer_id);
  if (socket_fd < 0 || !companion_writable_value_control_valid(control_id) ||
      value < 0 || value > 100 || !safe_field(request_id, 64)) return false;
  const companion_protocol::ValueSet payload{request_id, control_id, static_cast<uint32_t>(value)};
  return this->send_(socket_fd, json::build_json([&payload](JsonObject root) {
    companion_protocol::encode(root, payload);
  }));
}

void CompanionService::begin_pairing() {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  this->begin_pairing_locked_(false);
}

bool CompanionService::begin_pairing_locked_(bool reset, bool show_on_display) {
  if (!reset && this->credentials_.count >= COMPANION_MAX_CREDENTIALS) return false;
  if (!reset && this->pairing_active_locked_()) return true;
  PairingCode code{};
  if (!this->pairing_code_preferences_.load(&code)) {
    code = generate_pairing_code_();
    if (!this->pairing_code_preferences_.save(&code)) {
      ESP_LOGE(TAG, "Could not save the Companion pairing code");
      return false;
    }
  }
  if (reset) return this->revoke_pairing_locked_(&code, show_on_display);
  this->pairing_code_.assign(code.begin(), code.end());
  return true;
}

CompanionService::PairingCode CompanionService::generate_pairing_code_() {
  PairingCode code{};
  for (auto &letter : code) {
    letter = PAIRING_ALPHABET[esp_random() % (sizeof(PAIRING_ALPHABET) - 1)];
  }
  return code;
}

bool CompanionService::pairing_active() const {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  return this->pairing_active_locked_();
}

bool CompanionService::pairing_active_locked_() const {
  return this->credentials_.count < COMPANION_MAX_CREDENTIALS && !this->pairing_code_.empty();
}

std::string CompanionService::pairing_code() const {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  return this->pairing_code_;
}

void CompanionService::request_app_icon(const std::string &application_id,
                                        const std::string &computer_id) {
  if (!safe_application_id(application_id)) return;
  int socket_fd = -1;
  {
    std::lock_guard<std::mutex> lock(app_icon_state_mutex);
    // A configured card reference is always eligible, even before a catalogue
    // refresh has copied it into the per-session icon lists. This is the path
    // used right after a firmware update, when the editor or grid asks again.
    const bool referenced =
        std::find(app_icon_requests.begin(), app_icon_requests.end(), application_id) !=
        app_icon_requests.end();
    if (app_icon_catalogue_ready && !referenced &&
        std::find(enabled_app_icons.begin(), enabled_app_icons.end(), application_id) == enabled_app_icons.end())
      return;
    if (std::find(requested_app_icons.begin(), requested_app_icons.end(), application_id) !=
        requested_app_icons.end()) return;
    // Prefer a computer that lists this app, and among those the computer
    // whose cards the user is currently looking at. A computer without the
    // app would answer app_icon.unavailable without storing the icon.
    const std::string active_id = companion_active_computer();
    std::lock_guard<std::mutex> sessions_lock(this->session_runtimes_mutex_);
    int fallback_socket = -1;
    if (!computer_id.empty()) {
      // A card bound to a specific computer must ask that computer. Asking
      // another one would cache an unavailable answer for the wrong desktop.
      for (const auto &session : this->session_runtimes_) {
        if (session.socket >= 0 && session.app_icons_supported.load() &&
            session.computer_id == computer_id) {
          socket_fd = session.socket;
          break;
        }
      }
    } else {
      for (size_t index = 0; index < this->session_runtimes_.size(); index++) {
        const auto &session = this->session_runtimes_[index];
        if (session.socket < 0 || !session.app_icons_supported.load()) continue;
        // Catalogue vectors belong to the HTTP task; this session's finished
        // icon-eligible list is copied here when its catalogue completes.
        const auto &enabled = this->icon_enabled_snapshots_[index];
        if (std::find(enabled.begin(), enabled.end(), application_id) == enabled.end()) {
          if (fallback_socket < 0) fallback_socket = session.socket;
          continue;
        }
        if (session.computer_id == active_id) { socket_fd = session.socket; break; }
        if (socket_fd < 0) socket_fd = session.socket;
      }
      if (socket_fd < 0) socket_fd = fallback_socket;
    }
    if (socket_fd < 0) return;
    requested_app_icons.push_back(application_id);
  }
  std::array<uint8_t, 32> hash{};
  const bool has_hash = app_icon_store().hash_for(application_id, &hash);
  const bool sent = this->send_(socket_fd, "{\"type\":\"app_icon.request\",\"protocol\":" +
      std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"appId\":\"" + application_id + "\"" +
      (has_hash ? ",\"sha256\":\"" + hex(hash.data(), hash.size()) + "\"" : "") + "}");
  if (!sent) {
    std::lock_guard<std::mutex> lock(app_icon_state_mutex);
    requested_app_icons.erase(std::remove(requested_app_icons.begin(), requested_app_icons.end(), application_id),
                              requested_app_icons.end());
  }
}

void CompanionService::refresh_app_icons_after_cache_clear() {
  this->defer([] { companion_app_icon_ready(""); });
}

bool CompanionService::revoke_pairing() {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  return this->revoke_pairing_locked_();
}

bool CompanionService::revoke_credential(const std::string &computer_id) {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  if (computer_id.empty()) return false;
  for (size_t index = 0; index < this->credentials_.count; index++) {
    if (this->computer_id_for_credential_locked_(index) == computer_id)
      return this->revoke_credential_locked_(index);
  }
  return false;
}

bool CompanionService::reset_and_begin_pairing() {
  std::lock_guard<std::mutex> lock(this->pairing_mutex_);
  return this->begin_pairing_locked_(true);
}

bool CompanionService::sync_legacy_identity_locked_(size_t index) {
  if (index >= this->credentials_.count) return false;
  const auto &entry = this->credentials_.entries[index];
  const bool credential_matches =
      this->identity_.paired == 1 &&
      std::equal(entry.key.begin(), entry.key.end(), this->identity_.credential);
  if (!credential_matches) {
    this->identity_.paired = 1;
    std::copy(entry.key.begin(), entry.key.end(), std::begin(this->identity_.credential));
    if (!this->preferences_.save(&this->identity_)) return false;
  }
  if (this->last_sequence_ != entry.sequence) {
    this->last_sequence_ = entry.sequence;
    if (!this->sequence_preferences_.save(&this->last_sequence_)) return false;
  }
  return true;
}

bool CompanionService::revoke_credential_locked_(size_t index) {
  if (index >= this->credentials_.count) return false;
  const std::string revoked_id = this->computer_id_for_credential_locked_(index);
  const bool removes_primary = index == 0;
  // The close callback clears this socket's per-session state on the HTTP
  // task, so the web task never touches the catalogue assembly vectors.
  const int revoked_socket = this->session_.authenticated_socket(index);
  if (!this->credentials_.revoke(index) || !this->credentials_preferences_.save(&this->credentials_))
    return false;
  this->session_.credential_removed(index);
  if (this->credentials_.count == 0) {
    this->identity_.paired = 0;
    std::fill(std::begin(this->identity_.credential), std::end(this->identity_.credential), 0);
    this->last_sequence_ = 0;
    if (!this->preferences_.save(&this->identity_) ||
        !this->sequence_preferences_.save(&this->last_sequence_))
      return false;
    companion_set_primary_computer("");
  } else if (index == 0) {
    if (!this->sync_legacy_identity_locked_(0)) return false;
    companion_set_primary_computer(this->computer_id_for_credential_locked_(0));
  }
  companion_runtime_registry().primary().set_mac_update_required(false);
  const bool removes_active = revoked_socket >= 0 &&
      (companion_active_computer() == revoked_id ||
       (revoked_id.empty() && companion_active_computer().empty()));
  this->defer([this, revoked_id, removes_active, removes_primary] {
    if (!revoked_id.empty()) {
      companion_reset_computer_runtime(revoked_id);
      companion_set_computer_connected(revoked_id, false);
      companion_release_computer_runtime(revoked_id);
      this->forget_computer_epoch_(revoked_id);
      if (removes_primary) screen_lock_set_mac_locked(false);
    }
    if (removes_active && !revoked_id.empty())
      companion_set_active_computer(companion_first_connected_computer());
    // The revoked socket's close callback no longer runs connection cleanup.
    if (this->session_.connected_count() == 0) companion_set_timezone_id("");
    if (auto handler = companion_pairing_changed_notice_handler())
      handler();
  });
  if (revoked_socket >= 0) {
    this->send_(revoked_socket, "{\"type\":\"error\",\"protocol\":" +
        std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"pairing_reset\"}");
    httpd_sess_trigger_close(this->server_, revoked_socket);
  }
  // Survivors' in-flight catalogue assembly was invalidated with their
  // deferred work; request a fresh catalogue for each remaining computer.
  const auto sockets = this->session_.sockets();
  for (const int socket_fd : sockets)
    if (socket_fd >= 0) this->publish_catalogue_(socket_fd);
  return true;
}

bool CompanionService::revoke_pairing_locked_(const PairingCode *code, bool show_on_display) {
  auto unpaired_identity = this->identity_;
  unpaired_identity.paired = 0;
  std::fill(std::begin(unpaired_identity.credential), std::end(unpaired_identity.credential), 0);
  // Unpaired identities ignore the stored sequence. The next successful
  // pairing persists its own sequence before accepting the new credential.
  std::vector<std::string> revoked_ids;
  for (size_t index = 0; index < this->credentials_.count; index++)
    revoked_ids.push_back(this->computer_id_for_credential_locked_(index));
  this->credentials_.clear();
  if (!this->preferences_.save(&unpaired_identity) ||
      !this->credentials_preferences_.save(&this->credentials_))
    return false;

  const auto previous_sockets = this->session_.sockets();
  // Close callbacks clear each socket's per-session state on the HTTP task.
  this->session_.clear();
  this->identity_ = unpaired_identity;
  this->last_sequence_ = 0;
  this->sequence_preferences_.save(&this->last_sequence_);
  companion_set_primary_computer("");
  companion_set_active_computer("");
  if (code) this->pairing_code_.assign(code->begin(), code->end());
  else this->pairing_code_.clear();
  this->last_failed_pairing_at_.reset();
  companion_runtime_registry().primary().set_mac_update_required(false);
  // Revoking trust also clears each computer's lock. Ordinary disconnects
  // retain it.
  this->defer([this, revoked_ids = std::move(revoked_ids), show_on_display] {
    for (const auto &id : revoked_ids) {
      companion_reset_computer_runtime(id);
      companion_set_computer_connected(id, false);
      companion_release_computer_runtime(id);
      this->forget_computer_epoch_(id);
    }
    screen_lock_set_mac_locked(false);
    companion_set_timezone_id("");
    if (auto handler = companion_pairing_changed_notice_handler())
      handler();
    if (show_on_display) {
      if (auto handler = companion_show_pairing_code_handler())
        handler();
    }
  });
  for (const int socket_fd : previous_sockets) {
    if (socket_fd < 0) continue;
    if (xTaskGetCurrentTaskHandle() == this->server_task_.load())
      this->send_on_server_(socket_fd, "{\"type\":\"error\",\"protocol\":" +
        std::to_string(COMPANION_PROTOCOL_VERSION) + ",\"code\":\"pairing_reset\"}");
    httpd_sess_trigger_close(this->server_, socket_fd);
  }
  return true;
}

void begin_companion_pairing() { if (global_companion_service) global_companion_service->begin_pairing(); }
std::string companion_pairing_code() { return global_companion_service ? global_companion_service->pairing_code() : ""; }
bool companion_pairing_active() { return global_companion_service && global_companion_service->pairing_active(); }
void revoke_companion_pairing() { if (global_companion_service) global_companion_service->revoke_pairing(); }
bool revoke_companion_credential(const std::string &computer_id) {
  return global_companion_service && global_companion_service->revoke_credential(computer_id);
}
void request_app_icon(const std::string &application_id, const std::string &computer_id) {
  if (!safe_application_id(application_id)) return;
  {
    std::lock_guard<std::mutex> lock(app_icon_state_mutex);
    if (std::find(app_icon_requests.begin(), app_icon_requests.end(), application_id) == app_icon_requests.end())
      app_icon_requests.push_back(application_id);
  }
  app_icon_store().begin();
  app_icon_store().add_reference(application_id);
  if (global_companion_service)
    global_companion_service->request_app_icon(application_id, computer_id);
}
void sync_app_icon_references(const std::vector<std::string> &application_ids) {
  std::vector<std::string> references;
  for (const auto &id : application_ids) {
    if (!safe_application_id(id)) continue;
    if (std::find(references.begin(), references.end(), id) == references.end()) references.push_back(id);
  }
  {
    std::lock_guard<std::mutex> lock(app_icon_state_mutex);
    app_icon_requests = references;
    requested_app_icons.clear();
  }
  app_icon_store().begin();
  app_icon_store().set_references(references);
  if (global_companion_service) for (const auto &id : references)
    global_companion_service->request_app_icon(id);
}
bool clear_companion_app_icon_cache() {
  auto &store = app_icon_store();
  if (!store.begin() || !store.clear_cache()) return false;
  if (global_companion_service) global_companion_service->refresh_app_icons_after_cache_clear();
  std::vector<std::string> references;
  {
    std::lock_guard<std::mutex> lock(app_icon_state_mutex);
    references = app_icon_requests;
  }
  sync_app_icon_references(references);
  return true;
}

}  // namespace esphome::companion

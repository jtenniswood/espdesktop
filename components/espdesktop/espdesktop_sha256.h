#pragma once

#include <cstddef>
#include <cstdint>
#include <esp_idf_version.h>

#if ESP_IDF_VERSION_MAJOR >= 6
#include <psa/crypto.h>
#else
#include <mbedtls/sha256.h>
#endif

namespace espdesktop {

inline int sha256(const uint8_t *data, size_t size, uint8_t *digest) {
#if ESP_IDF_VERSION_MAJOR >= 6
  size_t written = 0;
  return psa_hash_compute(PSA_ALG_SHA_256, data, size, digest, 32, &written);
#else
  return mbedtls_sha256(data, size, digest, 0);
#endif
}

}  // namespace espdesktop

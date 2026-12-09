#pragma once

#include <string_view>

namespace espdesktop {
inline constexpr char DEFAULT_BROWSER_APP_ICON_ID[] = "system.default_browser";
inline constexpr char HTTP_BROWSER_APP_ICON_ID[] = "system.default_browser.http";

inline bool is_browser_app_icon(std::string_view id) {
  return id == DEFAULT_BROWSER_APP_ICON_ID || id == HTTP_BROWSER_APP_ICON_ID;
}
}

#pragma once

// Shared lifecycle driver for Subpage navigation cards. The grid still lays
// out child cards; this driver owns the parent visual, parent indicators,
// screen target registration, navigation click, and target cleanup.
// Contract coverage marker: "subpage".

namespace espdesktop::cards {

inline bool navigation_driver_matches(const Context &context) {
  return context.runtime.driver == card_runtime::CardDriverId::SUBPAGE;
}

inline bool navigation_driver_owns_subpage(
    const Context &context, const ParsedCfg &config) {
  return navigation_driver_matches(context) || companion_app_shortcuts_enabled(config);
}

inline bool navigation_driver_parent_sensor_state_enabled(const ParsedCfg &, const Context &) { return false; }

inline bool navigation_driver_parent_companion_stat_state_enabled(
    const ParsedCfg &config, const Context &context) {
  return navigation_driver_matches(context) &&
         subpage_companion_stat_config(config);
}

inline bool navigation_driver_parent_text_state_enabled(const ParsedCfg &, const Context &) { return false; }

inline bool navigation_driver_parent_entity_state_enabled(const ParsedCfg &, const Context &) { return false; }

inline bool navigation_driver_aggregates_child_state(const ParsedCfg &, const Context &) { return false; }

inline bool navigation_driver_parent_has_alt_icon(
    const ParsedCfg &config, const Context &context) {
  return navigation_driver_matches(context) &&
         !config.icon_on.empty() && config.icon_on != "Auto";
}

inline const char *navigation_driver_parent_icon_on(
    const ParsedCfg &config, const Context &context) {
  return navigation_driver_parent_has_alt_icon(config, context)
    ? find_icon(config.icon_on.c_str()) : nullptr;
}

inline const char *navigation_driver_parent_icon_off(
    const ParsedCfg &config, const Context &context) {
  if (!navigation_driver_parent_has_alt_icon(config, context)) return nullptr;
  return (config.icon.empty() || config.icon == "Auto")
    ? "\U000F024B" : find_icon(config.icon.c_str());
}

inline bool navigation_driver_setup_visual(
    BtnSlot &slot, const ParsedCfg &config, const Context &context,
    const GridConfig &grid, const DisplayProfile &display) {
  if (!navigation_driver_matches(context)) return false;
  if (navigation_driver_parent_companion_stat_state_enabled(config, context)) {
    setup_subpage_parent_state_card(
      slot, config, display_sensor_font(display),
      grid.subpage_chevrons_enabled, grid.subpage_chevron_x,
      grid.subpage_chevron_y, grid.subpage_chevron_text_width_percent);
    const std::string unit = trim_display_unit(
      config.unit.empty() ? subpage_companion_stat_default_unit(config.entity) : config.unit);
    lv_label_set_display_text(slot.icon_lbl, find_icon(companion_metric_icon(config.entity)));
    lv_obj_clear_flag(slot.icon_lbl, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(slot.sensor_container, LV_OBJ_FLAG_HIDDEN);
    companion_track_metric_card(
      slot.btn, slot.text_lbl, nullptr, config.entity, unit,
      parse_precision(config.precision), true,
      !cfg_option_token_present(config.options, "stat_labels_off"));
  } else {
    ParsedCfg folder = config;
    folder.entity.clear();
    folder.sensor.clear();
    setup_toggle_visual(slot, folder);
    const std::string artwork = configured_card_artwork(config);
    if (!artwork.empty()) {
#ifdef USE_COMPANION
      companion_set_card_icon_image(slot, artwork, true);
      esphome::companion::request_app_icon(artwork);
#endif
    } else if (apple_shortcuts_navigation_card(config) &&
        (config.icon.empty() || config.icon == "Auto" || config.icon == "Flash")) {
      lv_label_set_display_text(slot.icon_lbl, find_icon("Flash"));
#ifdef USE_COMPANION
      companion_set_card_icon_image(slot, APPLE_SHORTCUTS_APP_ID, true);
#endif
    }
  }
  apply_instant_button_feedback(slot.btn);
  return true;
}

inline bool navigation_driver_attach_interaction(
    BtnSlot &, const ParsedCfg &, const Context &context) {
  return navigation_driver_matches(context);
}

inline bool navigation_driver_refresh_layout(
    BtnSlot &slot, const ParsedCfg &, const Context &context,
    const GridConfig &grid) {
  if (!navigation_driver_matches(context)) return false;
  set_subpage_chevron_visible(
    slot, grid.subpage_chevrons_enabled, grid.subpage_chevron_x,
    grid.subpage_chevron_y, grid.subpage_chevron_text_width_percent);
  return true;
}

inline bool navigation_driver_cleanup(
    BtnSlot &slot, const ParsedCfg &, const Context &context) {
  if (!navigation_driver_matches(context)) return false;
  if (slot.btn) lv_obj_set_user_data(slot.btn, nullptr);
  return true;
}

struct NavigationDriverParentState {
  bool *has_sensor = nullptr;
  bool *sensor_text_mode = nullptr;
  bool *has_icon_on = nullptr;
  const char **icon_off = nullptr;
  const char **icon_on = nullptr;
};

inline bool navigation_driver_bind_main(
    BtnSlot &slot, const ParsedCfg &config, const Context &context,
    const NavigationDriverParentState &) {
  if (!navigation_driver_matches(context)) return false;

  if (navigation_driver_parent_companion_stat_state_enabled(config, context)) {
    const std::string unit = trim_display_unit(
      config.unit.empty() ? subpage_companion_stat_default_unit(config.entity) : config.unit);
    lv_label_set_display_text(slot.icon_lbl, find_icon(companion_metric_icon(config.entity)));
    lv_obj_clear_flag(slot.icon_lbl, LV_OBJ_FLAG_HIDDEN);
    lv_obj_add_flag(slot.sensor_container, LV_OBJ_FLAG_HIDDEN);
    companion_track_metric_card(
      slot.btn, slot.text_lbl, nullptr, config.entity, unit,
      parse_precision(config.precision), true,
      !cfg_option_token_present(config.options, "stat_labels_off"));
    return true;
  }

  return true;
}

// Nested folders keep the same local/Mac data binding as home folders.
inline bool navigation_driver_bind_subpage(
    BtnSlot &slot, const ParsedCfg &config, const Context &context) {
  if (!navigation_driver_matches(context)) return false;
  return navigation_driver_bind_main(slot, config, context, {});
}

struct NavigationDriverChildIndicators {
  bool child_was_on[MAX_SUBPAGE_ITEMS] = {};
  int parent_on_count[MAX_SUBPAGE_ITEMS] = {};
  int next_child = 0;
};

inline void navigation_driver_reset_child_indicators(
    NavigationDriverChildIndicators &state) {
  memset(state.child_was_on, 0, sizeof(state.child_was_on));
  memset(state.parent_on_count, 0, sizeof(state.parent_on_count));
  state.next_child = 0;
}

inline void navigation_driver_add_child_indicator(
    NavigationDriverChildIndicators &, BtnSlot &, int,
    const ParsedCfg &, const Context &, const std::string &,
    bool (*)(esphome::StringRef) = is_entity_on_ref) {}

inline bool navigation_driver_own_subpage(
    BtnSlot &parent_slot, const ParsedCfg &config, const Context &context,
    int slot_number, int display_order, lv_obj_t *screen) {
  if (!navigation_driver_owns_subpage(context, config)) return false;
  const std::string kind = companion_app_shortcuts_enabled(config)
    ? "app_shortcuts"
    : normalize_subpage_kind(cfg_option_value(config.options, "subpage_kind"));
  navigation_register_subpage(
    slot_number, display_order,
    kind,
    screen);
  navigation_find_slot(slot_number)->owner_button = parent_slot.btn;
  return true;
}

inline bool navigation_driver_handle_main_click(
    const Context &context, const ParsedCfg &, lv_obj_t *button) {
  if (!navigation_driver_matches(context)) return false;
  const auto started = esphome::millis();
  lv_obj_t *screen = navigation_screen_for_button(button);
  if (screen) {
    navigation_begin_page_open(screen, started);
    lv_scr_load_anim(screen, LV_SCR_LOAD_ANIM_NONE, 0, 0, false);
    refresh_visible_image_cards();
  }
  return true;
}

}  // namespace espdesktop::cards

inline bool navigation_handle_button_press(const ParsedCfg &config, int slot_num,
                                          lv_obj_t *button) {
  const auto context = card_runtime_context(config);
  const bool subpage = espdesktop::cards::navigation_driver_matches(context);
  const bool app_subpage = companion_app_shortcuts_enabled(config) &&
    companion_app_subpage_opens_on_press(config.entity);
  if (!button || (!subpage && !app_subpage)) return false;
  // The selected driver opens the page after consuming the touch. Check the
  // owner here without building it early, so first-draw timing includes the build.
  const auto &entries = navigation_subpages();
  if (std::none_of(entries.begin(), entries.end(), [&](const auto &entry) {
        return entry.owner_button == button;
      })) return false;
  if (subpage) {
    navigation_consume_touch_press(button);
    espdesktop::cards::navigation_driver_handle_main_click(context, config, button);
  } else {
    consume_button_touch_press(button);
    espdesktop::cards::basic_action_driver_handle_main_click(context, config, slot_num, button);
  }
  return true;
}

# Card Type Map

Use this map when adding or changing a card type. It points to the first file a
maintainer or tool should inspect, then calls out the shared behavior that often
needs matching changes.

All card types also share these core files:

- Contract source: `product/v2/card_contract.json`
- Web parser/serializer: `src/webserver/application/config_codec.ts`
- Firmware parser: `components/espdesktop/button_grid_config.h`
- Firmware setup and binding: `components/espdesktop/button_grid_grid.h`
- Generated contract outputs:
  `src/webserver/generated/card_contract.ts`,
  `components/espdesktop/button_grid_contract_generated.h`, and
  `docs/generated/cards/capabilities.md`

## Check Key

| Key | Command | Use when |
|---|---|---|
| Contract | `npm run check:card-contract-outputs` | Card metadata, labels, defaults, domains, picker grouping, generated contract files |
| Generated | `npm run check:generated` | Any source change that should rebuild generated web, firmware, or docs output |
| Codec | `npm run check:web-smoke` | Web settings, preview, saved config, import/export, compact config shape |
| Types | `npm run check:types` | TypeScript model or generated typed-contract changes |
| Parser | `npm run check:firmware-parser` | Firmware saved-config parsing, options preservation, aliases, legacy config |
| Runtime | `npm run check:firmware-card-runtime` | Shared card modes, service mappings, generated contract access |
| HA | `npm run check:firmware-ha-bindings` | Home Assistant subscriptions, actions, response callbacks, reconnect behavior |
| Modals | `npm run check:firmware-modals` | Full-screen overlays, modal lifecycle, nested modal behavior |
| Backup | `npm run check:backup-contract` | Backup import/export shape changes |
| Model | `npm run check:model-contract` | Web model contract changes |

<!-- BEGIN GENERATED CARD TYPE MAP -->
## Generated Public Documentation Map

The generated card contract and the public documentation mapping define this table. Regenerate it with `python3 scripts/check_dev_docs.py --update`.

| Public card page | Covered saved type |
| --- | --- |
| [timers.md](../docs/card-types/timers.md) | `timer` |
| [switches.md](../docs/card-types/switches.md) | `(empty)` |
| [vacuum.md](../docs/card-types/vacuum.md) | `vacuum` |
| [lawn-mower.md](../docs/card-types/lawn-mower.md) | `lawn_mower` |
| [alarms.md](../docs/card-types/alarms.md) | `alarm` |
| [alarms.md](../docs/card-types/alarms.md) | `alarm_action` |
| [climate.md](../docs/card-types/climate.md) | `climate` |
| [climate.md](../docs/card-types/climate.md) | `climate_control` |
| [covers.md](../docs/card-types/covers.md) | `cover` |
| [doors-windows.md](../docs/card-types/doors-windows.md) | `door_window` |
| [presence.md](../docs/card-types/presence.md) | `presence` |
| [fans.md](../docs/card-types/fans.md) | `fan_direction` |
| [fans.md](../docs/card-types/fans.md) | `fan_oscillate` |
| [fans.md](../docs/card-types/fans.md) | `fan_preset` |
| [fans.md](../docs/card-types/fans.md) | `fan_speed` |
| [fans.md](../docs/card-types/fans.md) | `fan_control` |
| [fans.md](../docs/card-types/fans.md) | `fan_switch` |
| [garage-doors.md](../docs/card-types/garage-doors.md) | `garage` |
| [gates.md](../docs/card-types/gates.md) | `gate` |
| [lights.md](../docs/card-types/lights.md) | `light_brightness` |
| [lights.md](../docs/card-types/lights.md) | `light_switch` |
| [lights.md](../docs/card-types/lights.md) | `light_temperature` |
| [lights.md](../docs/card-types/lights.md) | `light_control` |
| [locks.md](../docs/card-types/locks.md) | `lock` |
| [media.md](../docs/card-types/media.md) | `media` |
| [buttons.md](../docs/card-types/buttons.md) | `push` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_app_volume` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_output_volume` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_input_device` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_input_volume` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_output_mute` |
| [apps.md](../docs/mac-controls/apps.md) | `companion_input_mute` |
| Pending release | `companion_cough` |
| Pending release | `companion_obs_cough` |
| [index.md](../docs/index.md) | `companion_mac_lock` |
| [sound.md](../docs/card-types/sound.md) | `companion_end_call` |
| [index.md](../docs/index.md) | `companion` |
| [sliders.md](../docs/card-types/sliders.md) | `slider` |
| [subpages.md](../docs/features/subpages.md) | `subpage` |
| [weather.md](../docs/card-types/weather.md) | `weather` |
| [cameras.md](../docs/card-types/cameras.md) | `image` |
| [weather.md](../docs/card-types/weather.md) | `weather_forecast` |

## Generated Matrix

This table is generated from the card contract and typed `registry.register(...)` calls in `src/webserver/cards/`, and matching firmware header references under `components/espdesktop/`.

| Type | Label | Web file | Firmware references | Entity domains | Subpages | Options | Status | Key checks |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `timer` | Timer | `src/webserver/cards/timer.ts` | `components/espdesktop/button_grid_card_runtime.h` | `timer` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `(empty)` | Switch | `src/webserver/cards/switch.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_media_config.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `light`, `switch`, `input_boolean`, `fan` | Yes | Large Active Display Numbers; Confirmation Required: default, off, on, both; On State Pattern: default, stripes; Message; Confirm Button; Cancel Button | Hidden | Contract, Codec, Parser, HA, Backup |
| `vacuum` | Vacuum | `src/webserver/cards/vacuum.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | `vacuum` | Yes | Type: status, start_stop, start_dock, dock, pause_resume, clean_spot, locate, clean_area | Hidden | Contract, Codec, Parser, HA, Backup |
| `lawn_mower` | Lawn Mower | `src/webserver/cards/lawn_mower.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | `lawn_mower` | Yes | Type: status, start_mowing, dock, pause_resume | Hidden | Contract, Codec, Parser, HA, Backup |
| `alarm` | Alarm | `src/webserver/cards/alarm.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `alarm_control_panel` | Yes | Type: control_panel, away, home, night, vacation, disarm; PIN required for arming; PIN required for disarming; Visible Actions: away, home, night, vacation, disarm; Icon Display: static, status; Label Display: name, status | Hidden | Contract, Codec, Parser, HA, Modals, Backup |
| `alarm_action` | Alarm | `src/webserver/cards/alarm.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `alarm_control_panel` | Yes | None | Hidden | Contract, Codec, Parser, HA, Modals |
| `climate` | Climate | `src/webserver/cards/climate.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | `climate` | Yes | Label Display: label, status, actual, target; Icon & Temperatures: icon, actual, target; Temperature Step: 1, 0.5; Large Temperature Numbers | Hidden | Contract, Codec, Parser, HA, Modals, Backup |
| `climate_control` | All Controls | `src/webserver/cards/climate.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | `climate` | Yes | Label Display: label, status, actual, target; Icon & Temperatures: icon, actual, target; Temperature Step: 1, 0.5; Large Temperature Numbers; Visible Tabs | Hidden | Contract, Codec, Parser, HA, Modals, Backup |
| `cover` | Cover | `src/webserver/cards/slider.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_grid.h`, `components/espdesktop/button_grid_sliders.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `cover` | Yes | Type: modal, default, tilt, toggle, open, close, stop, set_position; Position; Visible Tabs: position, controls, tilt, presets | Hidden | Contract, Codec, Parser, HA, Backup |
| `door_window` | Doors & Windows | `src/webserver/cards/door_window.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `binary_sensor`, `sensor` | Yes | Lit When Open | Hidden | Contract, Codec, Parser, HA, Backup |
| `presence` | Presence | `src/webserver/cards/presence.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `binary_sensor`, `sensor`, `text_sensor` | Yes | Lit When Detected | Hidden | Contract, Codec, Parser, HA, Backup |
| `fan_direction` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `fan_oscillate` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `fan_preset` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `fan_speed` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `fan_control` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | Light Entity; Visible Tabs: power, speed, preset, oscillation, direction, light | Hidden | Contract, Codec, Parser, HA, Backup |
| `fan_switch` | Fans | `src/webserver/cards/fan.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `fan` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `garage` | Garage Door | `src/webserver/cards/garage.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `cover` | Yes | Interaction: default, open, close; Display: label, status; Confirmation Required: default, off, on, both; Message; Confirm Button; Cancel Button | Hidden | Contract, Codec, Parser, HA, Backup |
| `gate` | Gate | `src/webserver/cards/gate.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `cover` | Yes | Interaction: default, open, close, stop; Display: label, status | Hidden | Contract, Codec, Parser, HA, Backup |
| `light_brightness` | Lights | `src/webserver/cards/slider.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `light` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `light_switch` | Lights | `src/webserver/cards/switch.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `light` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `light_temperature` | Lights | `src/webserver/cards/light_temperature.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | `light` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `light_control` | Lights | `src/webserver/cards/light_temperature.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `light` | Yes | Visible Tabs: power, brightness, temperature, color | Hidden | Contract, Codec, Parser, HA, Backup |
| `lock` | Lock | `src/webserver/cards/lock.ts` | `components/espdesktop/button_grid_access_cards.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | `lock` | Yes | Type: default, lock, unlock | Hidden | Contract, Codec, Parser, HA, Backup |
| `media` | Media | `src/webserver/cards/media.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `media_player` | Yes | None | Hidden | Contract, Codec, Parser, HA, Modals, Backup |
| `push` | Trigger | `src/webserver/cards/push.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_cards.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `companion_app_volume` | App Volume | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_sliders.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_output_volume` | Volume | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_input_device` | Input per device level | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_input_volume` | Volume | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_output_mute` | Mute | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_input_mute` | Input State | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_cough` | Cough | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_actions.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_obs_cough` | OBS Input Cough | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_actions.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_mac_lock` | Lock Machine | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_cards.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | None | Visible | Contract, Codec, Parser, Backup |
| `companion_end_call` | End Call | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_cards.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | Confirmation Required | Visible | Contract, Codec, Parser, Backup |
| `companion` | Companion | `src/webserver/cards/companion.ts` | `components/espdesktop/button_grid_actions.h`, `components/espdesktop/button_grid_basic_action_driver.h`, `components/espdesktop/button_grid_card_runtime.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_grid.h`, `components/espdesktop/button_grid_subpages.h` | None | Yes | App Subpage; Large Sensor Numbers; Show capacity label | Visible | Contract, Codec, Parser, Backup |
| `slider` | Legacy Slider | `src/webserver/cards/slider.ts` | `components/espdesktop/button_grid_card_runtime.h`, `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_numeric_selectable_driver.h`, `components/espdesktop/button_grid_sliders.h` | `light`, `fan`, `number`, `input_number` | Yes | None | Hidden | Contract, Codec, Parser, HA |
| `subpage` | Subpage | `src/webserver/cards/subpage.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_grid.h`, `components/espdesktop/button_grid_navigation_driver.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | None | Yes | Subpage Connector: default, mac_companion; Subpage Type: default, switch, lights, climate, presence, media, alarm, cover, garage, gate, lock, vacuum, lawn_mower, weather, sensor, image, companion_stat, apple_shortcuts, obs_transitions, obs_sources, obs_audio, obs_scenes, obs_studio_control; Transition visibility and order; Source visibility and order; Audio slider visibility and order; Scene visibility and order; Large State Numbers | Visible | Contract, Codec, Parser, Backup |
| `weather` | Weather | `src/webserver/cards/weather.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h`, `components/espdesktop/retired_home_assistant_cards.h` | `weather`, `sensor`, `input_number` | Yes | Type: default, today, tomorrow, daily, wind, rainfall; Wind Source: weather, sensors; Rainfall Source: sensor, forecast | Hidden | Contract, Codec, Parser, HA, Backup |
| `image` | Camera Card | `src/webserver/cards/image.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `camera`, `image` | Yes | None | Hidden | Contract, Codec, Parser, HA, Modals, Backup |
| `weather_forecast` | Weather Forecast | `src/webserver/cards/weather_forecast.ts` | `components/espdesktop/button_grid_config_parser.h`, `components/espdesktop/button_grid_subpages.h`, `components/espdesktop/button_grid_card_runtime.h` | `weather` | Yes | None | Hidden | Contract, Codec, Parser, HA |
<!-- END GENERATED CARD TYPE MAP -->

Camera refresh defaults to Off. Periodic refresh applies to the expanded view at 5, 10 or 30 seconds. On activity uses a binary sensor or event entity and refreshes visible images every five seconds for 30 seconds, extending the window after another activation. Hidden pages, other modals and screensavers stop downloads without replaying old activity on return. Home Assistant image entities refresh on image-update timestamp changes rather than credential rotation; errors retain the last image and back off. Companion web-app icon loading retains its existing behavior.

Image-entity unavailable states clear the revision baseline. Recovery with the same timestamp still requests a fresh image; repeated healthy timestamps remain deduplicated for subscription callbacks and retained-state reads.

Camera and media Cover Art cards can use rectangular and larger spans that fit
the active display grid. The editor size menu and saved-config normalization
use the grid bounds; Wi-Fi sharing retains its separate size allow-list.

On a 3×3 square grid, ordinary and Companion cards also support 3×2 and 2×3 spans. Wi-Fi sharing keeps its separate square-only rules.

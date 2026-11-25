---
title: Supported EspDesktop Mac controls by release
description: Check which touchscreen actions EspDesktop v1.2.6 offers, what permissions they need, and where older statistics and volume cards fit.
---

# Supported EspDesktop Mac controls

For current card choices across macOS and Windows, see [Adding a card](/features/adding-a-card#which-cards-work-with-my-computer).

## EspDesktop v1.2.6 reference

The table describes the public controls in [EspDesktop v1.2.6](https://github.com/jtenniswood/espdesktop/releases/tag/v1.2.6) on the Guition 4848S040. Use the Mac app and firmware from the same release.

| Control | What it does | Setup |
| --- | --- | --- |
| Applications | Open an approved app or bring it to the front. | [Approve the app in EspDesktop](/mac-controls/apps#choose-apps-in-the-mac-app). |
| Finder folders | Open an approved folder. | [Add the folder in the Mac app](/mac-controls/folders). |
| Websites | Open a website from a touchscreen tile. | [Add the website in the display editor](/mac-controls/websites). |
| Keyboard shortcuts | Send a key combination to the active Mac app. | [Enable Accessibility for EspDesktop](/mac-controls/shortcuts#allow-accessibility-access). |
| Lock Machine | Lock the paired Mac. | [Enable Accessibility and add a Lock Machine tile](/mac-controls/security). |
| Subpages | Group controls behind a tile or show a page for the active app. | [Create a subpage in the display editor](/features/subpages). |

## Mac statistics and audio controls {#mac-statistics-and-volume}

The v1.2.6 card picker omits Mac statistics and dedicated Mac volume controls. An older layout can still contain settings for a previously saved card. If the editor marks it unavailable, [replace or remove it](/getting-started/troubleshooting#a-card-does-not-work). Keep a backup of the original layout if you plan to return to its original firmware release.

[App Volume](/card-types/sound#app-volume) provides a slider for an individual enabled app on macOS 14.2 or later. [Sound cards](/card-types/sound) control the default audio devices or the level of a specific microphone. Check the [release notes](https://github.com/jtenniswood/espdesktop/releases) for versions that include these controls.

For setup on newer firmware, see [Stats](/features/adding-a-card#show-system-stats).

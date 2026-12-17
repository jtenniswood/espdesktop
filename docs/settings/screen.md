---
title: EspDesktop Screen Settings
description: Adjust the touchscreen’s appearance, brightness, rotation, companion sleep and night schedule.
---

# Screen settings

Choose **Customize Display** from the EspDesktop menu bar icon, or open the display’s local address in your browser. Select the **Screen** tab to change how the touchscreen looks and behaves.

Choose **Apply Configuration** at the bottom of the tab when you’re ready to restart the display and apply your changes.

<a href="/images/web-editor-screen-settings.png"><picture><source type="image/avif" srcset="/images/web-editor-screen-settings-480.avif 480w, /images/web-editor-screen-settings-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/web-editor-screen-settings.png" alt="Screen tab showing Appearance, Display, and Sleep &amp; Schedule settings" width="1694" height="2160" loading="lazy"></picture></a>

## Appearance

- **Active Colour** sets the accent colour.
- **App Subpages** controls whether keyboard shortcut pages open when an app comes into focus and what happens when you switch apps. See [app page behaviour](/features/subpages#app-page-behavior).
- **Theme** offers Dark, Light or Automatic. Automatic follows sunrise and sunset or times you set.
- **Clock Bar** shows or hides the status bar on the home screen.

## Display

- **Backlight** controls brightness. Choose **Manual** for a fixed level, **Automatic** to follow sunrise and sunset, or **Timed** to set your own dawn and dusk times. Automatic and Timed let you set separate day and night levels.
- **Rotation** turns the interface by 0°, 90°, 180° or 270° to match how the display is mounted. The 4-inch Guition S3 offers 0° and 180°. On that panel, a saved 90° or 270° setting opens at the standard 0° mounting orientation after an upgrade.

### Adjust your computer’s screen brightness {#mac-display-brightness}

Use a paired 4-inch Guition 4848S040 with the EspDesktop app and display firmware from the same release that supports these cards. The **Backlight** setting above adjusts the EspDesktop touchscreen itself.

1. In the display editor, open **Layout** and select **+** in an empty spot.
2. Under **Companion**, choose **Display brightness** for a 0–100% slider, or **Screen brightness** for a button. For a button, select **Screen Brighter** or **Screen Dimmer** under **Screen brightness action**.
3. Select **Save**. To add both buttons, repeat with another empty spot.

The slider updates when you change brightness on your computer. Each button tap requests a 10-point change. On Windows, the button moves to the next supported level if the built-in screen has wider steps.

- **Windows** uses the built-in screen when Windows exposes its brightness. Otherwise, it uses the primary monitor if it supports DDC/CI brightness control. If your external monitor has a DDC/CI setting in its own menu, enable it and make that monitor your main display in Windows.
- **macOS** uses the main display when macOS exposes its brightness.

The cards are unavailable when the app disconnects or the computer cannot report brightness for a supported screen. Unlock the paired computer before using the controls.

## Sleep & Schedule

### Screen Saver

When your paired computer locks or the panel detects that the companion app has disconnected, both delays start together.

- **Dim screen after** defaults to **30 seconds**.
- **Turn screen off after** defaults to **1 minute**.
- **Dimmed Screen Brightness** defaults to **10%** and applies at any time of day.

Choose **Never** in either dropdown to skip that action. Unlock the computer or reconnect the app while the computer is unlocked to wake the panel. A tap also wakes it and restarts both delays while the computer is still locked or disconnected.

### Night Schedule

Night Schedule takes priority over Screen Saver during its configured hours. It can dim the screen, turn it off, or show a clock with an optional date. It is off on new displays. If you enable it with the preset hours and brightness, the screen dims to **15%** from **7:00 PM to 7:00 AM** in the display’s local time.

When Night Schedule uses **Screen Off**, set **When Woken, Idle Time to Screen Off** and **When Woken, Screen Brightness** to control how long and how brightly the screen wakes after a tap. The defaults are one minute and 10%.

### Computer screen lock {#mac-screen-lock}

When EspDesktop is connected, locking your computer also locks the touchscreen controls. The display shows **Locked** while its backlight is on. Unlock your computer to use the display again.

<picture>
  <source type="image/avif" srcset="/images/display-locked-with-mac-640.avif">
  <img src="/images/display-locked-with-mac.jpg" alt="EspDesktop display showing a lock icon and the message ‘Unlock your Mac to use this screen’" width="640" height="640" loading="lazy" decoding="async">
</picture>

---
title: Screen Saver
description: Set when your EspDesktop panel dims and turns off after your computer locks or disconnects.
---

# Screen Saver

Pair the EspDesktop companion app with your panel, then open **Screen > Sleep & Schedule > Screen Saver** in the panel’s web settings. [Screen settings](/settings/screen#sleep-schedule)

## Set the delays

| Setting | Default | What it controls |
| --- | --- | --- |
| **Dim screen after** | 30 seconds | How long the panel waits before dimming. |
| **Turn screen off after** | 1 minute | How long the panel waits before turning off the backlight. |
| **Dimmed Screen Brightness** | 10% | The brightness while dimmed, at any time of day. |

Both delays count from the moment the panel detects that the computer is locked or the companion app has disconnected. With the defaults, the panel dims at 30 seconds and goes dark at 1 minute, measured from the same event. Choose **Never** in either dropdown to skip that action. For a dimmed screen that stays on, set **Turn screen off after** to **Never**.

## Wake the panel

Unlock the computer or reconnect the companion app while the computer is unlocked. You can also tap the panel once to wake it. If the computer is still locked or the app is still disconnected, both delays start again. The panel’s controls stay locked after a computer lock until the companion app reports an unlock.

## If the panel dims or wakes at an unexpected time

Check that the panel is paired and that the companion app is connected before testing with a computer lock. If the app loses its network connection, the delays start once the panel detects the disconnect. During scheduled hours, Night Schedule controls the display. Its own **Dimmed Screen Brightness** setting applies when you select **Screen Dimmed** there. [Night Schedule](/features/screen-schedule)

## Updating from an older screensaver

The previous idle timer and action choices are replaced by the lock and disconnect delays. The new delays start at their defaults and the slider uses your saved single dimmed brightness level. If you used the full-screen clock, choose **Clock** under **Night Schedule** and enable **Show date** if wanted.

### Home Assistant wake {#wake-from-home-assistant}

Use the touchscreen to wake the panel.

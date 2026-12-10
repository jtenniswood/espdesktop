---
title: Diagnostics
description: Enable EspDesktop Diagnostics, capture a screenshot of your display, and download recent device logs.
---

# Diagnostics

Open **System > Diagnostics** in the display’s web editor using its local network address, then turn on **Enable Diagnostics**. It’s off by default and remembers your choice across restarts. The tools are available on all EspDesktop displays with firmware that supports Diagnostics.

## Capture the Screen

1. Wake the physical display and open the page or popup you want to capture.
2. In Diagnostics, choose **Capture current frame** to preview what the display is showing.
3. Choose **Download capture** to save a PNG at the display’s native resolution. You can also right-click the preview and choose your browser’s **Save Image As** option.

If the panel goes to sleep, wake it and capture again.

## Export Device Logs

1. Enable Diagnostics before reproducing the problem you want to report.
2. Once the problem occurs, choose **Export device logs** to download `espdesktop-device-logs.txt`.

The export includes a limited history of recent entries collected while Diagnostics was enabled during the current boot. Download the file before restarting the display or turning Diagnostics off, since both clear that history. Review screenshots and logs before sharing them, as they can show private information.

If the web editor is unreachable or you need startup logs, use **Logs & Console** in the [web installer](/screens/4848s040#set-up-espdesktop) on displays with USB serial logging. For the 4-inch Guition with USB pairing firmware, use ESPHome network logging if it is configured.

If the dashboard asks you to update the display firmware, open [System > Firmware](/settings/system#update-the-display-firmware) to check for a version that includes Diagnostics.

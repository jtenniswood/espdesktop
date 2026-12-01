---
title: EspDesktop macOS setup
description: Install EspDesktop for macOS and pair your Guition 4848S040 touchscreen.
---

# macOS setup

## Install EspDesktop

Use an **Apple silicon Mac with macOS 13 or newer**. Download the Mac app from the same EspDesktop release as your display firmware.

<p class="mac-app-download">
  <a class="docs-primary-action" href="https://github.com/jtenniswood/espdesktop/releases/latest/download/EspDesktop-latest.dmg">Download for Mac (DMG)</a>
</p>

Open the DMG, drag **EspDesktop** to **Applications**, then open it. Allow **Local Network** access if prompted. [Find an installer for older firmware](/download#macos).

## Pair your display

1. [Install the display firmware](/screens/4848s040#install) if needed, then connect the display and Mac to the same local network.
2. In EspDesktop, select your display and choose **Continue**.
3. Enter the four-letter code from the touchscreen and choose **Connect**.
4. Choose **Configure Screen** to [set up your first layout](/features/first-run).

[Get pairing help](/getting-started/troubleshooting#the-display-will-not-pair).

## Show Tailscale status

In the paired display’s web editor, add a **Stats** card and choose **Tailscale Status** under **Statistic**. The card
reads the paired Mac’s Tailscale client and shows **Status unavailable** when
EspDesktop cannot read it, including when the Mac Companion is offline.

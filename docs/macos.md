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

Use a **Tailscale Status** card to see whether your paired Mac is connected to Tailscale. Install Tailscale on that Mac and use an EspDesktop Mac app and display firmware that both support the card. EspDesktop reads the client locally, so setup requires no Tailscale API key.

1. In EspDesktop on the Mac, choose **Configure Screen** for your paired display.
2. In the web editor, open **Layout**, click **+** in an empty spot, and choose **Stats**. Open the **Companion** tab if the card picker shows tabs.
3. Under **Statistic**, choose **Tailscale Status**, then select **Save**.

Read the live status on the touchscreen. The web editor shows a sample label.

| Status | What it means |
| --- | --- |
| **Connected** | The Mac’s Tailscale client reports that it is connected. |
| **Connecting** | Tailscale is starting the connection. |
| **Disconnected** | The Mac’s Tailscale client is turned off. |
| **Sign-in or approval required** | Open Tailscale on the Mac to sign in or check whether the device needs approval. |
| **Status unavailable** | EspDesktop cannot read a current Tailscale state from the paired Mac. |

If the touchscreen shows **Status unavailable**, check that the display is connected in the EspDesktop Mac app and that Tailscale opens on the same Mac. Give the card a few seconds to update. If **Tailscale Status** is missing from the editor, check that the display has firmware that includes the card.

The card updates automatically. Use the Tailscale app on the Mac to connect or disconnect.

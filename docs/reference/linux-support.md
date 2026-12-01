---
title: Linux support
description: How to try the experimental EspDesktop Linux companion on Ubuntu Desktop or KDE Plasma.
---

# Linux support

The Linux companion is an **experimental, unsupported client** for the 4-inch Guition ESP32-S3 4848S040. It is available for testing on Ubuntu Desktop (GNOME) and KDE Plasma 6.

## Install on Ubuntu

<p v-if="$frontmatter.linuxInstallerUrl">
  <a class="docs-primary-action" :href="$frontmatter.linuxInstallerUrl">Download experimental Linux installer (.deb)</a>
</p>
<p v-else>The installer will be available here once the first release with a Linux build is published.</p>

1. On Ubuntu 24.04 LTS or newer, open the downloaded `espdesktop-companion-linux.deb` file in **App Center**. If it opens in a different app, right-click the file in **Downloads** and choose **Open With → App Center**.
2. Select **Install** and enter your password when prompted. Then open **EspDesktop Companion** from your app menu.

If your App Center version cannot open local packages, run this command from your Downloads folder:

```sh
sudo apt install ./espdesktop-companion-linux.deb
```

## Pair your display

Enter your display’s address, select **Get code from display**, then select **Pair**. Tick the applications you want the display to be able to launch. With KDE Plasma and KWin scripting, the companion can also switch to an app that is already open.

The [Linux source README](https://github.com/jtenniswood/espdesktop/tree/main/linux#readme) covers running from source, KDE Plasma dependencies, and testing.

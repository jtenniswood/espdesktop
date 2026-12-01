---
title: Linux support
description: How to try the experimental EspDesktop Linux companion on Ubuntu Desktop or KDE Plasma.
---

# Linux support

The Linux companion is an **experimental, unsupported client** for the 4-inch Guition ESP32-S3 4848S040. It is available from the project source for testing on Ubuntu Desktop (GNOME) and KDE Plasma 6. Stable EspDesktop downloads are available for macOS and Windows.

## Try the Linux companion

On Ubuntu 24.04 LTS or newer, install the dependencies and run the companion from a copy of the EspDesktop repository:

```sh
sudo apt install python3-pyqt6 qt6-wayland libglib2.0-bin
python3 linux/run.py
```

Enter your display’s address, select **Get code from display**, then select **Pair**. Tick the applications you want the display to be able to launch. With KDE Plasma and KWin scripting, the companion can also switch to an app that is already open.

The [Linux source README](https://github.com/jtenniswood/espdesktop/tree/main/linux#readme) covers dependencies for KDE Plasma, local package builds, and testing.

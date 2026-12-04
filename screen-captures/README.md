# Capture EspDesktop screens

Open **System → Diagnostics** in the display’s web editor and turn on **Enable Diagnostics**. Wake the panel and open the page or popup you want to capture. Choose **Capture current frame**, then **Download capture** to save a PNG. The [Diagnostics guide](../docs/settings/diagnostics.md) also covers log export.

## Capture from the command line

With the display awake and Diagnostics enabled, run this from the repository root:

```sh
python3 screen-captures/capture.py PANEL_ADDRESS display-home
```

This saves `screen-captures/images/display-home.png`. For a panel that requires web sign-in, use the browser to download the capture.

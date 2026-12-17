# EspDesktop for Windows

Control a Windows PC from the Guition 4848S040 EspDesktop display. The app uses standard Windows controls, follows your Windows theme, and stays in the notification area when you close Settings.

## Install EspDesktop

1. Open [GitHub Releases](https://github.com/jtenniswood/espdesktop/releases) and select the latest release that lists Windows installers under **Assets**.
2. Download the setup file ending in **x64-Setup.exe** for Intel or AMD PCs, or **arm64-Setup.exe** for Windows on Arm. If unsure, check **Settings → System → About → System type** on the PC.
3. Run the setup file. The installer is unsigned, so Windows may ask you to confirm that you trust it.
4. Open **EspDesktop** from Start. You can remove it later from **Settings → Apps → Installed apps**.

Setup installs for the current user and includes the .NET runtime. It does not need administrator access. Settings and pairing are retained across reinstalls.

## Pair and control Windows

Keep the PC and display on the same local network. In **Display**, select a nearby display or choose **Enter address manually**, then choose **Continue**. Enter the code shown on the touchscreen and choose **Connect**. If the display is already paired, confirm **Reset pairing** on the touchscreen first. If no prompt appears, open pairing from Settings on the touchscreen or choose **Open pairing webpage**. On the confirmation screen, choose **Configure screen** to open the editor or **Done** to return to Display.

For direct USB control, install USB-enabled Companion firmware. The standard firmware for the 4-inch Guition 4848S040 supports this after version 1.6.2. Use a USB data cable. In **Display**, choose **Connect by USB**, select the display’s COM port and choose **Continue**. Get the code from **Pair** on the display’s Setup screen or **Unpaired** in its Settings. Enter the code and choose **Connect**. Once paired, the display can control Windows with Wi-Fi off. Choose **Device** to manage the display in a Windows app window over USB. It uses the built-in Microsoft Edge WebView2 runtime and works with the display’s Wi-Fi off. A display connected by IP still opens its editor in your browser.

On a saved display, open the **Network** or **USB** dropdown to switch connection methods, update the network address, or change the COM port. The app keeps the existing pairing and saves the new connection once the display is verified.

Choose **Add display** to connect another display to the same PC. Each display can connect to one computer at a time. Use the individual display cards to connect, disconnect, forget, or open the editor for that display. Windows app and folder approvals are shared across all your paired displays.

In the display editor, open **System → Connectors → Companion** to check pairing with your Windows PC. You can add these controls:

- Add **Applications** cards for approved Start menu apps, with icons and active app highlighting. Shortcut presets are included for common browsers, VS Code, Cursor, Office, Notepad, Slack, Discord, Spotify, and GitHub Desktop where the app can identify them. You can create a custom shortcut for any approved app.
- Choose when an app’s shortcut subpage opens under **Screen → Appearance → App Subpages**. Shortcut pages require the matching app to be in the foreground. If Windows keeps another app in front, use the flashing taskbar button to switch to the requested app.
- Add **Folder** cards for folders you approve in Windows. File Explorer uses the firmware’s existing Finder slot, so its app subpage can also show approved folders. To revoke a folder’s approval, select the trash icon beside it in **Folders**. Folder paths stay on the PC.
- Add **Website** cards. Links use your default browser; new windows and active site highlighting work with supported browsers. Highlighting depends on the browser exposing its address bar to Windows accessibility. Some browser versions, languages, and installed web apps may not expose it.
- Add **Keyboard Shortcut** or **Lock Machine** cards. Enable **Allow keyboard shortcuts and screen lock** in the Windows app first. The editor’s Command and Control choices both map to Windows Ctrl. Option maps to Alt. Shortcuts go to an approved app in front and Windows protects apps running as administrator.
- Add statistics, speaker and microphone volume, or mute controls. Setting a volume above zero unmutes that device. The display receives basic system readings while paired. Actions are blocked while Windows is locked.
- Add OBS controls after connecting to OBS Studio on the PC. Open **Tools → WebSocket Server Settings** in OBS, enable the server, then enter its port and password on the **OBS Studio** page in EspDesktop. With current display firmware, the editor offers scenes and source visibility, mixer controls, Break, outputs, replay, Studio Mode, and Multiview.

Use **Start EspDesktop when I sign in** to keep the display connected after login. To stop the app, choose **Quit EspDesktop** from its notification area icon.

### iRacing shortcuts

With keyboard shortcuts enabled, approve iRacing in the Windows companion’s **Applications** settings. In the display editor, add an **Application** card for iRacing and enable its app subpage. The six starter cards open Lap Timing, Standings, Relative, Fuel, Pit Adjustments and In-Car Adjustments. Start an iRacing Test Drive and bring the simulator window to the foreground before tapping a shortcut. For a changed binding, edit its card and choose **Custom** to match the key you set in iRacing.

Choose **Keyboard Shortcut → Application → iRacing** to browse **General / In-Car**, **Replay Controls** and **Camera Editor**. Search by group, shortcut name or key combination. Open the matching view in iRacing before using its shortcuts. For controls that ship without a key, assign a binding in iRacing first and use a custom shortcut. Whisper and private chat commands require typing their recipient or message in iRacing.

If you used the earlier standalone iRacing test app, pair the standard Windows companion and add the iRacing application card again to pick up its Windows app ID.

The Display page shows the paired display’s name when available and its current address. If the display gets a new address on your local network, EspDesktop can rediscover it and resume the saved pairing. A new address is saved only after the display proves its identity and accepts the pairing. If a display refuses its saved pairing, select **Re-pair** on its card. Confirm **Reset pairing** on the touchscreen if asked, then enter the new code in Windows. If the prompt does not appear, unlock the touchscreen and select **Show on display**, or open **Settings → Paired** on the touchscreen. If you replace the display or its identity changes, choose **Forget** and add it again.

If **Display** says it needs a newer version of EspDesktop for Windows, get the latest Windows installer from [GitHub Releases](https://github.com/jtenniswood/espdesktop/releases). EspDesktop keeps your pairing for the updated app.

## Build and check

Use the .NET 10 SDK, Node.js 26, Python 3, and Inno Setup 6.3 or newer on Windows. The installer build bundles the editor from source. From the repository root:

```powershell
npm ci
dotnet run -c Release --project windows/EspDesktop.Tests
dotnet run -c Release --project windows/EspDesktop
./windows/EspDesktop/Packaging/Build-Installer.ps1 -Architecture x64
```

The workflow builds installers for x64 and Arm64 and installs, opens, and uninstalls each build on Windows. To try an unpublished build, download and unzip the installer artifact for your architecture from its **Windows EspDesktop** run. The test project checks the same protocol fixtures as firmware and macOS, and pairs with a simulated display over TLS. Use a Windows PC and a physical 4848S040 for discovery, actual pairing, app and folder focus, browser behavior, shortcuts, volume, lock and reconnect testing.

By default, EspDesktop checks at launch and once a day while it’s running, including in the system tray. It shows a Windows notification the first time it finds a newer stable release compatible with your PC and display protocol. Select the notification to open **Updates**, where you can also turn off automatic checks. Run the setup file from **Release downloads** to update manually. In-app installation requires an Authenticode-signed Windows app and installer with the same trusted publisher key.

### Generate a signed Windows installer

On the Windows build PC, install SignTool from the Windows SDK and make the publisher’s Windows code-signing certificate and private key available in **Current User → Personal**. Find the certificate’s thumbprint:

```powershell
Get-ChildItem Cert:\CurrentUser\My -CodeSigningCert | Select-Object Subject, Thumbprint, NotAfter
```

Save the chosen thumbprint once for your Windows account, then open a new PowerShell window:

```powershell
[Environment]::SetEnvironmentVariable('ESPDESKTOP_WINDOWS_SIGNING_THUMBPRINT', '<thumbprint>', 'User')
```

The existing installer command now uses that publisher automatically. Add `-RequireSigning` for release builds so a missing certificate stops the build. You can also pass `-SigningThumbprint` to select a certificate for a single build.

```powershell
./windows/EspDesktop/Packaging/Build-Installer.ps1 -Architecture x64 -Version 0.1.0 -RequireSigning
./windows/EspDesktop/Packaging/Build-Installer.ps1 -Architecture arm64 -Version 0.1.0 -RequireSigning
```

The build signs and timestamps the app, setup executable and uninstaller. Use the matching stable version when preparing release assets.

### Live telemetry

Use matching Windows Companion and 4848S040 firmware with telemetry support. With iRacing in a live driving session, **Fuel** shows litres remaining, **Lap Timing** shows the current lap and valid delta to the session best, and **Pit Adjustments** can show pit-road, yellow flag or chequered flag status. These buttons still open the same in-game panels. A dash indicates that the reading is unavailable.

Windows Companion checks iRacing’s local shared-memory feed and sends the values to the paired display over Wi-Fi. If iRacing is running and no live readings appear, check that memory telemetry is enabled in iRacing’s `app.ini` with `irsdkEnableMem=1`, then restart the simulator. An iRacing web API login is unnecessary.

For the rig test, compare the fuel reading with iRacing in Test Drive or an AI race, refuel, and compare again. Check that the display clears its readings back in the garage, in replay and after a Wi-Fi interruption. Confirm the lap delta uses the same reference in both displays. Compare each flag and pit status to iRacing before relying on it during a race.

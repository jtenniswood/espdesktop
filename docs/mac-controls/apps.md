---
title: Launch Apps from a Touchscreen
description: Launch approved apps and set up keyboard shortcut pages from your EspDesktop touchscreen.
---

# Launch apps

Tap an Applications card to launch an approved app or bring it to the front on your computer.

By default, one press on an app card opens both the app and its subpage. Use **Screen → Appearance → App Subpages** to open subpages when an app gains focus or after pressing its card again. [App subpage options](/features/subpages#app-page-behavior).

## Launch an app

### Approve apps in EspDesktop {#choose-apps-in-the-mac-app}

Open **Apps** in EspDesktop on your computer. To limit which apps the display can launch, turn off **All available apps** on macOS or **Allow all available apps** on Windows. Then enable the apps you want to control.

On macOS, EspDesktop finds apps in **Applications**, in the **Applications** folder inside your home folder (`~/Applications`), and on mounted external drives. External apps appear while the drive is connected. Finder aliases in either Applications folder also work.

<a href="/images/mac-app-available-apps.png"><picture><source type="image/avif" srcset="/images/mac-connector/mac_app2-480.avif 480w, /images/mac-connector/mac_app2-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/mac-app-available-apps.png" alt="EspDesktop Mac app on the Apps tab with the All available apps switch on" width="1224" height="1488" loading="lazy"></picture></a>

### Add a card in the web editor

1. In the display’s web editor, select an empty tile and choose **Applications**. If the picker shows connector tabs, look under **Companion**.

   <a href="/images/web-editor-choose-card.webp"><picture><source type="image/avif" srcset="/images/web-editor-choose-card-480.avif 480w, /images/web-editor-choose-card-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/web-editor-choose-card.webp" alt="Choose Card dialog with Applications as the first option" width="1269" height="1022" loading="lazy"></picture></a>

2. Select an approved application and choose **Save**.

The card uses the app’s friendly name by default. Enter a custom title in its settings to give the card a different name.

App artwork fills the card and hides its title. The app card uses its active fill colour while your computer reports that app is in front. Background apps use the normal fill.

App cards use the normal card theme by default. Previously saved custom backgrounds are preserved. Backgrounds are not generated from app icons.

To add Finder or File Explorer with a page of approved folders, see [Folder subpages](/mac-controls/folders#folder-subpage). On macOS, approve **Finder** in EspDesktop to use its launch card. Touching an app card sends its action immediately. With a matching current Mac app and firmware, macOS activation updates the active colour directly, without waiting for window, Finder-folder or browser-tab checks. The fill has no outline or fade. Detailed focus checks still control app subpages and keyboard shortcuts separately; touch actions and page changes do not wait for either update.

## Ready-Made app subpages

Saving an **Applications** card adds an editable subpage when EspDesktop has a keyboard shortcut template for that app. Available presets depend on the paired computer. For example, **Slack** has presets on both platforms.

1. Add an **Applications** card for an app with a keyboard shortcut template.
2. Open **App Subpage** in its card settings to choose and reorder the keyboard shortcuts.
3. Choose **Save**.

For OpenCode Desktop on Mac, the starter tiles include **New Session**, **Command Palette**, **Find Files**, and **Review Changes**. See all 12 presets in the [OpenCode shortcut reference](/reference/shortcut-presets#ai-opencode-desktop).

The page uses the same templates as the **Application** tab on a **Keyboard Shortcut** card and remains editable.

<a href="/images/web-editor-figma-subpage.png"><picture><source type="image/avif" srcset="/images/web-editor-figma-subpage-480.avif 480w, /images/web-editor-figma-subpage-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/web-editor-figma-subpage.png" alt="Figma app subpage in the web editor with a back tile and keyboard shortcuts such as Frame, Duplicate, and Copy PNG" width="1562" height="2134" loading="lazy"></picture></a>

You can [add a custom keyboard shortcut](/mac-controls/shortcuts#create-a-shortcut-card) in an empty tile on the app subpage.

For standalone pages, see [Subpages](/features/subpages). For folders, see [Open file folders](/mac-controls/folders).

When you close the last visible window of the foreground app, the display returns to Home even if the app is still running.

See [all app presets](/reference/shortcut-presets).

<span id="mac-audio"></span><span id="app-volume"></span>

See [Sound controls](/card-types/sound) to adjust speakers, microphones, or app volume on Mac and Windows.

## OBS Studio controls

See [OBS Studio controls](/obs-studio) to connect OBS and set up scenes, mixer inputs, and broadcast controls.

## YouTube Live with OBS

In the display editor, open **Screen → Appearance → App Subpages → Add OBS starter page** and choose **YouTube Live** as the layout. This option is also available during first-time OBS setup. Choose your main scene, optional second scene and OBS microphone. Put **Take Live** or **Save Replay** on the layout. Save Replay requires Replay Buffer to be enabled in OBS. If you configured a Break scene in Mac Companion, the layout includes Break and Resume. On smaller grids, some controls move to the **Controls** page.

The **OBS** card reports the local connection separately from the **YouTube** card. **Sending** means OBS has started its stream output. **Check upload** appears after sustained congestion or frame drops. After you connect YouTube monitoring, a scheduled event can show **Receiving · Waiting** when YouTube is receiving video and the event is still waiting to go live. **Live** means YouTube reports the selected event is live, with its visibility shown underneath. Check your event in YouTube Studio before publishing.

### Connect YouTube monitoring

YouTube monitoring is optional and read-only. This preview uses a Google Cloud Desktop OAuth client you create.

1. In a Google Cloud project, enable **YouTube Data API v3**. Configure the Google Auth consent screen and create an OAuth client of type **Desktop app**. If the project is in testing mode, add the Google account you'll use to the test users. Testing-mode authorizations may expire and require sign-in again. See [Google's Desktop OAuth setup](https://developers.google.com/identity/protocols/oauth2/native-app).
2. On the Mac, open **EspDesktop → Settings → OBS → YouTube Broadcast**. Enter the Desktop client ID and secret, then choose **Connect to YouTube**. Sign in to the Google account for the YouTube channel that owns the event.
3. Paste the event's YouTube watch link, Live Control Room link, or video ID. Select **Use Broadcast**. Use **Open Live Control Room** to verify that it is the correct event.
4. Rehearse with a private event and auto-start turned off. Start the OBS output, check that YouTube reports it is receiving before publishing, and verify that the status changes when the private event goes live. Use matching EspDesktop Mac and display builds.

If YouTube is unavailable or sign-in expires, verify the event in Live Control Room. You can continue using the OBS controls. Choose **Disconnect** to remove the saved Google connection from the Mac.

## Website cards {#open-a-website}

To add a tile for a web address, see [Open Websites on Your Mac](/mac-controls/websites).

---
title: Create Subpages for Apps and Controls
description: Group apps and keyboard shortcuts on your EspDesktop touchscreen, create nested subpages, and choose how app subpages open.
---

# Create subpages for apps and controls {#subpages}

Use a **Subpage** card to open a folder of related controls. Each subpage reserves one tile for **Back**, which takes you to its parent page. App subpages use the app’s large icon as their Back tile. Other subpages use an arrow and label.

**Subpage** and **Back** cards briefly light up as you tap them to change pages.

<a href="/images/espdesktop-slack-subpage.jpg"><picture><source type="image/avif" srcset="/images/espdesktop-slack-subpage-480.avif 480w, /images/espdesktop-slack-subpage-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/espdesktop-slack-subpage.jpg" alt="EspDesktop touchscreen showing the Slack subpage with shortcuts for new messages, search, and direct messages" width="1320" height="1208" loading="eager"></picture></a>

All subpages hide the top title and clock bar so the cards use the full screen. Clock Bar settings apply to the home screen only.

## App page behavior

Under **Screen → Appearance → App Subpages**, choose when the display opens an app’s subpage.

- **When the app gains focus** follows the app you switch to on your computer.
- **On app card press (default)** opens the app and its subpage with one press on the display.
- **On a second app card press** opens or switches to the app first. Once it’s active, press its card again to open the subpage.

The display returns to Home when you close the app’s last visible window, even if the app is still running. The opening mode is saved on the display and included in backups.

## Create a subpage

1. Open the display's setup page in a browser and choose the **Layout** tab.
2. Select an empty home-screen space and choose **Subpage** as the card type.
3. Give the card a label and icon if you want them.
4. Choose **Edit Subpage** in the card settings.
5. Add and arrange cards on the subpage as you would on the home screen.
6. Choose its **Back** card to return to the parent page.

<a href="/images/web-editor-subpage-home.png"><picture><source type="image/avif" srcset="/images/web-editor-subpage-home-480.avif 480w, /images/web-editor-subpage-home-960.avif 960w" sizes="(min-width: 768px) 688px, 90vw"><img src="/images/web-editor-subpage-home.png" alt="Home layout with chevrons marking app cards that have subpages and a dashed empty tile for adding a card" width="1694" height="2266" loading="lazy"></picture></a>

You can also right-click an empty space in the editor and choose **Create Subpage**.

Two levels are supported: **Home → Folder → Subpage**, including **Home → Folder → App shortcuts**. Open a folder and repeat the steps above to add the second level. Back returns to the immediate parent page. A second-level page cannot contain another subpage.

Saving a supported app card inside a folder adds its app subpage automatically. Choose **Edit Subpage** to arrange its shortcuts. The selected opening mode also applies inside folders.

In Safari’s app subpage, add **Edit Bookmarks** to open Safari’s bookmarks list or **Add Bookmark** to bookmark the current page.

Pages share the display's existing total card and saved-layout limits. A layout that exceeds them is rejected without replacing the saved layout.

Nested layouts use the new saved-layout format and require firmware with two-level support. Keep a backup before upgrading. After saving with this release, downgrading to older firmware is unsupported. The new firmware still imports older flat layouts and backups.

<span id="organise-cards"></span>

See how to [move or copy cards between Home and a subpage](/features/home#organise-cards).

## Swipe back

Swipe right from the left edge of a subpage to use its **Back** action. This also works on app subpages while the touchscreen is unlocked and showing its cards.

## Swipe-up page

The swipe-up page is **off by default**. Turn on **Screen → Swipe-up Page → Enable swipe-up page** to use it. The setting is saved across restarts and included in backups; older backups without this setting leave it off. Turning it off hides the layout editor button and keeps the page’s saved cards.

When enabled, swipe up from the bottom edge of the home screen or a card subpage to open a
separate page. A short upward swipe from the bottom edge opens it; a long drag
is not needed. Choose **Configure swipe-up page** below the display preview in the web layout editor to add cards.
On Windows, you can also open the display editor from EspDesktop while connected over USB. With the Windows companion connected, use **Keyboard Shortcut** cards to add shortcuts such as **Ctrl+W**.

It starts empty, supports ordinary cards, and cannot contain nested subpages.
Swipe down from the top edge to close it and return to the screen you came
from. Its **Close** button, marked with a cross icon, does the same. The gesture is unavailable on setup screens, screensavers and modals.
The page is saved on the display and included in backups.

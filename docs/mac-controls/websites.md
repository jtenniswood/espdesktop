---
title: Open Websites from Your Touchscreen
description: Add a Website tile and choose which browser opens it. Open links in a new tab or window on supported browsers.
---

# Open websites

A **Website** card opens a web address on your paired computer. Give a frequently used site, such as a calendar or project dashboard, its own tile on the touchscreen.

## Add a website card

1. Open the display’s setup page and select an empty tile.
2. Choose **Website**. If the picker shows connector tabs, look under **Companion**.
3. In the **Open URL** form, enter a domain such as `www.example.com` to add `https://` automatically, or enter a full `http://` or `https://` address. Leave out usernames and passwords.
4. Under **Browser**, keep **System Default** or choose an approved browser from the paired companion.
5. Under **Open in**, keep **New tab** or choose **New window**, then select **Save**.

Leave **Label** empty to show the website’s hostname, such as `www.example.com`, in both the editor and on the display.

<a href="/images/web-editor-website.jpg">
  <picture>
    <source type="image/avif" srcset="/images/web-editor-website-560.avif">
    <img src="/images/web-editor-website.jpg" alt="Open URL form with https://example.com/ entered and New tab selected" width="560" height="530" loading="lazy" decoding="async">
  </picture>
</a>

## Choose an icon

Under **Card Settings → Icon**, choose **Browser Icon** to use the icon of the browser selected for that card. This requires a companion app that supports browser icons. The card uses its custom symbol if the companion cannot supply the browser icon. To use that symbol every time, choose **Custom Icon**.

## Choose a tab or window

- **macOS** — Safari and Google Chrome support both options when EspDesktop has **Automation** permission for the browser in macOS System Settings. Other browsers follow their usual behaviour for links opened from another app.
- **Windows** — new windows and active-site highlighting depend on the browser. To highlight a site, the browser must expose its address bar to Windows accessibility.

If no browser window is open, opening a tab creates a window for it.

## Replace an older web app card

Upgrading or restoring a backup removes saved **Web App** cards. Add a **Website** card with the same address to replace one.

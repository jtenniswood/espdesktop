---
title: "EspDesktop: A touchscreen controller for Mac and Windows"
titleTemplate: :title
description: Launch apps, open websites and folders, and run keyboard shortcuts from a 4-inch touchscreen paired with the free EspDesktop app for macOS or Windows.
layout: home
pageClass: marketing-home
---

<script setup>
import HomepageDemo from './.vitepress/theme/components/HomepageDemo.vue'
import HomepageTestimonials from './.vitepress/theme/components/HomepageTestimonials.vue'
</script>

<main class="homepage">

<section class="homepage-hero" aria-labelledby="small-screen-big-shortcuts">

<div class="homepage-intro">

# Small screen. *Big shortcuts.* {#small-screen-big-shortcuts}

Put your apps, folders and favourite shortcuts on a 4-inch touchscreen. Pair it over Wi-Fi with EspDesktop for Mac or Windows.

<!-- Native fragment links move keyboard focus along with the viewport. -->
<div class="homepage-action">
  <a href="#setup" target="_self">See what you need</a> <a href="#a-look-at-the-web-editor" target="_self">Try the demo</a>
</div>

<p class="homepage-price"><strong>About $26 / £20 for the display.</strong> The app is free.</p>

</div>

<figure class="homepage-panel">
  <picture>
    <source type="image/avif" srcset="/images/espdesktop-desk-480.avif 480w, /images/espdesktop-desk-960.avif 960w" sizes="(min-width: 960px) 54vw, 100vw">
    <img src="/images/espdesktop-desk.jpg" alt="EspDesktop touchscreen beside a Mac keyboard, showing tiles for Finder, Safari, Slack and other apps" width="1320" height="1093" fetchpriority="high">
  </picture>
  <figcaption class="homepage-photo-note">Guition 4848S040</figcaption>
</figure>

</section>

<section class="homepage-shell homepage-features" aria-labelledby="what-you-can-control">

## What you can control

<div class="homepage-stories">

<article>

<figure class="homepage-story-photo">
  <picture>
    <source type="image/avif" srcset="/images/espdesktop-slack-subpage-480.avif 480w, /images/espdesktop-slack-subpage-960.avif 960w" sizes="(min-width: 960px) 52vw, 92vw">
    <img src="/images/espdesktop-slack-subpage.jpg" alt="EspDesktop touchscreen showing the Slack shortcuts for new messages, search and direct messages" width="1320" height="1208" loading="lazy">
  </picture>
</figure>

### Shortcuts that follow you {#run-keyboard-shortcuts}

Give key combinations their own buttons. Switch to Slack or Figma and the screen can bring up shortcuts for the app you’re using.

[Explore keyboard shortcuts](/mac-controls/shortcuts#create-a-shortcut-card)

</article>

<article>

<figure class="homepage-story-photo">
  <picture>
    <source type="image/avif" srcset="/images/obs/home-480.avif 480w, /images/obs/home-960.avif 960w" sizes="(min-width: 960px) 37vw, 92vw">
    <img src="/images/obs/home.jpg" alt="EspDesktop touchscreen showing OBS Studio controls for recording, streaming, scenes and audio" width="1343" height="1440" loading="lazy">
  </picture>
</figure>

### Run the show {#control-obs-studio}

Switch scenes, mix audio or start recording from the touchscreen. OBS Studio controls work on Mac and Windows with matching EspDesktop releases.

[Explore OBS Studio controls](/obs-studio)

</article>

</div>

<div class="homepage-quick-links">

<article>

### Launch apps

Open Slack, Figma or another app you use every day.

[App controls](/mac-controls/apps)

</article>

<article>

### Open websites

Jump to your calendar or project dashboard.

[Website tiles](/mac-controls/websites)

</article>

<article>

### Jump to a folder

Give Downloads or your current project its own tile.

[Folder tiles](/mac-controls/folders)

</article>

<article>

### Run Apple Shortcuts

Start a focus timer or run a saved workflow on your Mac.

[Apple Shortcuts](/mac-controls/apple-shortcuts)

</article>

</div>

</section>

<section class="homepage-editor" id="a-look-at-the-web-editor" tabindex="-1" aria-labelledby="espdesktop-in-action">

<div class="homepage-shell homepage-editor-layout">

<div>

## EspDesktop in action

The editor lets you customise cards with icons, colours or photos.

Tap **Slack** for its shortcuts or **Finder** for example folders. Tap the app icon on a subpage to go back.

<div class="homepage-editor-actions">

<a href="./editor-demo/index.html" target="_self">Try the layout editor</a>

</div>

</div>

<HomepageDemo />

</div>

</section>

<section class="homepage-shell homepage-setup" aria-labelledby="setup">

## Set up EspDesktop {#setup}

<div class="homepage-steps">

1. **Get the display** Look for the 4-inch Guition ESP32-S3 4848S040. [Where to buy](/screens/4848s040#where-to-buy)
2. **Install the firmware** Connect the display over USB and run the installer in Chrome or Edge. Then join your 2.4 GHz Wi-Fi network. [Install guide](/screens/4848s040#install)
3. **Pair the free app** Install EspDesktop, select your display and enter the code on its screen. [macOS setup](/macos) · [Windows setup](/windows)

</div>

</section>

<section class="homepage-quotes" aria-labelledby="testimonials">

<div class="homepage-shell">

## Testimonials

These six fictional quotes are placeholders for real user feedback.

<HomepageTestimonials />

</div>

</section>

<section class="homepage-shell homepage-faq" id="faq" aria-labelledby="frequently-asked-questions">

<div class="homepage-faq-heading">

## Frequently asked questions

[Read the full setup and controls FAQ](/reference/faq)

</div>

<FaqAccordion>

::: details Can I try EspDesktop before buying a screen?
Yes. Open the <a href="#a-look-at-the-web-editor" target="_self">interactive demo</a> and tap the app tiles to try it in your browser.
:::

::: details Which touchscreen do I need?
Use the **4-inch Guition ESP32-S3 4848S040**. The [display guide](/screens/4848s040#where-to-buy) shows the exact model and where to buy it.
:::

::: details Is there a desk stand for the display?
Yes. The [optional 3D-printable case](/screens/4848s040-stand) doubles as a stand for the 4-inch display. You can print it yourself or use a printing service.
:::

::: details Is EspDesktop free?
Yes. The EspDesktop app and display firmware are free. You buy the touchscreen separately.
:::

::: details Will it work with my computer?
The Mac app requires Apple silicon and macOS 13 or newer. The Windows app supports Windows 11 on Intel, AMD and Arm PCs. See the [macOS](/macos) and [Windows](/windows) setup guides for details.
:::

::: details What do I need to install the firmware?
Connect the screen to your computer with a USB-C cable that supports data. Open the [browser installer](/screens/4848s040#install) in desktop Chrome or Edge.
:::

::: details Do I need Home Assistant?
No. For standard setup, put the display on 2.4 GHz Wi-Fi on the same local network as your computer. The EspDesktop app pairs directly with the display.
:::

::: details Can I use the display without Wi-Fi?
On a Mac, yes. The 4-inch display can use a USB data cable for Mac controls and layout editing with USB-capable firmware. See [how to connect over USB](/settings/display-connections#connect-over-usb).
:::

::: details What if EspDesktop can’t find my display?
Check that your computer and display are on the same local network. If the display still doesn’t appear, choose **Enter address manually** in EspDesktop and enter the IP address shown on the touchscreen. See the [troubleshooting guide](/getting-started/troubleshooting#the-display-does-not-appear-in-espdesktop).
:::

::: details Can I make my own layout?
Yes. Use the display’s [web editor](/features/home) to add and rearrange tiles, choose icons and colours, and organise controls into pages.
:::

::: details Can I back up my layout?
Yes. In the display editor, open **System**, then **Backup** and choose **Export**. The file saves your tiles, pages and display settings so you can [restore them later](/settings/backup).
:::

::: details Does it work with OBS Studio?
Yes. With matching firmware and companion app releases, you can switch scenes, manage recording and streaming, and control audio on Mac and Windows. See the [OBS Studio guide](/obs-studio) for setup.
:::

</FaqAccordion>

</section>

<footer class="homepage-footer">

<div class="homepage-shell homepage-footer-inner">

<a class="homepage-wordmark" href="/">EspDesktop</a>

<nav aria-label="Footer">

[Source on GitHub](https://github.com/jtenniswood/espdesktop) [Code signing policy](/reference/code-signing) [Support the project](https://www.buymeacoffee.com/jtenniswood)

</nav>

</div>

</footer>

</main>

<style scoped src="./.vitepress/theme/homepage.css"></style>

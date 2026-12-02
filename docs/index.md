---
title: "EspDesktop: A touchscreen controller for Mac and Windows"
titleTemplate: :title
description: Launch apps, open websites and folders, and run keyboard shortcuts from a 4-inch touchscreen paired with the free EspDesktop app for macOS or Windows.
layout: home
---

<script setup>
import HomepageTestimonials from './.vitepress/theme/components/HomepageTestimonials.vue'
</script>

<main>

<section class="homepage-hero">

<div>

# A shortcut screen *for your desk*

Launch apps, open folders, and run shortcuts with a tap. Pair a 4-inch touchscreen over Wi-Fi with the free EspDesktop app for Mac or Windows.

<p class="homepage-price">The touchscreen is sold separately and costs around <strong>$26 / £20</strong>.</p>

<div class="homepage-action">

[See what you need](#setup) [Try the demo](#a-look-at-the-web-editor)

</div>

</div>

<figure class="homepage-panel">
  <picture>
  <source type="image/avif" srcset="/images/espdesktop-desk-480.avif 480w, /images/espdesktop-desk-960.avif 960w" sizes="(min-width: 768px) 480px, 90vw">
  <img src="/images/espdesktop-desk.jpg" alt="EspDesktop touchscreen beside a Mac keyboard, with tiles for Finder, Safari, Slack and other apps" width="1320" height="1093" fetchpriority="high">
</picture>
</figure>

</section>

<section class="homepage-features">

## What you can control

<div class="homepage-grid">

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <rect x="3" y="3" width="7" height="7" rx="1.5" />
  <rect x="14" y="3" width="7" height="7" rx="1.5" />
  <rect x="3" y="14" width="7" height="7" rx="1.5" />
  <rect x="14" y="14" width="7" height="7" rx="1.5" />
</svg>

### Launch apps

Open or switch to apps like Slack and Figma. Adjust speaker volume or mute your mic from the touchscreen.

[Apps](/mac-controls/apps)

</article>

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" r="9" />
  <ellipse cx="12" cy="12" rx="4" ry="9" />
  <path d="M3 12h18" />
</svg>

### Open websites

Give your calendar or project dashboard a tile that opens it in your default browser.

[Websites](/mac-controls/websites)

</article>

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
</svg>

### Jump to a folder

Give Downloads, client files or your current project a tile of its own.

[File folders](/mac-controls/folders)

</article>

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <rect x="2" y="5" width="20" height="14" rx="2" />
  <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 15h8" />
</svg>

### Run keyboard shortcuts

Turn key combinations into labelled buttons. Shortcut pages can follow the app you’re using, such as Slack or Figma.

[Keyboard shortcuts](/mac-controls/shortcuts#create-a-shortcut-card)

</article>

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5" />
</svg>

### Run Apple Shortcuts

On macOS, run an Apple Shortcuts workflow with one tap, or group your workflows on a page of their own.

[Apple Shortcuts](/mac-controls/apple-shortcuts)

</article>

<article>

<svg class="homepage-feature-icon" viewBox="0 0 24 24" aria-hidden="true">
  <rect x="3" y="4" width="18" height="13" rx="2" />
  <path d="m10 8 5 2.5-5 2.5V8ZM8 21h8m-4-4v4" />
</svg>

### Control OBS Studio

Switch scenes, mix audio, and control streaming and recording on Mac and Windows with a compatible EspDesktop release.

[OBS Studio controls](/obs-studio)

</article>

</div>

</section>

<section class="homepage-editor" id="a-look-at-the-web-editor" aria-labelledby="espdesktop-in-action">

<div>

## EspDesktop in action

Tap Slack to see its shortcuts or Finder to browse example folders. Tap the app icon on a subpage to return to the app grid.

<div class="homepage-editor-actions">

<a href="./editor-demo/index.html" target="_self">Try the layout editor</a>

</div>

</div>

<figure class="homepage-demo">
  <iframe
    src="./editor/index.html"
    title="Interactive EspDesktop touchscreen demo"
    loading="lazy"
  ></iframe>
</figure>

</section>

<section class="homepage-section">

## Set up EspDesktop {#setup}

<div class="homepage-steps">

1. **Get the display** Look for the 4-inch Guition ESP32-S3 4848S040. [Where to buy](/screens/4848s040#where-to-buy)
2. **Install the firmware** Plug the display in over USB and follow the browser installer. Then join your Wi-Fi network. [Install guide](/screens/4848s040#install)
3. **Pair the free app** Install EspDesktop, then enter the four-letter code shown on your display. [macOS setup](/macos) · [Windows setup](/windows)

</div>

</section>

<section class="homepage-section">

## Testimonials

These six fictional quotes are placeholders for real user feedback.

<HomepageTestimonials />

</section>

<section class="homepage-section">

## Frequently asked questions {#faq}

<FaqAccordion>

::: details Can I try EspDesktop before buying a screen?
Yes. Open the [interactive demo](#a-look-at-the-web-editor) and tap the app tiles to try it in your browser.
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
The Mac app requires Apple silicon and macOS 13 or newer. The Windows app supports Intel, AMD, and Arm PCs. See the [macOS](/macos) and [Windows](/windows) setup guides for details.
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

[Read the full setup and controls FAQ](/reference/faq)

</section>

</main>

<style scoped>
.homepage-hero h1,
.homepage-features h2,
.homepage-grid h3,
.homepage-editor h2,
.homepage-section h2,
.homepage-steps li > strong {
  font-family: var(--espdesktop-headline-font);
  font-weight: 400;
  letter-spacing: normal;
}

.homepage-hero,
.homepage-editor {
  display: grid;
  align-items: center;
  gap: 32px;
}

.homepage-hero {
  padding: clamp(36px, 6vw, 84px) 0 clamp(44px, 7vw, 88px);
}

.homepage-hero h1 {
  font-size: clamp(48px, 6.6vw, 102px);
  line-height: 0.96;
  text-wrap: balance;
}

.homepage-hero h1 em {
  display: block;
  color: var(--vp-c-brand-1);
}

.homepage-hero h1 + p {
  max-width: 48ch;
  margin-top: 24px;
  color: var(--vp-c-text-1);
  font-size: clamp(17px, 1.7vw, 20px);
  line-height: 1.5;
}

.homepage-hero .homepage-price {
  color: var(--vp-c-text-2);
}

.homepage-action p {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.homepage-action a,
.homepage-grid article > p:last-child > a,
.homepage-editor-actions a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 8px 16px;
  border-radius: 999px;
  font-weight: 600;
  text-decoration: none;
}

.homepage-action a:first-child {
  background: var(--vp-button-brand-bg);
  color: var(--vp-button-brand-text);
}

.homepage-action a:first-child:hover {
  background: var(--vp-button-brand-hover-bg);
  color: var(--vp-button-brand-hover-text);
}

.homepage-action a:focus-visible,
.homepage-grid article > p:last-child > a:focus-visible,
.homepage-editor-actions a:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 4px;
}

.homepage-panel {
  width: min(100%, 560px);
  justify-self: center;
}

.homepage-panel img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 14px;
}

.homepage-features h2,
.homepage-editor h2,
.homepage-section h2 {
  font-size: clamp(40px, 5vw, 64px);
  line-height: 1;
}

.homepage-features h2 {
  margin: 0 0 24px;
  padding-top: 24px;
}

.homepage-grid {
  display: grid;
  gap: 1px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-divider);
}

.homepage-grid article {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  padding: clamp(20px, 3vw, 36px);
  background: var(--vp-c-bg-soft);
}

.homepage-feature-icon {
  display: block;
  flex-shrink: 0;
  width: 44px;
  height: 44px;
  padding: 9px;
  border-radius: 10px;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.homepage-grid h3,
.homepage-grid p {
  margin: 0;
}

.homepage-grid h3 {
  font-size: clamp(30px, 3.1vw, 42px);
  line-height: 1.03;
  text-wrap: balance;
}

.homepage-grid p {
  max-width: 38ch;
  color: var(--vp-c-text-2);
}

.homepage-grid p:last-child {
  margin-top: auto;
  padding-top: 6px;
  font-size: 14px;
}

.homepage-grid article > p:last-child > a,
.homepage-action a + a,
.homepage-editor-actions a {
  background: var(--vp-button-alt-bg);
  color: var(--vp-button-alt-text);
}

.homepage-grid article > p:last-child > a:hover,
.homepage-action a + a:hover,
.homepage-editor-actions a:hover {
  background: var(--vp-button-alt-hover-bg);
  color: var(--vp-button-alt-hover-text);
}

.homepage-editor,
.homepage-section {
  margin-top: clamp(48px, 8vw, 96px);
}

.homepage-editor {
  scroll-margin-top: calc(var(--vp-nav-height) + 24px);
}

.homepage-editor-actions p {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 14px;
}

.homepage-editor h2,
.homepage-section h2 {
  margin: 0;
  padding: 0;
  border: 0;
}

.homepage-demo {
  width: min(100%, 560px);
  margin: 0;
  justify-self: center;
}

.homepage-demo iframe {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  border: 0;
  border-radius: 18px;
  color-scheme: only light;
}

.homepage-section {
  border-top: 1px solid var(--vp-c-divider);
  padding-top: 32px;
}

.homepage-section > p {
  color: var(--vp-c-text-2);
}

.homepage-steps ol {
  display: grid;
  gap: 20px;
  margin: 24px 0 0;
  padding: 0;
  list-style: none;
  counter-reset: setup-step;
}

.homepage-steps li {
  margin: 0;
  padding: clamp(18px, 2.6vw, 32px);
  border: 1px solid var(--vp-c-divider);
  border-radius: 16px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-2);
  counter-increment: setup-step;
}

.homepage-steps li::before {
  content: counter(setup-step) / "";
  display: grid;
  place-items: center;
  width: 32px;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-weight: 700;
}

.homepage-steps li > strong {
  display: block;
  margin: 16px 0 8px;
  font-size: 32px;
  line-height: 1.05;
  color: var(--vp-c-text-1);
}

@media (min-width: 620px) {
  .homepage-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (min-width: 768px) {
  .homepage-hero,
  .homepage-editor {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .homepage-editor {
    gap: clamp(32px, 6vw, 80px);
  }

  .homepage-steps ol {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (min-width: 960px) {
  .homepage-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>

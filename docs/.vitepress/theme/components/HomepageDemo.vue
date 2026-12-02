<script setup lang="ts">
import { shallowRef } from 'vue'
import { withBase } from 'vitepress'
import { homepageDemoLayouts } from '../../homepage-demo-layouts'

const layouts = homepageDemoLayouts
const selected = shallowRef(layouts[0]!)
</script>

<template>
  <div class="homepage-demo">
    <div class="demo-choices" role="group" aria-label="Demo layouts">
      <button
        v-for="layout in layouts"
        :key="layout.id"
        type="button"
        :aria-pressed="selected === layout"
        aria-controls="homepage-touchscreen"
        @click="selected = layout"
      >{{ layout.label }}</button>
    </div>
    <p class="demo-prompt" role="status">{{ selected.prompt }}</p>
    <iframe
      id="homepage-touchscreen"
      :src="withBase(selected.cards ? `/editor/index.html?layout=${selected.id}` : '/editor/index.html')"
      title="Interactive EspDesktop touchscreen demo"
      loading="lazy"
    ></iframe>
  </div>
</template>

<style scoped>
.homepage-demo {
  width: min(100%, 560px);
  min-width: 0;
  justify-self: center;
}

.demo-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.demo-choices button {
  min-height: 44px;
  padding: 6px 12px;
  border: 1px solid var(--vp-c-divider);
  border-radius: 999px;
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1);
  font-size: 14px;
  font-weight: 600;
}

.demo-choices button:hover,
.demo-choices button[aria-pressed="true"] {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.demo-choices button:focus-visible {
  outline: 2px solid var(--vp-c-brand-1);
  outline-offset: 2px;
}

.homepage-demo .demo-prompt {
  min-height: 3em;
  margin: 12px 0 0;
  color: var(--vp-c-text-2);
  font-size: 14px;
  line-height: 1.5;
}

.homepage-demo iframe {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  border: 0;
  border-radius: 18px;
  color-scheme: only light;
}
</style>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, useTemplateRef } from 'vue'

const viewport = useTemplateRef<HTMLDivElement>('viewport')
const nearby = ref(false)
const loaded = ref(false)
let observer: IntersectionObserver | undefined

onMounted(() => {
  if (!window.IntersectionObserver || !viewport.value) {
    nearby.value = true
    return
  }

  // Native iframe lazy loading can fetch the full editor several screens early.
  observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return
    nearby.value = true
    observer?.disconnect()
  }, { rootMargin: '0px 0px 240px' })
  observer.observe(viewport.value)
})

onUnmounted(() => observer?.disconnect())
</script>

<template>
  <figure class="homepage-demo">
    <div ref="viewport" class="demo-viewport">
      <noscript>Enable JavaScript to use the touchscreen demo.</noscript>
      <span v-if="nearby && !loaded" role="status">Loading demo…</span>
      <iframe
        v-if="nearby"
        src="./editor/index.html"
        title="Interactive EspDesktop touchscreen demo"
        @load="loaded = true"
      ></iframe>
    </div>
  </figure>
</template>

<style scoped>
.homepage-demo {
  display: grid;
  justify-items: center;
  min-width: 0;
  margin: 0;
  padding: clamp(4px, 3.1vw, 44px);
  background: var(--vp-c-bg-soft);
}

.demo-viewport {
  display: grid;
  place-items: center;
  width: min(100%, 484px);
  aspect-ratio: 1;
}

.demo-viewport > * {
  grid-area: 1 / 1;
}

iframe {
  width: 100%;
  height: 100%;
  border: 0;
  color-scheme: only light;
}
</style>

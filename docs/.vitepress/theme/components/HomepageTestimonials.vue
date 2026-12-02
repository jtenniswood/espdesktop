<script setup lang="ts">
const testimonials = [
  {
    initials: 'JR',
    role: 'Designer',
    quote: 'I put my most-used design shortcuts on the screen. Now I can stay in the canvas without digging through menus.',
  },
  {
    initials: 'AP',
    role: 'Streamer',
    quote: 'Switching from my camera to screen share takes one tap.',
  },
  {
    initials: 'MC',
    role: 'Freelancer',
    quote: 'My project dashboard, calendar, and current client folder all live on one page. It’s the first thing I reach for when I sit down.',
  },
  {
    initials: 'SK',
    role: 'Mac user',
    quote: 'My morning shortcut opens my notes and starts a focus timer. One tap and I’m ready to work.',
  },
  {
    initials: 'TL',
    role: 'Windows user',
    quote: 'I finally have a button for the keyboard shortcut I always forget.',
  },
  {
    initials: 'RD',
    role: 'Editor',
    quote: 'I made a page for recording and another for everyday work. Both fit on a screen that barely takes up any desk space.',
  },
]
</script>

<template>
  <div class="testimonials">
    <figure v-for="testimonial in testimonials" :key="testimonial.initials" class="testimonial">
      <figcaption>
        <span class="testimonial-avatar" aria-hidden="true">{{ testimonial.initials }}</span>
        <span>{{ testimonial.role }}</span>
      </figcaption>
      <blockquote><p>{{ testimonial.quote }}</p></blockquote>
    </figure>
  </div>
</template>

<style scoped>
.testimonials {
  margin-top: 24px;
}

.testimonial {
  break-inside: avoid;
  margin: 0 0 16px;
  padding: clamp(20px, 3vw, 34px);
  border: 1px solid var(--vp-c-divider);
  border-radius: 18px;
  background: var(--vp-c-bg-soft);
}

.testimonial figcaption {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  font-weight: 600;
}

.testimonial-avatar {
  display: grid;
  place-items: center;
  width: 40px;
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
}

.testimonial blockquote {
  margin: 16px 0 0;
  padding: 0;
  border: 0;
}

.testimonial blockquote p {
  margin: 0;
  color: var(--vp-c-text-1);
  font-size: clamp(17px, 2vw, 22px);
  line-height: 1.5;
}

@media (min-width: 640px) {
  .testimonials {
    columns: 2;
    column-gap: 16px;
  }
}
</style>

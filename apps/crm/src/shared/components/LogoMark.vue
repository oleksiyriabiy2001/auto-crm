<script setup lang="ts">
import logoUrl from '@/assets/brand/logo-mark.svg'

// The logo mark (the framed AC), drawn from the same SVG the app icons are
// rendered from. It is a mask over the text colour, so a class colours it
// (text-rail-ink-strong on the sidebar). Decorative: the wordmark or the
// page carries the name. The caller sets the width; the height follows.
const style = {
  maskImage: `url("${logoUrl}")`,
  WebkitMaskImage: `url("${logoUrl}")`,
  maskSize: 'contain',
  WebkitMaskSize: 'contain',
  maskRepeat: 'no-repeat',
  WebkitMaskRepeat: 'no-repeat',
  aspectRatio: '96 / 56',
}
</script>

<template>
  <span
    class="inline-block shrink-0 bg-current"
    :style="style"
    aria-hidden="true"
  />
</template>

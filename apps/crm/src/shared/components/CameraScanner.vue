<script setup lang="ts">
import { useI18n } from 'vue-i18n'

import AppButton from '@/shared/components/AppButton.vue'
import ErrorAlert from '@/shared/components/ErrorAlert.vue'
import { useCameraScanner } from '@/shared/composables/useCameraScanner'

// SCN-2: the camera as a scanner on phones and tablets. Each barcode it reads
// is emitted like a hardware scan, so modes, feedback and lookup are shared.
const emit = defineEmits<{ scan: [code: string] }>()

const { t } = useI18n()
const videoEl = useTemplateRef<HTMLVideoElement>('video-element')
const camera = useCameraScanner(videoEl, (code) => {
  emit('scan', code)
})

const errorMessage = computed(() => {
  switch (camera.error.value) {
    case 'denied':
      return t('camera.errors.denied')
    case 'noCamera':
      return t('camera.errors.noCamera')
    case 'busy':
      return t('camera.errors.busy')
    case 'unsupported':
      return t('camera.errors.unsupported')
    case 'unknown':
      return t('camera.errors.unknown')
    case null:
      return null
  }
})
const starting = computed(() => camera.state.value === 'starting')
const active = computed(() => starting.value || camera.state.value === 'on')
const buttonLabel = computed(() => {
  if (starting.value) return t('camera.starting')
  return active.value ? t('camera.stop') : t('camera.start')
})

const toggle = () => {
  if (active.value) camera.stop()
  else void camera.start()
}
</script>

<template>
  <section class="space-y-3">
    <AppButton
      size="lg"
      class="
        min-h-14 w-full
        sm:w-auto
      "
      :variant="active ? 'secondary' : 'primary'"
      :disabled="starting"
      @click="toggle"
    >
      {{ buttonLabel }}
    </AppButton>
    <ErrorAlert v-if="errorMessage">
      {{ errorMessage }}
    </ErrorAlert>
    <!-- playsinline and muted: iOS otherwise opens the video full screen or shows nothing. -->
    <video
      v-show="camera.state.value === 'on'"
      ref="video-element"
      class="aspect-video w-full max-w-xl rounded-xl bg-ink object-cover"
      :aria-label="t('camera.video')"
      playsinline
      muted
      autoplay
    />
  </section>
</template>

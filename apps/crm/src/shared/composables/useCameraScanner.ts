import type { MaybeRefOrGetter } from 'vue'
import { onBeforeUnmount, onMounted, readonly, shallowRef, toValue } from 'vue'

import type { Detector } from '@/shared/camera/barcode-detector'
import { createBarcodeDetector } from '@/shared/camera/barcode-detector'
import type { CameraErrorKind } from '@/shared/camera/camera-scan'
import { cameraErrorKind, createRepeatFilter } from '@/shared/camera/camera-scan'

// SCN-2: scans from the rear camera into `video`, calling `onCode` once per
// barcode in view. The camera starts only on `start()` (a tap: iOS asks for
// permission then) and stops on `stop()`, when the tab is hidden, and when the
// calling component unmounts.
const FRAME_INTERVAL_MS = 250
const REPEAT_PAUSE_MS = 2000

export type CameraState = 'off' | 'starting' | 'on' | 'error'

export const useCameraScanner = (video: MaybeRefOrGetter<HTMLVideoElement | null>, onCode: (code: string) => void) => {
  const state = shallowRef<CameraState>('off')
  const error = shallowRef<CameraErrorKind | null>(null)
  const isRepeat = createRepeatFilter(REPEAT_PAUSE_MS)
  let detector: Detector | null = null
  let stream: MediaStream | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  // Bumped by every start and stop, so a start that finishes after a stop
  // (the user left while the permission prompt was open) gives the camera back.
  let generation = 0

  const release = () => {
    clearTimeout(timer)
    stream?.getTracks().forEach((track) => {
      track.stop()
    })
    stream = null
    const element = toValue(video)
    if (element) element.srcObject = null
  }

  const scanFrame = async (current: number) => {
    const element = toValue(video)
    if (current !== generation || !element || !detector) return
    try {
      const code = (await detector.detect(element))[0]?.rawValue
      if (current === generation && code && !isRepeat(code, performance.now())) onCode(code)
    } catch {
      // A frame that is not ready yet; the next one is tried.
    }
    if (current === generation) {
      timer = setTimeout(() => void scanFrame(current), FRAME_INTERVAL_MS)
    }
  }

  const start = async () => {
    if (state.value === 'starting' || state.value === 'on') return
    const current = ++generation
    state.value = 'starting'
    error.value = null
    try {
      // Outside a secure context mediaDevices is undefined: the TypeError this
      // throws reads as "unsupported".
      const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      stream = opened
      detector ??= await createBarcodeDetector()
      const element = toValue(video)
      if (current !== generation || !element) {
        opened.getTracks().forEach((track) => {
          track.stop()
        })
        return
      }
      element.srcObject = opened
      await element.play()
      state.value = 'on'
      void scanFrame(current)
    } catch (e) {
      if (current !== generation) return
      release()
      error.value = cameraErrorKind(e)
      state.value = 'error'
    }
  }

  const stop = () => {
    generation += 1
    release()
    state.value = 'off'
  }

  const onVisibilityChange = () => {
    if (document.hidden && state.value !== 'off' && state.value !== 'error') stop()
  }
  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange)
    stop()
  })

  return { state: readonly(state), error: readonly(error), start, stop }
}

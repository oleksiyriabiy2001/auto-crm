import { readonly, shallowRef } from 'vue'

// SCN-6: a tone and a coloured message on every scan, so the user knows the
// result without looking closely. The message is announced to screen readers.

export type ScanFeedbackKind = 'found' | 'unknown' | 'error'

interface ScanFeedback {
  kind: ScanFeedbackKind
  message: string
}

const SHOW_MS = 2500
const SOUND_KEY = 'auto-crm:scan-sound'
// Pitch (Hz) and length (s): high and short when found, low and long on error.
const TONES: Record<ScanFeedbackKind, { frequency: number, duration: number }> = {
  found: { frequency: 1046, duration: 0.08 },
  unknown: { frequency: 523, duration: 0.18 },
  error: { frequency: 220, duration: 0.3 },
}

const current = shallowRef<ScanFeedback | null>(null)
let hideTimer: ReturnType<typeof setTimeout> | undefined
let audio: AudioContext | undefined

// The sound setting is per device; storage may be unavailable (private mode).
export const isScanSoundOn = (): boolean => {
  try {
    return localStorage.getItem(SOUND_KEY) !== 'off'
  } catch {
    return true
  }
}

export const setScanSound = (on: boolean): void => {
  try {
    localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
  } catch {
    // Not saved; the default (on) applies next time.
  }
}

const playTone = (kind: ScanFeedbackKind): void => {
  if (!isScanSoundOn()) return
  try {
    audio ??= new AudioContext()
    const { frequency, duration } = TONES[kind]
    const oscillator = audio.createOscillator()
    const gain = audio.createGain()
    oscillator.frequency.value = frequency
    gain.gain.value = 0.1
    oscillator.connect(gain).connect(audio.destination)
    oscillator.start()
    oscillator.stop(audio.currentTime + duration)
  } catch {
    // No audio (blocked or unsupported): the coloured message still shows.
  }
}

export const useScanFeedback = () => ({
  current: readonly(current),
  signal: (kind: ScanFeedbackKind, message: string): void => {
    playTone(kind)
    current.value = { kind, message }
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      current.value = null
    }, SHOW_MS)
  },
})

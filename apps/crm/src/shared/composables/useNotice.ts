// The app-wide toast (NoticeToast, in the signed-in layout): a short coloured
// message that fades, announced to screen readers without moving focus. Scans
// use it with a tone (SCN-6), so the user knows the result without looking
// closely. Elsewhere it confirms what was just done (a movement or a list
// recorded, a count applied, a price or the settings saved) and reports
// results the user cannot see where they are (a product restored from the
// deleted list, a category deleted); errors stay inline next to what failed.

export type NoticeKind = 'success' | 'warning' | 'error'

interface Notice {
  kind: NoticeKind
  message: string
}

const SHOW_MS = 2500
const SOUND_KEY = 'auto-crm:scan-sound'
// Pitch (Hz) and length (s): high and short when found, low and long on error.
const TONES: Record<NoticeKind, { frequency: number, duration: number }> = {
  success: { frequency: 1046, duration: 0.08 },
  warning: { frequency: 523, duration: 0.18 },
  error: { frequency: 220, duration: 0.3 },
}

const current = shallowRef<Notice | null>(null)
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

const playTone = (kind: NoticeKind): void => {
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

export const useNotice = () => ({
  current: readonly(current),
  // A scan whose result already shows in place: the tone only, no message.
  sound: (kind: NoticeKind): void => {
    playTone(kind)
  },
  // `sound`: a scan result, which also plays its tone (when sound is on).
  notify: (kind: NoticeKind, message: string, { sound = false }: { sound?: boolean } = {}): void => {
    if (sound) playTone(kind)
    current.value = { kind, message }
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      current.value = null
    }, SHOW_MS)
  },
})

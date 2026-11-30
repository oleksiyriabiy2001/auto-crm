import type { ScanBuffer } from '@auto-crm/core'
import { EMPTY_SCAN_BUFFER, feedScanKey } from '@auto-crm/core'
import { onBeforeUnmount, onMounted } from 'vue'

// SCN-1: hardware scans anywhere in the app, without focusing a field.

// A handler may be async; it reports its own errors (scan feedback).
export type ScanHandler = (code: string) => void | Promise<void>

// Who gets the next scan: the newest handler, so a screen that scans (the
// scan screen, stocktake) takes over from the app-wide lookup while open.
const handlers: ScanHandler[] = []

// Typing into a form field stays typing: a scan into the search box searches.
const isFormField = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

// Listens for scans while the calling component is mounted. Mount it once,
// in the signed-in layout.
export const useScannerListener = (): void => {
  let buffer: ScanBuffer = EMPTY_SCAN_BUFFER
  const onKeydown = (event: KeyboardEvent) => {
    if (event.repeat || isFormField(event.target)) {
      buffer = EMPTY_SCAN_BUFFER
      return
    }
    const result = feedScanKey(buffer, { key: event.key, at: event.timeStamp })
    buffer = result.buffer
    if (result.scan === null) return
    // The scanner's Enter would otherwise click the focused button.
    event.preventDefault()
    event.stopPropagation()
    void handlers.at(-1)?.(result.scan)
  }
  onMounted(() => {
    window.addEventListener('keydown', onKeydown, { capture: true })
  })
  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown, { capture: true })
  })
}

// Receives scans while the calling component is mounted, ahead of the
// handlers mounted before it.
export const useScanHandler = (handler: ScanHandler): void => {
  onMounted(() => {
    handlers.push(handler)
  })
  onBeforeUnmount(() => {
    const index = handlers.lastIndexOf(handler)
    if (index !== -1) handlers.splice(index, 1)
  })
}

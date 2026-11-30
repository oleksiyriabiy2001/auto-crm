import { z } from 'zod'

import type { BarcodeSymbologySchema } from './entities'

// SCN-1: a hardware scanner types the code as fast keys ending in Enter, into
// whatever has focus. People type far slower, so the gap between keys tells a
// scan from typing. Bluetooth scanners are slower than USB ones; tune with a
// real scanner.
export const SCAN_MAX_KEY_GAP_MS = 40
export const SCAN_MIN_LENGTH = 4

export interface ScanBuffer {
  chars: string
  lastAt: number | null
}

export const EMPTY_SCAN_BUFFER: ScanBuffer = { chars: '', lastAt: null }

// Keys a scanner sends around characters (Shift for capitals) without them
// being part of the code.
const MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'AltGraph'])

// Feeds one keydown into the buffer. Returns the code when the key completes
// a scan: at least SCAN_MIN_LENGTH characters, each, and the final Enter,
// following the previous key within SCAN_MAX_KEY_GAP_MS.
export const feedScanKey = (buffer: ScanBuffer, input: { key: string, at: number }): { buffer: ScanBuffer, scan: string | null } => {
  const { key, at } = input
  if (MODIFIERS.has(key)) return { buffer, scan: null }
  const fast = buffer.lastAt !== null && at - buffer.lastAt <= SCAN_MAX_KEY_GAP_MS

  if (key === 'Enter') {
    const scan = fast && buffer.chars.length >= SCAN_MIN_LENGTH ? buffer.chars : null
    return { buffer: EMPTY_SCAN_BUFFER, scan }
  }
  if (key.length !== 1) return { buffer: EMPTY_SCAN_BUFFER, scan: null }
  return { buffer: { chars: fast ? buffer.chars + key : key, lastAt: at }, scan: null }
}

// A barcode as typed or scanned: trimmed, printable, of a sane length.
export const BarcodeTextSchema = z.string().trim().min(1).max(128).regex(/^\P{Cc}+$/u)

type Symbology = z.infer<typeof BarcodeSymbologySchema>

// GS1 check digit (EAN-13, EAN-8, UPC-A): weights 3 and 1 from the right.
const hasValidCheckDigit = (digits: string): boolean => {
  const data = Array.from(digits.slice(0, -1)).reverse()
  const sum = data.reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1))
}

// SCN-5: the format of a code, from its content. A GS1 code with a wrong check
// digit is not one, so it counts as Code 128, which holds any printable ASCII.
export const symbologyOf = (code: string): Symbology | null => {
  if (/^\d+$/.test(code) && hasValidCheckDigit(code)) {
    if (code.length === 13) return 'ean13'
    if (code.length === 8) return 'ean8'
    if (code.length === 12) return 'upca'
  }
  return /^[\x20-\x7E]+$/.test(code) ? 'code128' : null
}

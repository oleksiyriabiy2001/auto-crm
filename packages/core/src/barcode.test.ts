import { describe, expect, it } from 'vitest'

import type { ScanBuffer } from './barcode'
import { BarcodeTextSchema, EMPTY_SCAN_BUFFER, feedScanKey, symbologyOf } from './barcode'

// Feeds keys with the given gaps (ms) and returns every scan detected.
const type = (keys: readonly string[], gapMs: number, start = 1000): string[] => {
  let buffer: ScanBuffer = EMPTY_SCAN_BUFFER
  const scans: string[] = []
  keys.forEach((key, i) => {
    const result = feedScanKey(buffer, { key, at: start + i * gapMs })
    buffer = result.buffer
    if (result.scan !== null) scans.push(result.scan)
  })
  return scans
}

const keysOf = (code: string): string[] => [...Array.from(code), 'Enter']

describe('feedScanKey', () => {
  it('reads a fast burst of keys ending in Enter as a scan', () => {
    expect(type(keysOf('4820000000017'), 10)).toStrictEqual(['4820000000017'])
  })

  it('ignores the same keys typed at a person\'s pace', () => {
    expect(type(keysOf('4820000000017'), 120)).toStrictEqual([])
  })

  it('needs at least four characters, so a quick "ok" + Enter is not a scan', () => {
    expect(type(keysOf('ok1'), 10)).toStrictEqual([])
    expect(type(keysOf('SHOP'), 10)).toStrictEqual(['SHOP'])
  })

  it('starts over after a pause, keeping only the fast part', () => {
    const keys = ['x', ...keysOf('4011558000000')]
    let buffer: ScanBuffer = EMPTY_SCAN_BUFFER
    buffer = feedScanKey(buffer, { key: 'x', at: 0 }).buffer
    const scans: string[] = []
    keys.slice(1).forEach((key, i) => {
      const result = feedScanKey(buffer, { key, at: 500 + i * 10 })
      buffer = result.buffer
      if (result.scan !== null) scans.push(result.scan)
    })
    expect(scans).toStrictEqual(['4011558000000'])
  })

  it('ignores Shift between characters, as scanners send for capital letters', () => {
    expect(type(['Shift', 'S', 'Shift', 'H', 'O', 'P', '-', '0', 'Enter'], 8)).toStrictEqual(['SHOP-0'])
  })

  it('drops the burst on any other control key', () => {
    expect(type(['4', '8', '2', '0', 'Backspace', '0', 'Enter'], 10)).toStrictEqual([])
  })

  it('needs Enter to follow quickly, too', () => {
    let buffer: ScanBuffer = EMPTY_SCAN_BUFFER
    for (const [i, key] of Array.from('48200000').entries()) buffer = feedScanKey(buffer, { key, at: i * 10 }).buffer
    expect(feedScanKey(buffer, { key: 'Enter', at: 70 + 400 }).scan).toBeNull()
  })
})

describe('symbologyOf', () => {
  it.each([
    ['4820000000017', 'ean13'],
    ['96385074', 'ean8'],
    ['036000291452', 'upca'],
    ['SHOP-0004', 'code128'],
    ['4820000000018', 'code128'], // 13 digits with a wrong check digit
  ] as const)('reads %s as %s', (code, symbology) => {
    expect(symbologyOf(code)).toBe(symbology)
  })

  it('knows no format for text a barcode cannot hold', () => {
    expect(symbologyOf('Фільтр')).toBeNull()
  })
})

describe('BarcodeTextSchema', () => {
  it('trims the code and refuses blank, control characters and very long text', () => {
    expect(BarcodeTextSchema.parse(' 4820000000017 ')).toBe('4820000000017')
    expect(BarcodeTextSchema.safeParse('   ').success).toBe(false)
    expect(BarcodeTextSchema.safeParse('48\t20').success).toBe(false)
    expect(BarcodeTextSchema.safeParse('9'.repeat(129)).success).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'

import { toCsv } from './csv-export'
import { decodeCsv, MAX_ROWS, parseCsv } from './csv-text'

const bytes = (text: string, encoding: 'utf-8' | 'windows-1251'): ArrayBuffer => {
  if (encoding === 'utf-8') return new TextEncoder().encode(text).buffer
  // Windows-1251 for the Ukrainian letters used in these tests.
  const table: Record<string, number> = { 'Н': 0xCD, 'а': 0xE0, 'з': 0xE7, 'в': 0xE2, 'і': 0xB3, 'л': 0xEB, 'и': 0xE8, ';': 0x3B, '\n': 0x0A, '1': 0x31 }
  return new Uint8Array(Array.from(text).map((char) => table[char] ?? char.charCodeAt(0))).buffer
}

describe('decodeCsv', () => {
  it('reads UTF-8, dropping the byte order mark Excel adds', () => {
    expect(decodeCsv(bytes('﻿Назва;1', 'utf-8'))).toStrictEqual({ text: 'Назва;1', encoding: 'utf-8' })
  })

  it('falls back to Windows-1251, what Ukrainian Excel saves as CSV', () => {
    expect(decodeCsv(bytes('Назва;1', 'windows-1251'))).toStrictEqual({ text: 'Назва;1', encoding: 'windows-1251' })
  })
})

describe('parseCsv', () => {
  it('detects the delimiter, reads quoted fields and skips blank lines', () => {
    expect(parseCsv('Назва;Ціна\n"Олива; 5W-30";250,50\n\n"Фільтр ""W 712""";29')).toStrictEqual({
      headers: ['Назва', 'Ціна'],
      rows: [['Олива; 5W-30', '250,50'], ['Фільтр "W 712"', '29']],
    })
    expect(parseCsv('name,price\nOil,10').rows).toStrictEqual([['Oil', '10']])
  })

  it('refuses a file with too many rows', () => {
    const text = ['Назва', ...Array.from({ length: MAX_ROWS + 1 }, (_, i) => `P${String(i)}`)].join('\n')
    expect(() => parseCsv(text)).toThrow('tooManyRows')
  })

  it('refuses a file with no rows under the header', () => {
    expect(() => parseCsv('Назва;Ціна\n')).toThrow('empty')
  })
})

describe('toCsv', () => {
  it('writes semicolons, quotes what needs it, ends lines with CRLF and starts with a BOM', () => {
    expect(toCsv([['Назва', 'Ціна'], ['Олива; 5W-30', '250,50'], ['Фільтр "W"', '']])).toBe(
      '﻿Назва;Ціна\r\n"Олива; 5W-30";250,50\r\n"Фільтр ""W""";\r\n',
    )
  })

  it('keeps a spreadsheet from running text as a formula, but leaves numbers alone', () => {
    expect(toCsv([['=HYPERLINK("x")', '-3']], [0])).toBe('﻿"\'=HYPERLINK(""x"")";-3\r\n')
  })
})

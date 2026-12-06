import { describe, expect, it } from 'vitest'

import { toCsv } from './csv'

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

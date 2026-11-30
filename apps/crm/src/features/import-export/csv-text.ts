import Papa from 'papaparse'

// INV-7: reading a shop's spreadsheet saved as CSV. Excel in Ukrainian saves
// "CSV" as Windows-1251 with `;`; other tools save UTF-8 with `,`. Both work.

// A bigger file is refused with a clear message rather than freezing a phone.
export const MAX_ROWS = 20_000
export const MAX_BYTES = 10 * 1024 * 1024

// UTF-8 when the bytes are valid UTF-8 (the decoder drops a BOM), otherwise
// Windows-1251.
export const decodeCsv = (data: ArrayBuffer): { text: string, encoding: 'utf-8' | 'windows-1251' } => {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(data), encoding: 'utf-8' }
  } catch {
    return { text: new TextDecoder('windows-1251').decode(data), encoding: 'windows-1251' }
  }
}

export class CsvError extends Error {
  constructor(readonly code: 'empty' | 'tooManyRows' | 'tooBig') {
    super(code)
    this.name = 'CsvError'
  }
}

// The header row and the rows under it, as text. The delimiter is detected.
export const parseCsv = (text: string): { headers: string[], rows: string[][] } => {
  const { data } = Papa.parse(text, { delimiter: '', skipEmptyLines: 'greedy' })
  const [headers, ...rows] = data
  if (!headers || rows.length === 0) throw new CsvError('empty')
  if (rows.length > MAX_ROWS) throw new CsvError('tooManyRows')
  return { headers: headers.map((header) => header.trim()), rows }
}

// CSV that Excel in Ukrainian opens as it is (the product export, INV-8, and the daily report): `;` between fields
// (Ukrainian Excel uses the comma for decimals), CRLF line ends, and a UTF-8
// byte order mark so Cyrillic is read as UTF-8.

const needsQuotes = /[;"\r\n]/
// A cell a spreadsheet would run as a formula (CSV injection).
const formula = /^[=+\-@\t\r]/

const cell = (value: string, isText: boolean): string => {
  const safe = isText && formula.test(value) ? `'${value}` : value
  return needsQuotes.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe
}

// `textColumns`: the columns holding free text (names, notes), which are
// guarded against formulas; numbers such as "-3" are left as they are.
export const toCsv = (rows: readonly (readonly string[])[], textColumns: readonly number[] = []): string => {
  const text = new Set(textColumns)
  return `﻿${rows.map((row) => row.map((value, index) => cell(value, text.has(index))).join(';')).join('\r\n')}\r\n`
}

// Saves CSV text as a file through the browser's download, offline too.
export const downloadCsv = (csv: string, fileName: string): void => {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  URL.revokeObjectURL(url)
}

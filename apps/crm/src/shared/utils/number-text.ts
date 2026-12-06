import { MoneyMinorSchema, QuantitySchema } from '@auto-crm/core'
import { z } from 'zod'

// Numbers as people type them, for forms, scan lists and CSV rows. Spaces
// (including the narrow ones Intl puts in numbers) are ignored, and a comma or
// a dot separates the decimals. Blank is null.

const numberText = (maxDecimals: number) =>
  z.string().transform((text) => text.replace(/\s/g, '').replace(',', '.'))
    .refine((text) => text === '' || new RegExp(`^\\d+(\\.\\d{1,${maxDecimals}})?$`).test(text))

// Hryvnias as typed, e.g. "250,50", to kopiykas. Too large an amount fails
// here, like it would in the service.
export const MoneyTextSchema = numberText(2).transform((text) => {
  if (text === '') return null
  const [whole = '0', fraction = ''] = text.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}).pipe(MoneyMinorSchema.nullable())

// A quantity with up to three decimals that fits the database.
export const QuantityTextSchema = numberText(3).transform((text) => (text === '' ? null : Number(text))).pipe(QuantitySchema.nullable())

// Stored values as people type them, for forms and CSV export: kopiykas as
// hryvnias with a decimal comma, quantities with a decimal comma.
export const toMoneyText = (minor: number | null): string => {
  if (minor === null) return ''
  const sign = minor < 0 ? '-' : ''
  const amount = Math.abs(minor)
  return `${sign}${String(Math.floor(amount / 100))},${String(amount % 100).padStart(2, '0')}`
}

export const toQuantityText = (quantity: number | null): string =>
  quantity === null ? '' : String(quantity).replace('.', ',')

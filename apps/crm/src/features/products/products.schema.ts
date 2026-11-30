import { IdSchema, MovementTypeSchema, ProductUnitSchema, QuantitySchema, toQuantityDelta, validateMovement } from '@auto-crm/core'
import { z } from 'zod'

import { MoneyTextSchema, QuantityTextSchema } from '@/shared/number-text'

// zod schemas for the product forms: they turn what the user typed into the
// product service's input. The service validates again.

// Trimmed text; blank is none.
const OptionalText = z.string().trim().transform((text) => (text === '' ? null : text))

export const ProductFormSchema = z.object({
  name: z.string().trim().min(1),
  sku: OptionalText,
  description: OptionalText,
  categoryId: IdSchema.nullable(),
  unit: ProductUnitSchema,
  costPrice: MoneyTextSchema,
  salePrice: MoneyTextSchema,
  minStock: QuantityTextSchema,
  locationNote: OptionalText,
}).transform(({ costPrice, salePrice, ...fields }) => ({
  ...fields,
  costPriceMinor: costPrice,
  salePriceMinor: salePrice,
}))

export type ProductForm = z.input<typeof ProductFormSchema>

// A movement as typed: how much was received, sold and so on. Only an
// adjustment takes a sign ("-2"). The ledger rules come from core, so the form
// refuses what the service and the server would.
export const MovementFormSchema = z.object({
  type: MovementTypeSchema,
  quantity: z.string().transform((text) => text.replace(/\s/g, '').replace(',', '.'))
    .refine((text) => /^[+-]?\d+(\.\d{1,3})?$/.test(text))
    .transform(Number)
    .pipe(QuantitySchema),
  note: OptionalText,
}).superRefine(({ type, quantity, note }, ctx) => {
  switch (validateMovement({ type, quantityDelta: toQuantityDelta(type, quantity), note })) {
    case 'zeroQuantity':
    case 'wrongSign':
      ctx.addIssue({ code: 'custom', path: ['quantity'], message: 'quantity' })
      break
    case 'noteRequired':
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'note' })
      break
    case null:
      break
  }
})
export type MovementForm = z.input<typeof MovementFormSchema>

// The form's fields as text, for editing an existing product.
export const toMoneyText = (minor: number | null): string =>
  minor === null ? '' : `${Math.floor(minor / 100)},${String(minor % 100).padStart(2, '0')}`

export const toQuantityText = (quantity: number | null): string =>
  quantity === null ? '' : String(quantity).replace('.', ',')

// The names of the fields that failed, e.g. { salePrice: true }.
export const invalidFields = (error: z.ZodError): Partial<Record<string, true>> =>
  Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), true]))

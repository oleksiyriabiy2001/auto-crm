import { IbanSchema, TaxIdSchema } from '@auto-crm/core'
import { z } from 'zod'

import { QuantityTextSchema } from '@/shared/utils/number-text'

// The settings form as typed, turned into the settings service's input. The
// service validates again.

// Blank is none.
const blankToNull = (text: string): string | null => (text === '' ? null : text)
const OptionalText = z.string().trim().transform(blankToNull)
// Codes are often typed or pasted with spaces ("UA21 3223 ..."): those go.
const compact = (text: string): string => text.replace(/\s/g, '')

export const SettingsFormSchema = z.object({
  displayName: z.string().trim().min(1),
  legalName: OptionalText,
  taxId: z.string().transform(compact).transform(blankToNull).pipe(TaxIdSchema.nullable()),
  iban: z.string().transform((text) => compact(text).toUpperCase()).transform(blankToNull).pipe(IbanSchema.nullable()),
  address: OptionalText,
  phone: OptionalText,
  email: z.string().trim().transform(blankToNull).pipe(z.email().nullable()),
  defaultMinStock: QuantityTextSchema,
  shiftsEnabled: z.boolean(),
})

export type SettingsForm = z.input<typeof SettingsFormSchema>

// The names of the fields that failed, e.g. { iban: true }.
export const invalidFields = (error: z.ZodError): Partial<Record<string, true>> =>
  Object.fromEntries(error.issues.map((issue) => [String(issue.path[0]), true]))

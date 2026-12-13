import type { Id } from '@auto-crm/core'
import { IdSchema } from '@auto-crm/core'
import { z } from 'zod'

import { QuantityTextSchema } from '@/shared/utils/number-text'
import type { MovementInput } from '@/shared/services/stock.service'

// SCN-3: the scan screen's modes. Lookup shows the scanned product; the others
// build a list (each scan adds one) that is recorded as movements together.
export const ScanModeSchema = z.enum(['lookup', 'receive', 'sale', 'consume', 'return'])
export type ScanMode = z.infer<typeof ScanModeSchema>
export type ListMode = Exclude<ScanMode, 'lookup'>

// A product on the list. The quantity is kept as typed, so a half-typed "1,"
// is not lost.
const ScanLineSchema = z.object({ productId: IdSchema, quantity: z.string() })
export type ScanLine = z.infer<typeof ScanLineSchema>

// Each list mode keeps its own list, so switching modes never turns scanned
// deliveries into sales.
const ScanDraftSchema = z.object({
  mode: ScanModeSchema,
  lists: z.object({
    receive: z.array(ScanLineSchema),
    sale: z.array(ScanLineSchema),
    consume: z.array(ScanLineSchema),
    // A draft saved before returns had none.
    return: z.array(ScanLineSchema).default([]),
  }),
})
export type ScanDraft = z.infer<typeof ScanDraftSchema>

export const EMPTY_SCAN_DRAFT: ScanDraft = { mode: 'lookup', lists: { receive: [], sale: [], consume: [], return: [] } }

// A positive quantity typed on a line, or null.
const lineQuantity = (text: string): number | null => {
  const parsed = QuantityTextSchema.safeParse(text)
  return parsed.success && parsed.data !== null && parsed.data > 0 ? parsed.data : null
}

const toText = (quantity: number): string => String(Math.round(quantity * 1000) / 1000).replace('.', ',')

// One more of a product, which moves to the top of the list.
export const addScan = (lines: readonly ScanLine[], productId: Id): ScanLine[] => {
  const current = lines.find((line) => line.productId === productId)
  const quantity = current ? toText((lineQuantity(current.quantity) ?? 0) + 1) : '1'
  return [{ productId, quantity }, ...lines.filter((line) => line.productId !== productId)]
}

export const setLineQuantity = (lines: readonly ScanLine[], productId: Id, quantity: string): ScanLine[] =>
  lines.map((line) => (line.productId === productId ? { ...line, quantity } : line))

export const removeLine = (lines: readonly ScanLine[], productId: Id): ScanLine[] =>
  lines.filter((line) => line.productId !== productId)

// The list as movements of the mode's type, or the products whose quantity
// still needs fixing.
export const toMovements = (lines: readonly ScanLine[], type: ListMode): { movements: MovementInput[], invalid: Id[] } => {
  const invalid = lines.filter((line) => lineQuantity(line.quantity) === null).map((line) => line.productId)
  const movements = lines.flatMap((line) => {
    const quantity = lineQuantity(line.quantity)
    return quantity === null ? [] : [{ productId: line.productId, type, quantity, note: null }]
  })
  return { movements, invalid }
}

// A draft saved on the device: checked like any other input, since storage can
// hold anything (an older version, a hand edit).
export const parseScanDraft = (saved: string | null): ScanDraft => {
  if (saved === null) return EMPTY_SCAN_DRAFT
  try {
    const draft = ScanDraftSchema.safeParse(JSON.parse(saved))
    return draft.success ? draft.data : EMPTY_SCAN_DRAFT
  } catch {
    return EMPTY_SCAN_DRAFT
  }
}

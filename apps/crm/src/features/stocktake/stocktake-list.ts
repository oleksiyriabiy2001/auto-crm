import type { Id } from '@auto-crm/core'
import { countDifference, IdSchema, QuantitySchema, UtcTimestampSchema } from '@auto-crm/core'
import { z } from 'zod'

import { QuantityTextSchema } from '@/shared/utils/number-text'
import type { MovementInput } from '@/shared/services/stock.service'

// STK-5: a stocktake in progress. Each line keeps the stock from when its
// product was first counted (see countDifference in core). The count is kept
// as typed, so a half-typed "1," is not lost.
const StocktakeLineSchema = z.object({ productId: IdSchema, counted: z.string(), stockWhenCounted: QuantitySchema })
export type StocktakeLine = z.infer<typeof StocktakeLineSchema>

const StocktakeDraftSchema = z.object({ startedAt: UtcTimestampSchema, lines: z.array(StocktakeLineSchema) })
export type StocktakeDraft = z.infer<typeof StocktakeDraftSchema>

// A count as typed: zero or more; blank is not a count.
const countOf = (text: string): number | null => {
  const parsed = QuantityTextSchema.safeParse(text)
  return parsed.success ? parsed.data : null
}

const toText = (quantity: number): string => String(Math.round(quantity * 1000) / 1000).replace('.', ',')

// A scan: one more of the product, which moves to the top.
export const addCount = (lines: readonly StocktakeLine[], productId: Id, currentStock: number): StocktakeLine[] => {
  const current = lines.find((line) => line.productId === productId)
  const line = current
    ? { ...current, counted: toText((countOf(current.counted) ?? 0) + 1) }
    : { productId, counted: '1', stockWhenCounted: currentStock }
  return [line, ...lines.filter((other) => other.productId !== productId)]
}

// A product picked by name (it may have no barcode): on top, with its count
// left for the user to type, or unchanged if it is already on the list.
export const addProduct = (lines: readonly StocktakeLine[], productId: Id, currentStock: number): StocktakeLine[] => {
  const line = lines.find((other) => other.productId === productId) ?? { productId, counted: '', stockWhenCounted: currentStock }
  return [line, ...lines.filter((other) => other.productId !== productId)]
}

export const setCounted = (lines: readonly StocktakeLine[], productId: Id, counted: string): StocktakeLine[] =>
  lines.map((line) => (line.productId === productId ? { ...line, counted } : line))

export const removeLine = (lines: readonly StocktakeLine[], productId: Id): StocktakeLine[] =>
  lines.filter((line) => line.productId !== productId)

// The adjustments that make stock match the count. `uncounted` lists the
// products left off the list with their stock now; they count as zero (a full
// stocktake), so pass an empty list for a partial one.
export const stocktakeAdjustments = (
  lines: readonly StocktakeLine[],
  options: { note: string, uncounted: readonly { productId: Id, quantity: number }[] },
): { adjustments: MovementInput[], invalid: Id[] } => {
  const invalid: Id[] = []
  const adjustments: MovementInput[] = []
  const adjust = (productId: Id, quantity: number) => {
    if (quantity !== 0) adjustments.push({ productId, type: 'adjustment', quantity, note: options.note })
  }
  for (const line of lines) {
    const counted = countOf(line.counted)
    if (counted === null) invalid.push(line.productId)
    else adjust(line.productId, countDifference(counted, line.stockWhenCounted))
  }
  for (const { productId, quantity } of options.uncounted) adjust(productId, countDifference(0, quantity))
  return { adjustments, invalid }
}

// A count saved on the device, checked like any other input. Null when none is
// in progress or what is saved cannot be read.
export const parseStocktakeDraft = (saved: string | null): StocktakeDraft | null => {
  if (saved === null) return null
  try {
    const draft = StocktakeDraftSchema.safeParse(JSON.parse(saved))
    return draft.success ? draft.data : null
  } catch {
    return null
  }
}

import { z } from 'zod'

export const MovementTypeSchema = z.enum([
  'initial',
  'receive',
  'sale',
  'consume',
  'adjustment',
  'write_off',
  // A customer brought goods back: they return to stock.
  'return',
  // An admin cancelled a receipt recorded by mistake: its goods come back.
  // Written only by receipt.cancel, never recorded by hand.
  'cancel',
])
export type MovementType = z.infer<typeof MovementTypeSchema>

type Sign = 'positive' | 'negative' | 'either'

const SIGNS: Record<MovementType, Sign> = {
  initial: 'positive',
  receive: 'positive',
  sale: 'negative',
  consume: 'negative',
  adjustment: 'either',
  write_off: 'negative',
  return: 'positive',
  cancel: 'positive',
}

export type MovementError = 'zeroQuantity' | 'wrongSign' | 'noteRequired'

export interface MovementInput {
  type: MovementType
  quantityDelta: number
  note: string | null
}

// Returns why a movement breaks the ledger rules, or null if it is valid.
export const validateMovement = ({ type, quantityDelta, note }: MovementInput): MovementError | null => {
  if (quantityDelta === 0) return 'zeroQuantity'
  const sign = SIGNS[type]
  if (sign === 'positive' && quantityDelta < 0) return 'wrongSign'
  if (sign === 'negative' && quantityDelta > 0) return 'wrongSign'
  if (type === 'adjustment' && (note === null || note.trim() === '')) return 'noteRequired'
  return null
}

// The ledger delta for a quantity the user typed. Users type how much was
// received, sold or written off, so only an adjustment keeps its own sign; a
// negative entry for another type comes back with the wrong sign, for
// validateMovement to catch.
export const toQuantityDelta = (type: MovementType, quantity: number): number =>
  SIGNS[type] === 'negative' ? -quantity : quantity

// Quantities have three decimals, so sums run on integer thousandths to avoid
// float drift (0.1 + 0.2 must be 0.3).
const SCALE = 1000
const toThousandths = (quantity: number): number => Math.round(quantity * SCALE)

export const sumStock = (movements: readonly { quantityDelta: number }[]): number =>
  movements.reduce((total, m) => total + toThousandths(m.quantityDelta), 0) / SCALE

// STK-5: the adjustment a stocktake makes for one product. It compares the
// count with the stock when that product was counted, not with the stock when
// the count is applied: a sale after the shelf was counted is already in the
// ledger and must not be counted again.
export const countDifference = (counted: number, stockWhenCounted: number): number =>
  sumStock([{ quantityDelta: counted }, { quantityDelta: -stockWhenCounted }])

// Negative stock is allowed and flagged, never rejected.
export const isNegativeStock = (quantity: number): boolean => quantity < 0

// A product's own threshold, else the shop's default (SET-1).
export const lowStockThreshold = (own: number | null, shopDefault: number | null): number | null =>
  own ?? shopDefault

// At or below the threshold counts as low. No threshold means never low.
export const isLowStock = (quantity: number, minStock: number | null): boolean =>
  minStock !== null && quantity <= minStock

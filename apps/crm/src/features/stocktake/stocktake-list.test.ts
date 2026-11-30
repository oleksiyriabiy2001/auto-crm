import { describe, expect, it } from 'vitest'

import type { StocktakeLine } from './stocktake-list'
import { addCount, addProduct, parseStocktakeDraft, removeLine, setCounted, stocktakeAdjustments } from './stocktake-list'

const OIL = '0190a5d0-0000-7000-8000-0000000000f1'
const FILTER = '0190a5d0-0000-7000-8000-0000000000f2'
const PADS = '0190a5d0-0000-7000-8000-0000000000f3'
const NOTE = 'Інвентаризація 30.11.2026'

describe('counting', () => {
  it('counts one per scan and keeps the stock from when the product was first counted', () => {
    let lines: StocktakeLine[] = []
    lines = addCount(lines, OIL, 7)
    lines = addCount(lines, FILTER, 2)
    lines = addCount(lines, OIL, 6) // a sale happened meanwhile
    expect(lines).toStrictEqual([
      { productId: OIL, counted: '2', stockWhenCounted: 7 },
      { productId: FILTER, counted: '1', stockWhenCounted: 2 },
    ])
  })

  it('adds a product found by name with an empty count, to be typed', () => {
    expect(addProduct([{ productId: OIL, counted: '2', stockWhenCounted: 7 }], FILTER, 2)).toStrictEqual([
      { productId: FILTER, counted: '', stockWhenCounted: 2 },
      { productId: OIL, counted: '2', stockWhenCounted: 7 },
    ])
  })

  it('moves a product added again to the top without changing its count', () => {
    const lines = [{ productId: OIL, counted: '2', stockWhenCounted: 7 }, { productId: FILTER, counted: '5', stockWhenCounted: 2 }]
    expect(addProduct(lines, FILTER, 9)[0]).toStrictEqual({ productId: FILTER, counted: '5', stockWhenCounted: 2 })
  })

  it('edits and removes lines', () => {
    const lines = [{ productId: OIL, counted: '2', stockWhenCounted: 7 }]
    expect(setCounted(lines, OIL, '0')).toStrictEqual([{ productId: OIL, counted: '0', stockWhenCounted: 7 }])
    expect(removeLine(lines, OIL)).toStrictEqual([])
  })
})

describe('stocktakeAdjustments', () => {
  const lines = [
    { productId: OIL, counted: '5', stockWhenCounted: 7 },
    { productId: FILTER, counted: '2', stockWhenCounted: 2 },
    { productId: PADS, counted: '0', stockWhenCounted: -1 },
  ]

  it('makes one adjustment with the note for each product whose count differs', () => {
    expect(stocktakeAdjustments(lines, { note: NOTE, uncounted: [] })).toStrictEqual({
      adjustments: [
        { productId: OIL, type: 'adjustment', quantity: -2, note: NOTE },
        { productId: PADS, type: 'adjustment', quantity: 1, note: NOTE },
      ],
      invalid: [],
    })
  })

  it('can treat products not counted as gone, for a full stocktake', () => {
    const uncounted = [{ productId: '0190a5d0-0000-7000-8000-0000000000f4', quantity: 3 }, { productId: '0190a5d0-0000-7000-8000-0000000000f5', quantity: 0 }]
    expect(stocktakeAdjustments([], { note: NOTE, uncounted }).adjustments).toStrictEqual([
      { productId: '0190a5d0-0000-7000-8000-0000000000f4', type: 'adjustment', quantity: -3, note: NOTE },
    ])
  })

  it('names lines whose count is blank or not a number, and applies none of them', () => {
    const result = stocktakeAdjustments([{ productId: OIL, counted: '', stockWhenCounted: 7 }, { productId: FILTER, counted: 'x', stockWhenCounted: 1 }], { note: NOTE, uncounted: [] })
    expect(result.invalid).toStrictEqual([OIL, FILTER])
    expect(result.adjustments).toStrictEqual([])
  })
})

describe('parseStocktakeDraft', () => {
  it('reads a count in progress and treats a missing or damaged one as none', () => {
    const draft = { startedAt: '2026-11-30T09:00:00.000Z', lines: [{ productId: OIL, counted: '2', stockWhenCounted: 7 }] }
    expect(parseStocktakeDraft(JSON.stringify(draft))).toStrictEqual(draft)
    expect(parseStocktakeDraft(null)).toBeNull()
    expect(parseStocktakeDraft('{"lines": 3}')).toBeNull()
    expect(parseStocktakeDraft('nope')).toBeNull()
  })
})

import { describe, expect, it } from 'vitest'

import type { ScanLine } from './scan-list'
import { addScan, EMPTY_SCAN_DRAFT, parseScanDraft, removeLine, setLineQuantity, toMovements } from './scan-list'

const OIL = '0190a5d0-0000-7000-8000-0000000000f1'
const FILTER = '0190a5d0-0000-7000-8000-0000000000f2'

describe('addScan', () => {
  it('adds one per scan, with the latest scanned product on top', () => {
    let lines: ScanLine[] = []
    lines = addScan(lines, OIL)
    lines = addScan(lines, FILTER)
    lines = addScan(lines, OIL)
    expect(lines).toStrictEqual([{ productId: OIL, quantity: '2' }, { productId: FILTER, quantity: '1' }])
  })

  it('adds one to a typed decimal quantity, written with a comma', () => {
    expect(addScan([{ productId: OIL, quantity: '1,5' }], OIL)).toStrictEqual([{ productId: OIL, quantity: '2,5' }])
  })

  it('starts again from one when the typed quantity is not a number', () => {
    expect(addScan([{ productId: OIL, quantity: 'abc' }], OIL)).toStrictEqual([{ productId: OIL, quantity: '1' }])
  })
})

describe('editing lines', () => {
  const lines = [{ productId: OIL, quantity: '2' }, { productId: FILTER, quantity: '1' }]

  it('changes a quantity as typed and removes a line', () => {
    expect(setLineQuantity(lines, FILTER, '3,')).toStrictEqual([{ productId: OIL, quantity: '2' }, { productId: FILTER, quantity: '3,' }])
    expect(removeLine(lines, OIL)).toStrictEqual([{ productId: FILTER, quantity: '1' }])
  })
})

describe('toMovements', () => {
  it('turns the list into movements of the mode\'s type', () => {
    expect(toMovements([{ productId: OIL, quantity: '1,5' }, { productId: FILTER, quantity: '2' }], 'sale')).toStrictEqual({
      movements: [
        { productId: OIL, type: 'sale', quantity: 1.5, note: null },
        { productId: FILTER, type: 'sale', quantity: 2, note: null },
      ],
      invalid: [],
    })
  })

  it('names the lines whose quantity is blank, zero or not a number', () => {
    const lines = [{ productId: OIL, quantity: '0' }, { productId: FILTER, quantity: '' }, { productId: 'x', quantity: '1' }]
    expect(toMovements(lines, 'receive').invalid).toStrictEqual([OIL, FILTER])
  })
})

describe('parseScanDraft', () => {
  it('reads a saved draft and falls back to an empty one when it is missing or damaged', () => {
    const draft = { mode: 'receive', lists: { receive: [{ productId: OIL, quantity: '2' }], sale: [], consume: [], return: [] } }
    expect(parseScanDraft(JSON.stringify(draft))).toStrictEqual(draft)
    // Saved before returns existed: kept, with an empty returns list.
    const { receive, sale, consume } = draft.lists
    expect(parseScanDraft(JSON.stringify({ ...draft, lists: { receive, sale, consume } }))).toStrictEqual(draft)
    expect(parseScanDraft(null)).toStrictEqual(EMPTY_SCAN_DRAFT)
    expect(parseScanDraft('{"mode":"teleport"}')).toStrictEqual(EMPTY_SCAN_DRAFT)
    expect(parseScanDraft('not json')).toStrictEqual(EMPTY_SCAN_DRAFT)
  })
})

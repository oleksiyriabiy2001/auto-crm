import { describe, expect, it } from 'vitest'

import { columnPath, niceTicks } from './chart-geometry'

describe('niceTicks', () => {
  it('rounds the axis to clean steps that cover the largest value', () => {
    expect(niceTicks(87)).toStrictEqual([0, 20, 40, 60, 80, 100])
    expect(niceTicks(4.5)).toStrictEqual([0, 1, 2, 3, 4, 5])
    expect(niceTicks(1200)).toStrictEqual([0, 500, 1000, 1500])
  })

  it('still draws an axis when everything is zero', () => {
    expect(niceTicks(0)).toStrictEqual([0, 1])
  })
})

describe('columnPath', () => {
  it('rounds the data end and keeps the baseline square', () => {
    expect(columnPath(10, 20, 24, 100, 4)).toBe('M10,120 V24 Q10,20 14,20 H30 Q34,20 34,24 V120 Z')
  })

  it('shrinks the rounding for a column shorter than its radius, and draws nothing for zero', () => {
    expect(columnPath(0, 98, 10, 2, 4)).toBe('M0,100 V100 Q0,98 2,98 H8 Q10,98 10,100 V100 Z')
    expect(columnPath(0, 100, 10, 0, 4)).toBe('')
  })
})

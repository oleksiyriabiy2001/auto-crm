import { describe, expect, it } from 'vitest'

import { periodSpan } from './chart-periods'

describe('periodSpan', () => {
  const range = { from: '2026-12-01', to: '2026-12-06' }

  it('clips a week to the selected range, so a range starting midweek does not show the Monday before it', () => {
    expect(periodSpan('2026-11-30', 'week', range)).toStrictEqual({ first: '2026-12-01', last: '2026-12-06' })
  })

  it('keeps a whole week inside the range', () => {
    expect(periodSpan('2026-11-23', 'week', { from: '2026-11-01', to: '2026-12-31' })).toStrictEqual({ first: '2026-11-23', last: '2026-11-29' })
  })

  it('ends a month on its last day, or at the range end', () => {
    expect(periodSpan('2026-02-01', 'month', { from: '2026-01-15', to: '2026-12-31' })).toStrictEqual({ first: '2026-02-01', last: '2026-02-28' })
    expect(periodSpan('2026-12-01', 'month', range)).toStrictEqual({ first: '2026-12-01', last: '2026-12-06' })
  })
})

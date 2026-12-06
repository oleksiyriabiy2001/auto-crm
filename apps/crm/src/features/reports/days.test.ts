import { describe, expect, it } from 'vitest'

import { addDays } from './days'

describe('addDays', () => {
  it('moves across month and year ends, and back', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('ignores the clock change at the end of March', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-03-29', 1)).toBe('2026-03-30')
  })
})

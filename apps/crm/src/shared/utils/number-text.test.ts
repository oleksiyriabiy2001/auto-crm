import { describe, expect, it } from 'vitest'

import { MoneyTextSchema, QuantityTextSchema } from './number-text'

// Numbers as people type them in Ukrainian: a comma for decimals, spaces
// between thousands (the product form's own tests cover more cases).
describe('QuantityTextSchema', () => {
  it.each<[string, number | null]>([
    ['1', 1],
    [' 1,5 ', 1.5],
    ['0,125', 0.125],
    ['1 000', 1000],
    ['', null],
  ])('reads "%s"', (text, quantity) => {
    expect(QuantityTextSchema.parse(text)).toBe(quantity)
  })

  it.each(['-1', '1,2345', 'abc', '1000000000'])('refuses "%s"', (text) => {
    expect(QuantityTextSchema.safeParse(text).success).toBe(false)
  })
})

describe('MoneyTextSchema', () => {
  it('reads hryvnias as kopiykas', () => {
    expect(MoneyTextSchema.parse('250,50')).toBe(25_050)
    expect(MoneyTextSchema.parse('')).toBeNull()
  })
})

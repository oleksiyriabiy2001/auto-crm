import { describe, expect, it } from 'vitest'

import { matchProducts } from './product-search'

const product = (name: string, sku: string | null = null) => ({ name, sku })

describe('matchProducts', () => {
  const products = [
    product('Фільтр масляний W 712/95', 'FLT-712'),
    product('Фільтр повітряний C 30 005'),
    product('Колодки гальмівні передні', 'BRK-1'),
  ]

  it('finds products by part of the name or SKU, ignoring case and spaces around', () => {
    expect(matchProducts(products, '  фільтр ').map((match) => match.name)).toStrictEqual([
      'Фільтр масляний W 712/95',
      'Фільтр повітряний C 30 005',
    ])
    expect(matchProducts(products, 'brk').map((match) => match.name)).toStrictEqual(['Колодки гальмівні передні'])
  })

  it('finds nothing for blank text', () => {
    expect(matchProducts(products, '   ')).toStrictEqual([])
  })

  it('returns at most the limit', () => {
    const many = Array.from({ length: 20 }, (_, index) => product(`Хомут ${String(index)}`))
    expect(matchProducts(many, 'хомут')).toHaveLength(8)
    expect(matchProducts(many, 'хомут', 3)).toHaveLength(3)
  })
})

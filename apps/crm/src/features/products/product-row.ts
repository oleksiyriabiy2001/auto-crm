import type { Id } from '@auto-crm/core'

import { formatMoney, formatQuantity } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import type { ProductView } from '@/shared/services/product.service'

// A product as the list shows it, in the table and on phone cards alike.
export interface ProductRow {
  id: Id
  name: string
  sku: string | null
  pending: boolean
  quantity: string // "3 шт"
  price: string | null // "250,50 грн", null without a sale price
  stock: 'negative' | 'low' | 'ok'
}

export const toProductRow = (product: ProductView): ProductRow => ({
  id: product.id,
  name: product.name,
  sku: product.sku,
  pending: product.pending,
  quantity: `${formatQuantity(product.quantity)} ${unitLabel(product.unit)}`,
  price: product.salePriceMinor === null ? null : formatMoney(product.salePriceMinor, product.currency),
  stock: product.isNegativeStock ? 'negative' : product.isLowStock ? 'low' : 'ok',
})

// The colour of a stock figure.
export const stockClass = (stock: ProductRow['stock']): string => {
  switch (stock) {
    case 'negative':
      return 'font-semibold text-red-700'
    case 'low':
      return 'font-semibold text-amber-700'
    case 'ok':
      return ''
  }
}

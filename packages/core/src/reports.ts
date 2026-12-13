import type { MovementType } from './stock'
import type { Id, UtcTimestamp } from './primitives'
import { isLowStock, lowStockThreshold, sumStock } from './stock'

// SPEC "Analytics": reports computed on the device from the local ledger, so
// they work offline and the same on any backend. Days are calendar days in the
// shop's time zone, so a sale at 01:00 on the 1st counts in that month.

// What reports need of a product: its fields plus its current stock and live
// barcodes (the app's product view has these).
export interface ReportProduct {
  id: Id
  name: string
  categoryId: Id | null
  costPriceMinor: number | null
  salePriceMinor: number | null
  minStock: number | null
  quantity: number
  barcodes: readonly string[]
}

export interface ReportMovement {
  productId: Id
  type: MovementType
  quantityDelta: number
  occurredAt: UtcTimestamp
}

// Inclusive, as calendar days: 'YYYY-MM-DD'.
export interface ReportRange {
  from: string
  to: string
}

export type ReportBucket = 'week' | 'month'

const OUTGOING: ReadonlySet<MovementType> = new Set(['sale', 'consume'])
// Outgoing stock as totals count it: a cancelled receipt's lines come back as
// `cancel` movements, which undo its sales.
const NET_OUTGOING: ReadonlySet<MovementType> = new Set(['sale', 'consume', 'cancel'])

// Creating an Intl formatter is slow and reports format every movement, so
// one is kept per time zone.
const dayFormats = new Map<string, Intl.DateTimeFormat>()

// The calendar day of a moment in a time zone, as 'YYYY-MM-DD'.
export const dayInZone = (utc: UtcTimestamp, timeZone: string): string => {
  let format = dayFormats.get(timeZone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    dayFormats.set(timeZone, format)
  }
  return format.format(new Date(utc))
}

const inRange = (day: string, range: ReportRange): boolean => day >= range.from && day <= range.to

// The products in a category or any of its subcategories; all without one.
export const productsInCategory = <P extends ReportProduct>(
  products: readonly P[],
  categories: readonly { id: Id, parentId: Id | null }[],
  categoryId: Id | null,
): P[] => {
  if (categoryId === null) return [...products]
  const included = new Set([categoryId])
  let grew = true
  while (grew) {
    grew = false
    for (const category of categories) {
      if (category.parentId !== null && included.has(category.parentId) && !included.has(category.id)) {
        included.add(category.id)
        grew = true
      }
    }
  }
  return products.filter((product) => product.categoryId !== null && included.has(product.categoryId))
}

// Negative stock is a data problem (see dataQuality), not stock: it adds no
// units and no value.
export const stockOverview = (products: readonly ReportProduct[]) => {
  const onHand = products.filter((product) => product.quantity > 0)
  const value = (price: (product: ReportProduct) => number | null) =>
    onHand.reduce((total, product) => total + Math.round(product.quantity * (price(product) ?? 0)), 0)
  return {
    productCount: products.length,
    unitsOnHand: sumStock(onHand.map((product) => ({ quantityDelta: product.quantity }))),
    valueAtCostMinor: value((product) => product.costPriceMinor),
    valueAtSaleMinor: value((product) => product.salePriceMinor),
  }
}

// At or below the threshold (the product's own, else the shop's default), or
// out of stock even without one; the most short of their threshold first.
export const lowStock = <P extends ReportProduct>(products: readonly P[], defaultMinStock: number | null): P[] => {
  const shortfall = (product: P): number =>
    product.quantity - (lowStockThreshold(product.minStock, defaultMinStock) ?? 0)
  return products
    .filter((product) => product.quantity <= 0
      || isLowStock(product.quantity, lowStockThreshold(product.minStock, defaultMinStock)))
    .sort((a, b) => shortfall(a) - shortfall(b) || a.quantity - b.quantity)
}

const parseDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`)
const formatDay = (date: Date): string => date.toISOString().slice(0, 10)

const bucketStart = (day: string, bucket: ReportBucket): string => {
  if (bucket === 'month') return `${day.slice(0, 7)}-01`
  const date = parseDay(day)
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7)) // back to Monday
  return formatDay(date)
}

const nextBucket = (start: string, bucket: ReportBucket): string => {
  const date = parseDay(start)
  if (bucket === 'month') date.setUTCMonth(date.getUTCMonth() + 1)
  else date.setUTCDate(date.getUTCDate() + 7)
  return formatDay(date)
}

// Received against sold or consumed, per week (from Monday) or month, empty
// periods included. Opening counts, adjustments and write-offs are neither; a
// cancelled sale is not sold.
export const movementsByPeriod = (
  movements: readonly ReportMovement[],
  range: ReportRange,
  bucket: ReportBucket,
  timeZone: string,
): { start: string, received: number, outgoing: number }[] => {
  const totals = new Map<string, { received: number[], outgoing: number[] }>()
  for (let start = bucketStart(range.from, bucket); start <= range.to; start = nextBucket(start, bucket)) {
    totals.set(start, { received: [], outgoing: [] })
  }
  for (const movement of movements) {
    const day = dayInZone(movement.occurredAt, timeZone)
    if (!inRange(day, range)) continue
    const total = totals.get(bucketStart(day, bucket))
    if (movement.type === 'receive') total?.received.push(movement.quantityDelta)
    else if (NET_OUTGOING.has(movement.type)) total?.outgoing.push(-movement.quantityDelta)
  }
  const sum = (quantities: number[]) => sumStock(quantities.map((quantityDelta) => ({ quantityDelta })))
  return [...totals].map(([start, total]) => ({ start, received: sum(total.received), outgoing: sum(total.outgoing) }))
}

// The products with the most sold or consumed in the range, cancelled sales
// left out.
export const topMovers = <P extends ReportProduct>(
  products: readonly P[],
  movements: readonly ReportMovement[],
  range: ReportRange,
  timeZone: string,
  limit: number,
): { product: P, outgoing: number }[] => {
  const outgoing = new Map<Id, number>()
  for (const movement of movements) {
    if (!NET_OUTGOING.has(movement.type) || !inRange(dayInZone(movement.occurredAt, timeZone), range)) continue
    outgoing.set(movement.productId, sumStock([{ quantityDelta: outgoing.get(movement.productId) ?? 0 }, { quantityDelta: -movement.quantityDelta }]))
  }
  return products
    .flatMap((product) => {
      const quantity = outgoing.get(product.id)
      return quantity ? [{ product, outgoing: quantity }] : []
    })
    .sort((a, b) => b.outgoing - a.outgoing)
    .slice(0, limit)
}

// Products in stock with nothing sold or consumed in the last `days`; never
// sold first, then the longest idle.
export const slowStock = <P extends ReportProduct>(
  products: readonly P[],
  movements: readonly ReportMovement[],
  days: number,
  now: Date,
): { product: P, lastOutgoingAt: UtcTimestamp | null }[] => {
  const last = new Map<Id, UtcTimestamp>()
  for (const movement of movements) {
    if (!OUTGOING.has(movement.type)) continue
    const seen = last.get(movement.productId)
    if (seen === undefined || movement.occurredAt > seen) last.set(movement.productId, movement.occurredAt)
  }
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString()
  return products
    .filter((product) => product.quantity > 0 && (last.get(product.id) ?? '') < since)
    .map((product) => ({ product, lastOutgoingAt: last.get(product.id) ?? null }))
    .sort((a, b) => (a.lastOutgoingAt ?? '').localeCompare(b.lastOutgoingAt ?? ''))
}

// Products in stock that nobody has touched in the last `days`: no movement of
// any type and no edit of the product. Their price is the likeliest to be out
// of date. Never sold first, then the longest since the last sale.
export const idleStock = <P extends ReportProduct & { updatedAt: UtcTimestamp }>(
  products: readonly P[],
  movements: readonly ReportMovement[],
  days: number,
  now: Date,
): { product: P, lastSaleAt: UtcTimestamp | null, lastActivityAt: UtcTimestamp }[] => {
  const lastMovement = new Map<Id, UtcTimestamp>()
  const lastSale = new Map<Id, UtcTimestamp>()
  const later = (map: Map<Id, UtcTimestamp>, movement: ReportMovement) => {
    const seen = map.get(movement.productId)
    if (seen === undefined || movement.occurredAt > seen) map.set(movement.productId, movement.occurredAt)
  }
  for (const movement of movements) {
    later(lastMovement, movement)
    if (OUTGOING.has(movement.type)) later(lastSale, movement)
  }
  const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString()
  return products
    .map((product) => {
      const moved = lastMovement.get(product.id) ?? ''
      return {
        product,
        lastSaleAt: lastSale.get(product.id) ?? null,
        lastActivityAt: moved > product.updatedAt ? moved : product.updatedAt,
      }
    })
    .filter((row) => row.product.quantity > 0 && row.lastActivityAt < since)
    .sort((a, b) => (a.lastSaleAt ?? '').localeCompare(b.lastSaleAt ?? ''))
}

// What makes the numbers untrustworthy: negative stock, products a scanner
// cannot find, products with no price.
export const dataQuality = <P extends ReportProduct>(products: readonly P[]) => ({
  negative: products.filter((product) => product.quantity < 0),
  noBarcode: products.filter((product) => product.barcodes.length === 0),
  noPrice: products.filter((product) => product.salePriceMinor === null),
})

// A ledger movement with the price and cost copied onto it when it was made.
export interface DailyMovement extends ReportMovement {
  unitPriceMinor: number | null
  unitCostMinor: number | null
  // 'refund' for a refund's lines, whose money is the refund's amount.
  sourceType?: string | null
}

export interface DailySalesLine<P> {
  product: P
  unitPriceMinor: number | null
  quantity: number
  revenueMinor: number | null
  costMinor: number | null
  marginMinor: number | null
}

export interface DailyConsumeLine<P> {
  product: P
  quantity: number
  costMinor: number | null
}

// Goods brought back that day, at the prices they were taken back at.
export interface DailyReturnLine<P> {
  product: P
  quantity: number
  valueMinor: number | null
  costMinor: number | null
}

// A refund's amount, by when it was given.
export interface DayRefund {
  occurredAt: UtcTimestamp
  refundMinor: number
}

interface Group<P> {
  product: P
  unitPriceMinor: number | null
  quantities: { quantityDelta: number }[]
  revenueMinor: number
  costMinor: number | null
}

// A receipt's discount, by when it was given.
export interface DayDiscount {
  occurredAt: UtcTimestamp
  discountMinor: number
}

// What the shop sold on one calendar day, at the prices it sold at (copied on
// each sale, so a later price change doesn't rewrite the day). A product sold
// at two prices gives two lines. Each sale is rounded to whole kopiykas, as it
// was charged. A sale with no price has no revenue and one with no cost no
// margin; the totals count those lines rather than guess. Parts consumed in
// repairs are listed apart, at cost. Movements of products not given (another
// category) are skipped. Receipts' discounts that day come off the revenue
// and margin totals; the lines stay at the prices sold at, since a discount
// is off a whole receipt, not a product. A cancelled receipt's lines come
// back as `cancel` movements at the receipt's time, which take its sales off
// their lines again; a line left with nothing sold is dropped.
//
// Returns are listed apart, and the money given back comes off revenue and
// margin, while the goods' cost goes back on the margin (they are in stock
// again). With `refunds`, a refund's lines count by the refund's amount (the
// seller may have changed it); without (a report by category, where a
// refund can't be split), every return counts at its price.
export const dailySales = <P extends { id: Id, name: string }>(
  products: readonly P[],
  movements: readonly DailyMovement[],
  day: string,
  timeZone: string,
  discounts: readonly DayDiscount[] = [],
  refunds: readonly DayRefund[] | null = null,
) => {
  const byId = new Map(products.map((product) => [product.id, product]))
  const sales = new Map<string, Group<P>>()
  const consumed = new Map<Id, Group<P>>()
  const returned = new Map<Id, Group<P>>()
  // The returns' value at their prices: all of them, and those of no refund.
  let returnedValueMinor = 0
  let plainReturnedValueMinor = 0
  for (const movement of movements) {
    const product = byId.get(movement.productId)
    if (!product || dayInZone(movement.occurredAt, timeZone) !== day) continue
    if (movement.type === 'return') {
      const value = Math.round(movement.quantityDelta * (movement.unitPriceMinor ?? 0))
      returnedValueMinor += value
      if (movement.sourceType !== 'refund') plainReturnedValueMinor += value
      const group = returned.get(product.id) ?? { product, unitPriceMinor: movement.unitPriceMinor, quantities: [], revenueMinor: 0, costMinor: 0 }
      group.quantities.push({ quantityDelta: movement.quantityDelta })
      group.revenueMinor += value
      group.costMinor = group.costMinor === null || movement.unitCostMinor === null ? null : group.costMinor + Math.round(movement.quantityDelta * movement.unitCostMinor)
      returned.set(product.id, group)
      continue
    }
    if (movement.type !== 'sale' && movement.type !== 'cancel' && movement.type !== 'consume') continue
    // Negative for a cancel: it undoes a sale at the same price.
    const quantity = -movement.quantityDelta
    const isSale = movement.type !== 'consume'
    const groups: Map<string, Group<P>> = isSale ? sales : consumed
    const key = isSale ? `${product.id}|${String(movement.unitPriceMinor)}` : product.id
    const group = groups.get(key) ?? { product, unitPriceMinor: movement.unitPriceMinor, quantities: [], revenueMinor: 0, costMinor: 0 }
    group.quantities.push({ quantityDelta: quantity })
    group.revenueMinor += Math.round(quantity * (movement.unitPriceMinor ?? 0))
    group.costMinor = group.costMinor === null || movement.unitCostMinor === null ? null : group.costMinor + Math.round(quantity * movement.unitCostMinor)
    groups.set(key, group)
  }
  const byName = (a: Group<P>, b: Group<P>) =>
    a.product.name.localeCompare(b.product.name, 'uk') || (a.unitPriceMinor ?? -1) - (b.unitPriceMinor ?? -1)

  const saleLines: DailySalesLine<P>[] = [...sales.values()].filter((group) => sumStock(group.quantities) !== 0).sort(byName).map((group) => {
    const revenueMinor = group.unitPriceMinor === null ? null : group.revenueMinor
    return {
      product: group.product,
      unitPriceMinor: group.unitPriceMinor,
      quantity: sumStock(group.quantities),
      revenueMinor,
      costMinor: group.costMinor,
      marginMinor: revenueMinor === null || group.costMinor === null ? null : revenueMinor - group.costMinor,
    }
  })
  const consumeLines: DailyConsumeLine<P>[] = [...consumed.values()].sort(byName)
    .map((group) => ({ product: group.product, quantity: sumStock(group.quantities), costMinor: group.costMinor }))
  const returnLines: DailyReturnLine<P>[] = [...returned.values()].sort(byName).map((group) => ({
    product: group.product,
    quantity: sumStock(group.quantities),
    valueMinor: group.unitPriceMinor === null ? null : group.revenueMinor,
    costMinor: group.costMinor,
  }))

  // Cost and margin total only the lines that have both a price and a cost, so
  // margin is always revenue minus cost of the same sales.
  const complete = saleLines.filter((line) => line.marginMinor !== null)
  const total = (values: (number | null)[]) => values.reduce<number>((sum, value) => sum + (value ?? 0), 0)
  const discountMinor = total(discounts.filter((discount) => dayInZone(discount.occurredAt, timeZone) === day).map((discount) => discount.discountMinor))
  const refundMinor = refunds === null
    ? returnedValueMinor
    : plainReturnedValueMinor + total(refunds.filter((refund) => dayInZone(refund.occurredAt, timeZone) === day).map((refund) => refund.refundMinor))
  const returnedCostMinor = total(returnLines.map((line) => line.costMinor))
  return {
    sales: saleLines,
    consumed: consumeLines,
    returned: returnLines,
    totals: {
      revenueMinor: total(saleLines.map((line) => line.revenueMinor)) - discountMinor - refundMinor,
      discountMinor,
      refundMinor,
      // Goes back on the margin: the goods are in stock again.
      returnedCostMinor,
      costMinor: total(complete.map((line) => line.costMinor)),
      marginMinor: total(complete.map((line) => line.marginMinor)) - discountMinor - refundMinor + returnedCostMinor,
      unpricedLines: saleLines.filter((line) => line.revenueMinor === null).length,
      uncostedLines: saleLines.filter((line) => line.costMinor === null).length,
      consumedCostMinor: total(consumeLines.map((line) => line.costMinor)),
    },
  }
}

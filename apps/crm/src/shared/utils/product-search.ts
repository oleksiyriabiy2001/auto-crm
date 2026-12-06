// A quick search by name or SKU, for picking a product that has no barcode
// (stocktake) or attaching a scanned code to one. The product list has its
// own fuller filter.
const LOCALE = 'uk'
const MAX_MATCHES = 8

export const matchProducts = <T extends { name: string, sku: string | null }>(
  products: readonly T[],
  search: string,
  limit = MAX_MATCHES,
): T[] => {
  const text = search.trim().toLocaleLowerCase(LOCALE)
  if (text === '') return []
  return products
    .filter((product) => product.name.toLocaleLowerCase(LOCALE).includes(text) || product.sku?.toLocaleLowerCase(LOCALE).includes(text))
    .slice(0, limit)
}

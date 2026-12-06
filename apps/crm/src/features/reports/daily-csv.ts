import type { DailyConsumeLine, DailySalesLine } from '@auto-crm/core'

import { formatDay } from '@/shared/utils/format'
import { unitLabel } from '@/shared/utils/labels'
import { toMoneyText, toQuantityText } from '@/shared/utils/number-text'

// The daily report as CSV for a spreadsheet or the accountant: one flat row per
// line, each with its date and type, so several days' files can be pasted
// together and summed or filtered. No totals row, which would be counted
// twice in a sum. Unknown amounts stay empty. Headers are part of the file's
// format, so they are fixed text, like the product export's.
export const DAILY_CSV_HEADERS = [
  'Дата', 'Тип', 'Артикул', 'Товар', 'Кількість', 'Одиниця', 'Ціна, грн', 'Сума, грн', 'Собівартість, грн', 'Маржа, грн',
]
// Free-text columns, guarded against spreadsheet formulas.
export const DAILY_CSV_TEXT_COLUMNS = [1, 2, 3, 5]

interface CsvProduct {
  sku: string | null
  name: string
  unit: Parameters<typeof unitLabel>[0]
}

export const dailyCsvRows = (
  report: { sales: readonly DailySalesLine<CsvProduct>[], consumed: readonly DailyConsumeLine<CsvProduct>[] },
  day: string,
): string[][] => {
  const date = formatDay(day)
  const line = (type: string, product: CsvProduct, quantity: number, amounts: (number | null)[]) =>
    [date, type, product.sku ?? '', product.name, toQuantityText(quantity), unitLabel(product.unit), ...amounts.map(toMoneyText)]
  return [
    DAILY_CSV_HEADERS,
    ...report.sales.map((sale) => line('Продаж', sale.product, sale.quantity, [sale.unitPriceMinor, sale.revenueMinor, sale.costMinor, sale.marginMinor])),
    ...report.consumed.map((used) => line('Використано в ремонті', used.product, used.quantity, [null, null, used.costMinor, null])),
  ]
}

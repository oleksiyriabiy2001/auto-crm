import type { DailyConsumeLine, DailyReturnLine, DailySalesLine } from '@auto-crm/core'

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

// Receipts' discounts that day are one row of their own, negative in the total
// and margin columns. Returned goods are a row each, the money negative and
// their cost back on the margin; when refunds gave back another amount than
// the goods' prices, a row holds the difference. So the file still sums to
// the day's net figures.
export const dailyCsvRows = (
  report: {
    sales: readonly DailySalesLine<CsvProduct>[]
    consumed: readonly DailyConsumeLine<CsvProduct>[]
    returned: readonly DailyReturnLine<CsvProduct>[]
    totals: { discountMinor: number, refundMinor: number }
  },
  day: string,
): string[][] => {
  const date = formatDay(day)
  const line = (type: string, product: CsvProduct, quantity: number, amounts: (number | null)[]) =>
    [date, type, product.sku ?? '', product.name, toQuantityText(quantity), unitLabel(product.unit), ...amounts.map(toMoneyText)]
  return [
    DAILY_CSV_HEADERS,
    ...report.sales.map((sale) => line('Продаж', sale.product, sale.quantity, [sale.unitPriceMinor, sale.revenueMinor, sale.costMinor, sale.marginMinor])),
    ...report.consumed.map((used) => line('Використано в ремонті', used.product, used.quantity, [null, null, used.costMinor, null])),
    ...(report.totals.discountMinor > 0
      ? [[date, 'Знижки', '', '', '', '', '', toMoneyText(-report.totals.discountMinor), '', toMoneyText(-report.totals.discountMinor)]]
      : []),
    ...report.returned.map((back) => {
      const value = back.valueMinor ?? 0
      const unitPrice = back.quantity === 0 ? null : Math.round(value / back.quantity)
      return line('Повернення', back.product, back.quantity, [
        back.valueMinor === null ? null : unitPrice,
        -value,
        back.costMinor === null ? null : -back.costMinor,
        back.costMinor === null ? -value : back.costMinor - value,
      ])
    }),
    ...refundDifference(report, date),
  ]
}

// What refunds gave back beyond (or short of) the returned goods' prices.
const refundDifference = (report: { returned: readonly DailyReturnLine<CsvProduct>[], totals: { refundMinor: number } }, date: string): string[][] => {
  const atPrices = report.returned.reduce((sum, back) => sum + (back.valueMinor ?? 0), 0)
  const difference = report.totals.refundMinor - atPrices
  return difference === 0 ? [] : [[date, 'Повернення: різниця сум', '', '', '', '', '', toMoneyText(-difference), '', toMoneyText(-difference)]]
}

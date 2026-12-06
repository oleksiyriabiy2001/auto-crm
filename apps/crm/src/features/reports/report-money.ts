import { formatMoney } from '@/shared/utils/format'

// Money in a report cell. Intl keeps a value on one line with no-break
// spaces; in a narrow cell it may still break, but only before the currency
// ("25 040,00 / грн"), never inside a word. No value shows as a dash.
export const reportMoney = (minor: number | null): string =>
  minor === null ? '—' : formatMoney(minor, 'UAH').replace(/[  ](?=\D+$)/u, ' ')

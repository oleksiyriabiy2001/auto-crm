import type { Currency } from '@auto-crm/core'

// Formats values for display with Intl, in the app's only locale.
const LOCALE = 'uk-UA'

// Days in reports are the shop's calendar days (SPEC: Ukraine only).
export const SHOP_TIME_ZONE = 'Europe/Kyiv'

const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'short', timeStyle: 'short' })
const quantityFormat = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 3 })
const moneyFormats = new Map<Currency, Intl.NumberFormat>()

export const formatDateTime = (utc: string): string => dateTimeFormat.format(new Date(utc))

// A time of day in the shop's time zone, e.g. "09:05".
const timeFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: SHOP_TIME_ZONE, hour: '2-digit', minute: '2-digit' })
export const formatTime = (utc: string): string => timeFormat.format(new Date(utc))

// Money is stored in minor units (kopiykas).
export const formatMoney = (minor: number, currency: Currency): string => {
  let format = moneyFormats.get(currency)
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, { style: 'currency', currency })
    moneyFormats.set(currency, format)
  }
  return format.format(minor / 100)
}

export const formatQuantity = (quantity: number): string => quantityFormat.format(quantity)

// A calendar day 'YYYY-MM-DD', e.g. "30.11.2026".
const dayFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' })
const shortDayFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', day: '2-digit', month: '2-digit' })
const monthFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: 'UTC', month: 'short', year: 'numeric' })
const toDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`)

export const formatDay = (day: string): string => dayFormat.format(toDate(day))

// A calendar day without the year, e.g. "30.11".
export const formatShortDay = (day: string): string => shortDayFormat.format(toDate(day))

// A chart period by its first day: "30.11" for a week, "лист. 2026 р." for a month.
export const formatPeriod = (start: string, bucket: 'week' | 'month'): string =>
  (bucket === 'week' ? shortDayFormat : monthFormat).format(toDate(start))

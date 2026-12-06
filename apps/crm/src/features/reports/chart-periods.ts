import type { ReportBucket } from '@auto-crm/core'

// The days a chart period covers inside the selected range. Weeks start on
// Monday, so the first week can begin before the range does; the chart labels
// it from the range's first day, not the Monday before it.
export const periodSpan = (
  start: string,
  bucket: ReportBucket,
  range: { from: string, to: string },
): { first: string, last: string } => {
  const date = new Date(`${start}T00:00:00.000Z`)
  if (bucket === 'week') date.setUTCDate(date.getUTCDate() + 6)
  else date.setUTCMonth(date.getUTCMonth() + 1, 0)
  const end = date.toISOString().slice(0, 10)
  return { first: start < range.from ? range.from : start, last: end > range.to ? range.to : end }
}

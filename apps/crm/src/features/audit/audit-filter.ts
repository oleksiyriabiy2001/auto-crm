import type { AuditLogEntry, Id } from '@auto-crm/core'

import type { AuditLogItem } from '@/shared/services/audit-log.service'

export interface AuditFilter {
  action: AuditLogEntry['action'] | null
  search: string // part of the product name
  productId: Id | null // one product, from its page's "history" link
}

// The audit entries matching every filter that is set, in the given order.
export const filterAuditLog = (items: readonly AuditLogItem[], filter: AuditFilter): AuditLogItem[] => {
  const search = filter.search.trim().toLocaleLowerCase('uk')
  return items.filter((item) =>
    (filter.action === null || item.entry.action === filter.action)
    && (filter.productId === null || item.productId === filter.productId)
    && (search === '' || (item.productName?.toLocaleLowerCase('uk').includes(search) ?? false)))
}

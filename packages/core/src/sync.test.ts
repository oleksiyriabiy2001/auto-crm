import { describe, expect, it } from 'vitest'
import {
  PullRequestSchema,
  AuditLogPullResponseSchema,
  PullResponseSchema,
  PushRequestSchema,
  PushResponseSchema,
} from './sync'

const operationId = '01890a5d-ac96-774b-bcce-b302099a8070'

describe('PushRequestSchema', () => {
  it('rejects an empty push', () => {
    expect(PushRequestSchema.safeParse({ operations: [] }).success).toBe(false)
  })
})

describe('PushResponseSchema', () => {
  it('accepts each result status', () => {
    const response = {
      results: [
        { operationId, status: 'accepted' },
        { operationId, status: 'duplicate' },
        { operationId, status: 'rejected', reason: 'barcodeConflict' },
        { operationId, status: 'rejected', reason: 'skuConflict' },
        { operationId, status: 'rejected', reason: 'categoryCycle' },
      ],
    }
    expect(PushResponseSchema.parse(response)).toStrictEqual(response)
  })

  it('requires a known reason on a rejection', () => {
    expect(PushResponseSchema.safeParse({ results: [{ operationId, status: 'rejected' }] }).success).toBe(false)
    expect(
      PushResponseSchema.safeParse({ results: [{ operationId, status: 'rejected', reason: 'versionConflict' }] }).success,
    ).toBe(false)
  })
})

describe('PullRequestSchema', () => {
  it('accepts a null cursor for a first pull and rejects an empty one', () => {
    expect(PullRequestSchema.safeParse({ cursor: null }).success).toBe(true)
    expect(PullRequestSchema.safeParse({ cursor: '1042' }).success).toBe(true)
    expect(PullRequestSchema.safeParse({ cursor: '' }).success).toBe(false)
  })
})

describe('PullResponseSchema', () => {
  it('accepts an empty batch', () => {
    const response = {
      changes: { categories: [], products: [], productBarcodes: [], stockMovements: [], shopSettings: [], cashRegisters: [], shifts: [], receipts: [], refunds: [], cashEntries: [] },
      cursor: '1042',
      hasMore: false,
    }
    expect(PullResponseSchema.parse(response)).toStrictEqual(response)
  })
})

describe('AuditLogPullResponseSchema', () => {
  it('accepts a page of audit entries with its own cursor', () => {
    const response = {
      entries: [{
        id: '01890a5d-ac96-774b-bcce-b302099a8060',
        tenantId: '01890a5d-ac96-774b-bcce-b302099a8058',
        actorId: '01890a5d-ac96-774b-bcce-b302099a8061',
        actorName: 'Олена',
        entity: 'product',
        entityId: '01890a5d-ac96-774b-bcce-b302099a8057',
        action: 'update',
        changes: { name: { old: 'Олива', new: 'Олива 5W-30' } },
        at: '2026-11-28T10:00:00.000000Z',
      }],
      cursor: '1042',
      hasMore: false,
    }
    expect(AuditLogPullResponseSchema.parse(response)).toStrictEqual(response)
  })
})

import { describe, expect, it } from 'vitest'
import { GatewayError, isWithinOfflineWindow } from './gateway'

describe('GatewayError', () => {
  it('carries its code and cause', () => {
    const cause = new Error('fetch failed')
    const error = new GatewayError('network', { cause })
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('GatewayError')
    expect(error.code).toBe('network')
    expect(error.cause).toBe(cause)
  })
})

describe('isWithinOfflineWindow', () => {
  const lastOnline = '2026-11-01T10:00:00.000Z'

  it('allows working offline for 14 days after the server was last reached', () => {
    expect(isWithinOfflineWindow(lastOnline, new Date('2026-11-15T10:00:00.000Z'))).toBe(true)
  })

  it('needs the server again after that', () => {
    expect(isWithinOfflineWindow(lastOnline, new Date('2026-11-15T10:00:00.001Z'))).toBe(false)
  })
})

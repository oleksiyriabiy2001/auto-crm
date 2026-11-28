import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import { rpcErrorCode } from './gateway'

// What auth.getSession() resolves with, as far as rpcErrorCode reads it.
const sessionCheck = (error: Error | null) => () => Promise.resolve({ error })

describe('rpcErrorCode', () => {
  it('reads no response at all as offline', async () => {
    expect(await rpcErrorCode(sessionCheck(null), 0, undefined)).toBe('network')
  })

  it('reads a 401 as an expired session when no session is stored any more', async () => {
    expect(await rpcErrorCode(sessionCheck(null), 401, 'PGRST301')).toBe('sessionExpired')
    expect(await rpcErrorCode(sessionCheck(new AuthApiError('Invalid Refresh Token', 400, 'refresh_token_not_found')), 401, '42501'))
      .toBe('sessionExpired')
  })

  // supabase-js keeps the session when a refresh fails on the network or an
  // auth server error, and sends the call with the publishable key meanwhile.
  it('reads a 401 as a connection problem while the stored session could not be refreshed', async () => {
    expect(await rpcErrorCode(sessionCheck(new AuthRetryableFetchError('fetch failed', 0)), 401, '42501')).toBe('network')
    expect(await rpcErrorCode(sessionCheck(new AuthRetryableFetchError('Bad Gateway', 502)), 401, '42501')).toBe('network')
  })

  it('reads a refused SQL function as access denied', async () => {
    expect(await rpcErrorCode(sessionCheck(null), 403, '42501')).toBe('accessDenied')
  })
})

import type { AuthSession, BootstrapResponse, RemoteGateway } from '@auto-crm/core'
import { GatewayError } from '@auto-crm/core'

import { gateway } from '@/gateway'
import type { SyncService } from '@/sync/sync.service'
import { syncService } from '@/sync/sync.service'

// A signed-in user with their shop open: who they are, the shop and their role.
export interface SignedIn {
  session: AuthSession
  shop: BootstrapResponse
}

// Sign-in and password use cases, one method each. Auth is the only backend
// call outside the sync engine, because it has to happen online before any
// sync can. Every method rejects with a GatewayError from @auto-crm/core.
export class AuthService {
  constructor(
    private readonly gateway: RemoteGateway,
    private readonly sync: Pick<SyncService, 'start' | 'stop' | 'offlineSession' | 'forgetSession'>,
  ) {}

  async signIn(email: string, password: string): Promise<SignedIn> {
    return this.openShop(await this.gateway.auth.signIn(email, password))
  }

  // The stored session with its shop open, or null when signed out. When the
  // backend cannot confirm the session (offline, or its auth server down), the
  // device's last session opens instead while the offline window allows it;
  // the backend keeps its own copy and refreshes it once reachable.
  async restore(): Promise<SignedIn | null> {
    let session: AuthSession | null
    try {
      session = await this.gateway.auth.getSession()
    } catch (error) {
      if (!(error instanceof GatewayError && error.code === 'network')) throw error
      session = await this.sync.offlineSession()
    }
    return session ? this.openShop(session) : null
  }

  // The screen asks first when the outbox has unsynced changes: they stay on
  // the device and are pushed when the same account signs in again.
  async signOut(): Promise<void> {
    this.sync.stop()
    await this.sync.forgetSession()
    await this.gateway.auth.signOut()
  }

  requestPasswordReset(email: string): Promise<void> {
    return this.gateway.auth.requestPasswordReset(email)
  }

  updatePassword(password: string): Promise<void> {
    return this.gateway.auth.updatePassword(password)
  }

  // Starts syncing the user's shop. If it cannot open (offline on this
  // device's first start, or access denied), signs out again, so the user is
  // never left half signed in.
  private async openShop(session: AuthSession): Promise<SignedIn> {
    try {
      return { session, shop: await this.sync.start(session) }
    } catch (error) {
      await this.gateway.auth.signOut().catch(() => undefined)
      throw error
    }
  }
}

export const authService = new AuthService(gateway, syncService)

import type { AuthSession, BootstrapResponse, DeviceRepository, Id, RemoteGateway, Role, TransactionRunner } from '@auto-crm/core'
import { can, GatewayError, isWithinOfflineWindow } from '@auto-crm/core'

import { DeviceDatabase, DexieDeviceRepository } from '@/data/device-database'
import { LocalDatabase } from '@/data/local-database'
import {
  DexieAuditLogRepository,
  DexieCashEntryRepository,
  DexieCashRegisterRepository,
  DexieCategoryRepository,
  DexieOutboxRepository,
  DexieProductBarcodeRepository,
  DexieProductRepository,
  DexieReceiptRepository,
  DexieRefundRepository,
  DexieShiftRepository,
  DexieShopSettingsRepository,
  DexieStockMovementRepository,
  DexieSyncStateRepository,
  DexieTransactionRunner,
} from '@/data/repositories'
import { gateway } from '@/gateway'
import { reportSyncProblem, setMonitoringShop } from '@/plugins/sentry.plugin'

import type { SyncEngineOptions, SyncRepositories, SyncStatus } from './sync-engine'
import { SyncEngine } from './sync-engine'

export interface SyncServiceDeps {
  now?: () => Date
  // Asks the browser not to evict the local databases (SPEC "Storage risks").
  requestPersistence: () => Promise<boolean>
  gateway: RemoteGateway
  device: DeviceRepository
  openDatabase: (tenantId: Id) => LocalDatabase
  isOnline: () => boolean
  // Calls back when the browser goes online or offline; returns a remover.
  watchNetwork: (onOnline: () => void, onOffline: () => void) => () => void
  // Runs `work` while holding the named lock, across tabs.
  lock: <T>(name: string, work: () => Promise<T>) => Promise<T>
  // Tells error tracking whose reports these are; null when no shop is open.
  onShopChange: (shop: MonitoredShop | null) => void
  engineOptions?: Partial<SyncEngineOptions>
}

// Ids and role only: no names or emails leave the device in error reports.
export interface MonitoredShop {
  tenantId: Id
  userId: Id
  role: Role
}

// What services need to work in the signed-in user's shop: who is acting,
// on which device, and the shop's local database.
export interface ShopContext {
  tenantId: Id
  userId: Id
  role: Role
  deviceId: Id
  repositories: SyncRepositories
  transactions: TransactionRunner
}

interface ActiveSync {
  context: ShopContext
  engine: SyncEngine
  db: LocalDatabase
  stopWatching: () => void
  unsubscribe: () => void
}

// Starts and stops syncing for the signed-in user. The shop and role come from
// `bootstrap` when online, or from the copy saved at the last online start.
export class SyncService {
  private active: ActiveSync | null = null
  private status: SyncStatus = { phase: 'idle', pendingCount: 0, rejectedCount: 0, lastSyncedAt: null }
  private readonly listeners = new Set<(status: SyncStatus) => void>()

  constructor(private readonly deps: SyncServiceDeps) {}

  // Rejects with a GatewayError: `network` when offline on the device's first
  // start for this user, `sessionExpired` or `accessDenied` from the server.
  async start(session: AuthSession): Promise<BootstrapResponse> {
    this.stop()
    const bootstrap = await this.loadBootstrap(session.userId)
    const deviceId = await this.deps.device.getDeviceId()
    await this.deps.device.saveLastSession(session)

    const db = this.deps.openDatabase(bootstrap.tenant.id)
    const context: ShopContext = {
      tenantId: bootstrap.tenant.id,
      userId: session.userId,
      role: bootstrap.membership.role,
      deviceId,
      repositories: {
        categories: new DexieCategoryRepository(db),
        products: new DexieProductRepository(db),
        barcodes: new DexieProductBarcodeRepository(db),
        movements: new DexieStockMovementRepository(db),
        outbox: new DexieOutboxRepository(db),
        syncState: new DexieSyncStateRepository(db),
        auditLog: new DexieAuditLogRepository(db),
        shopSettings: new DexieShopSettingsRepository(db),
        cashRegisters: new DexieCashRegisterRepository(db),
        shifts: new DexieShiftRepository(db),
        receipts: new DexieReceiptRepository(db),
        refunds: new DexieRefundRepository(db),
        cashEntries: new DexieCashEntryRepository(db),
      },
      transactions: new DexieTransactionRunner(db),
    }
    const engine = new SyncEngine(
      this.deps.gateway,
      context.repositories,
      context.transactions,
      session.userId,
      {
        withLock: (work) => this.deps.lock(`auto-crm-sync-${bootstrap.tenant.id}`, work),
        pullAuditLog: can(context.role, 'viewReports'),
        ...this.deps.engineOptions,
      },
    )
    this.active = {
      context,
      engine,
      db,
      unsubscribe: engine.subscribe((status) => {
        this.update(status)
      }),
      stopWatching: this.deps.watchNetwork(
        () => void engine.notifyOnline(),
        () => {
          engine.notifyOffline()
        },
      ),
    }
    this.deps.onShopChange({ tenantId: context.tenantId, userId: context.userId, role: context.role })
    // Best effort: browsers may refuse, and the unsynced count stays visible
    // either way.
    this.deps.requestPersistence().catch(() => false)
    // The first sync can take a while on a big shop; screens read local data
    // meanwhile.
    void engine.start()
    return bootstrap
  }

  stop(): void {
    if (!this.active) return
    const { engine, db, stopWatching, unsubscribe } = this.active
    engine.stop()
    stopWatching()
    unsubscribe()
    db.close()
    this.active = null
    this.deps.onShopChange(null)
  }

  // The session of the user who last opened a shop on this device, for an
  // offline start when the backend cannot confirm the session. Only within
  // the offline window since that user's last online start (SPEC "Sessions
  // while offline"); after it they sign in online.
  async offlineSession(): Promise<AuthSession | null> {
    const { device } = this.deps
    const session = await device.getLastSession()
    if (!session) return null
    const onlineAt = await device.getLastOnlineAt(session.userId)
    return onlineAt !== undefined && isWithinOfflineWindow(onlineAt, this.now()) ? session : null
  }

  // On sign-out: an offline start must not open this user's shop again.
  async forgetSession(): Promise<void> {
    await this.deps.device.clearLastSession()
  }

  // The signed-in user's shop, or null while no one is signed in.
  getContext(): ShopContext | null {
    return this.active?.context ?? null
  }

  requestSync(): void {
    this.active?.engine.requestSync()
  }

  getStatus(): SyncStatus {
    return this.status
  }

  subscribe(listener: (status: SyncStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private async loadBootstrap(userId: Id): Promise<BootstrapResponse> {
    const { device } = this.deps
    if (this.deps.isOnline()) {
      try {
        const bootstrap = await this.deps.gateway.bootstrap()
        await device.saveBootstrap(userId, bootstrap, this.now().toISOString())
        return bootstrap
      } catch (error) {
        // `navigator.onLine` can say online when the server is unreachable.
        if (!(error instanceof GatewayError && error.code === 'network')) throw error
      }
    }
    const saved = await device.getBootstrap(userId)
    if (!saved) throw new GatewayError('network')
    return saved
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date()
  }

  private update(status: SyncStatus): void {
    this.status = status
    for (const listener of this.listeners) listener(status)
  }
}

export const syncService = new SyncService({
  requestPersistence: () => ('storage' in navigator ? navigator.storage.persist() : Promise.resolve(false)),
  gateway,
  device: new DexieDeviceRepository(new DeviceDatabase()),
  openDatabase: (tenantId) => new LocalDatabase(tenantId),
  isOnline: () => navigator.onLine,
  watchNetwork: (onOnline, onOffline) => {
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
    }
  },
  // Web Locks keep two tabs of one shop from syncing at once.
  lock: (name, work) => ('locks' in navigator ? navigator.locks.request(name, work) : work()),
  onShopChange: setMonitoringShop,
  engineOptions: { report: reportSyncProblem },
})

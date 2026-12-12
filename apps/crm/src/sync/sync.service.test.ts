import type { AuthSession } from '@auto-crm/core'
import { GatewayError } from '@auto-crm/core'
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DeviceDatabase, DexieDeviceRepository } from '@/data/device-database'
import { LocalDatabase } from '@/data/local-database'

import { FAKE_TENANT, FAKE_USER, FakeGateway } from './fake-gateway'
import type { SyncStatus } from './sync-engine'
import type { MonitoredShop } from './sync.service'
import { SyncService } from './sync.service'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

const session: AuthSession = { userId: FAKE_USER, email: 'staff@example.com', expiresAt: '2026-11-23T10:00:00.000Z' }

let indexedDB: IDBFactory
let deviceDb: DeviceDatabase
let device: DexieDeviceRepository
let gateway: FakeGateway
let online: boolean
let service: SyncService

const NOW = '2026-11-22T10:00:00.000Z'
let now: Date
let persistence: () => Promise<boolean>
let persistenceRequests: number
let shops: (MonitoredShop | null)[]

const createService = () => new SyncService({
  now: () => now,
  requestPersistence: () => {
    persistenceRequests += 1
    return persistence()
  },
  gateway,
  device,
  openDatabase: (tenantId) => new LocalDatabase(tenantId, { indexedDB, IDBKeyRange }),
  isOnline: () => online,
  watchNetwork: () => () => undefined,
  lock: (_name, work) => work(),
  onShopChange: (shop) => {
    shops.push(shop)
  },
  engineOptions: { setTimer: () => 0, clearTimer: () => undefined },
})

// Resolves once the engine reaches `phase`.
const reach = (phase: SyncStatus['phase']): Promise<void> => new Promise((resolve) => {
  const unsubscribe = service.subscribe((status) => {
    if (status.phase === phase) {
      unsubscribe()
      resolve()
    }
  })
})

beforeEach(() => {
  indexedDB = new IDBFactory()
  deviceDb = new DeviceDatabase({ indexedDB, IDBKeyRange })
  device = new DexieDeviceRepository(deviceDb)
  gateway = new FakeGateway()
  online = true
  now = new Date(NOW)
  persistence = () => Promise.resolve(true)
  persistenceRequests = 0
  shops = []
  service = createService()
})

afterEach(() => {
  service.stop()
  deviceDb.close()
})

describe('SyncService', () => {
  it('bootstraps online, saves the result and starts syncing', async () => {
    const idle = reach('idle')
    const bootstrap = await service.start(session)
    await idle

    expect(bootstrap.tenant.id).toBe(FAKE_TENANT)
    expect(await device.getBootstrap(FAKE_USER)).toStrictEqual(bootstrap)
    expect(gateway.pulledCursors).toStrictEqual([null])
  })

  it.each([
    ['staff', []],
    ['admin', [null]],
  ] as const)('pulls the audit log only for a role that may see it: %s', async (role, auditCursors) => {
    gateway.bootstrapResponse.membership.role = role
    const idle = reach('idle')
    await service.start(session)
    await idle
    expect(gateway.pulledAuditCursors).toStrictEqual(auditCursors)
  })

  it('starts offline from the saved bootstrap', async () => {
    await device.saveBootstrap(FAKE_USER, gateway.bootstrapResponse, NOW)
    online = false
    const bootstrap = vi.spyOn(gateway, 'bootstrap')

    expect((await service.start(session)).membership.role).toBe('staff')
    expect(bootstrap).not.toHaveBeenCalled()
  })

  it('falls back to the saved bootstrap when the server cannot be reached', async () => {
    await device.saveBootstrap(FAKE_USER, gateway.bootstrapResponse, NOW)
    vi.spyOn(gateway, 'bootstrap').mockRejectedValue(new GatewayError('network'))

    expect((await service.start(session)).tenant.id).toBe(FAKE_TENANT)
  })

  it('needs a connection the first time a user starts on this device', async () => {
    online = false
    await expect(service.start(session)).rejects.toMatchObject({ code: 'network' })
  })

  it('gives services the shop context while started, and none after stop', async () => {
    expect(service.getContext()).toBeNull()
    await service.start(session)

    expect(service.getContext()).toMatchObject({
      tenantId: FAKE_TENANT,
      userId: FAKE_USER,
      role: 'staff',
      deviceId: await device.getDeviceId(),
    })
    expect(await service.getContext()?.repositories.outbox.listUnconfirmed(FAKE_USER)).toStrictEqual([])

    service.stop()
    expect(service.getContext()).toBeNull()
  })

  it('tells error tracking which shop is open, and when none is', async () => {
    await service.start(session)
    service.stop()
    service.stop()

    expect(shops).toStrictEqual([{ tenantId: FAKE_TENANT, userId: FAKE_USER, role: 'staff' }, null])
  })

  it('has no shop context when start fails', async () => {
    online = false
    await expect(service.start(session)).rejects.toMatchObject({ code: 'network' })
    expect(service.getContext()).toBeNull()
  })

  it('remembers the session and when the server was last reached', async () => {
    await service.start(session)
    expect(await device.getLastSession()).toStrictEqual(session)
    expect(await device.getLastOnlineAt(FAKE_USER)).toBe(NOW)
  })

  it('offers the last session for an offline start within the offline window only', async () => {
    expect(await service.offlineSession()).toBeNull()
    await service.start(session)
    service.stop()

    now = new Date('2026-12-06T10:00:00.000Z')
    expect(await service.offlineSession()).toStrictEqual(session)
    now = new Date('2026-12-06T10:00:00.001Z')
    expect(await service.offlineSession()).toBeNull()
  })

  it('does not move the offline window when starting offline', async () => {
    await device.saveBootstrap(FAKE_USER, gateway.bootstrapResponse, NOW)
    online = false
    now = new Date('2026-11-30T10:00:00.000Z')
    await service.start(session)
    expect(await device.getLastOnlineAt(FAKE_USER)).toBe(NOW)
  })

  it('asks the browser to keep the shop\'s data once the shop opens', async () => {
    await service.start(session)
    expect(persistenceRequests).toBe(1)
  })

  it('opens the shop even when the browser refuses or fails to keep the data', async () => {
    persistence = () => Promise.reject(new Error('not supported'))
    await expect(service.start(session)).resolves.toMatchObject({ tenant: { id: FAKE_TENANT } })
  })

  it('forgets the session on sign-out', async () => {
    await service.start(session)
    await service.forgetSession()
    expect(await service.offlineSession()).toBeNull()
  })

  it('does not fall back when the server denies access', async () => {
    await device.saveBootstrap(FAKE_USER, gateway.bootstrapResponse, NOW)
    vi.spyOn(gateway, 'bootstrap').mockRejectedValue(new GatewayError('accessDenied'))

    await expect(service.start(session)).rejects.toMatchObject({ code: 'accessDenied' })
  })
})

describe('DexieDeviceRepository', () => {
  it('remembers when each user last reached the server, with their bootstrap', async () => {
    expect(await device.getLastOnlineAt(FAKE_USER)).toBeUndefined()
    await device.saveBootstrap(FAKE_USER, gateway.bootstrapResponse, '2026-11-22T10:00:00.000Z')
    expect(await device.getLastOnlineAt(FAKE_USER)).toBe('2026-11-22T10:00:00.000Z')
    expect(await device.getBootstrap(FAKE_USER)).toStrictEqual(gateway.bootstrapResponse)
  })

  it('reads a bootstrap saved by an older version, without members, as having none', async () => {
    const { tenant, profile, membership } = gateway.bootstrapResponse
    const older = { tenant, profile, membership }
    await deviceDb.bootstraps.put({ userId: FAKE_USER, bootstrap: older as typeof gateway.bootstrapResponse, onlineAt: '2026-11-22T10:00:00.000Z' })
    expect(await device.getBootstrap(FAKE_USER)).toStrictEqual({ ...older, members: [] })
  })

  it('ignores a saved bootstrap that is not one', async () => {
    await deviceDb.bootstraps.put({ userId: FAKE_USER, bootstrap: { tenant: null } as unknown as typeof gateway.bootstrapResponse, onlineAt: '2026-11-22T10:00:00.000Z' })
    expect(await device.getBootstrap(FAKE_USER)).toBeUndefined()
  })

  it('keeps the last session until it is cleared', async () => {
    expect(await device.getLastSession()).toBeUndefined()
    await device.saveLastSession(session)
    expect(await device.getLastSession()).toStrictEqual(session)
    await device.clearLastSession()
    expect(await device.getLastSession()).toBeUndefined()
  })

  it('keeps one device id across restarts', async () => {
    const id = await device.getDeviceId()
    const reopened = new DeviceDatabase({ indexedDB, IDBKeyRange })
    expect(await new DexieDeviceRepository(reopened).getDeviceId()).toBe(id)
    reopened.close()
  })
})

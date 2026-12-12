import type { AuthSession, BootstrapResponse, DeviceRepository, Id, UtcTimestamp } from '@auto-crm/core'
import { BootstrapResponseSchema } from '@auto-crm/core'
import type { DexieOptions, EntityTable } from 'dexie'
import { Dexie } from 'dexie'

type DeviceRow
  = | { key: 'deviceId', value: Id }
    | { key: 'lastSession', value: AuthSession }

// `onlineAt` is missing on rows saved before the offline window existed; such a
// user signs in online once more before working offline.
interface BootstrapRow {
  userId: Id
  bootstrap: BootstrapResponse
  onlineAt?: UtcTimestamp
}

// What the device keeps outside any one shop's database: its own id, and who
// signed in to which shop, so an offline start can open the right one.
export class DeviceDatabase extends Dexie {
  device!: EntityTable<DeviceRow, 'key'>
  bootstraps!: EntityTable<BootstrapRow, 'userId'>

  // `options` lets tests pass an in-memory IndexedDB.
  constructor(options?: DexieOptions) {
    super('auto-crm-device', options)
    this.version(1).stores({
      device: 'key',
      bootstraps: 'userId',
    })
  }
}

export class DexieDeviceRepository implements DeviceRepository {
  constructor(private readonly db: DeviceDatabase) {}

  // In one transaction, so two tabs opening at once agree on one id.
  getDeviceId(): Promise<Id> {
    return this.db.transaction('rw', this.db.device, async () => {
      const existing = await this.db.device.get('deviceId')
      if (existing?.key === 'deviceId') return existing.value
      const value = crypto.randomUUID()
      await this.db.device.add({ key: 'deviceId', value })
      return value
    })
  }

  async saveBootstrap(userId: Id, bootstrap: BootstrapResponse, onlineAt: UtcTimestamp): Promise<void> {
    await this.db.bootstraps.put({ userId, bootstrap, onlineAt })
  }

  // Checked like any input: it may have been saved by an older version.
  async getBootstrap(userId: Id): Promise<BootstrapResponse | undefined> {
    const saved = BootstrapResponseSchema.safeParse((await this.db.bootstraps.get(userId))?.bootstrap)
    return saved.success ? saved.data : undefined
  }

  async getLastOnlineAt(userId: Id): Promise<UtcTimestamp | undefined> {
    return (await this.db.bootstraps.get(userId))?.onlineAt
  }

  async saveLastSession(session: AuthSession): Promise<void> {
    await this.db.device.put({ key: 'lastSession', value: session })
  }

  async getLastSession(): Promise<AuthSession | undefined> {
    const row = await this.db.device.get('lastSession')
    return row?.key === 'lastSession' ? row.value : undefined
  }

  async clearLastSession(): Promise<void> {
    await this.db.device.delete('lastSession')
  }
}

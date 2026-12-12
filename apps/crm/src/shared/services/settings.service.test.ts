import { afterEach, describe, expect, it, vi } from 'vitest'

import { SettingsService } from './settings.service'
import type { TestShop } from './test-shop'
import { createTestShop, serverSettings, TEST_NOW, TEST_TENANT } from './test-shop'

// The real gateway reads Vite env vars and `window`, which tests don't have.
vi.mock('@/gateway', () => ({ gateway: {} }))

let shop: TestShop

afterEach(() => {
  shop.db.close()
})

const open = async (role: 'admin' | 'super_admin' | 'staff' = 'admin') => {
  shop = createTestShop(role)
  await shop.seed({ settings: serverSettings() })
  return new SettingsService(shop.access)
}

describe('SettingsService reads', () => {
  it('shows the server\'s settings, not pending', async () => {
    const service = await open('staff')
    expect(await service.get()).toStrictEqual({ ...serverSettings(), pending: false })
  })

  it('shows nothing before the first pull brings the row', async () => {
    shop = createTestShop('admin')
    expect(await new SettingsService(shop.access).get()).toBeUndefined()
  })
})

describe('SettingsService.update', () => {
  it('sends only the fields that change, based on the current version, and shows them at once', async () => {
    const service = await open()
    await service.update({ displayName: 'Автозапчастини', phone: ' +380 44 000 00 00 ', iban: 'UA213223130000026007233566001' })

    expect(await shop.outbox()).toStrictEqual([expect.objectContaining({
      type: 'settings.update',
      baseVersion: 2,
      clientTimestamp: TEST_NOW,
      payload: { id: TEST_TENANT, changes: { phone: '+380 44 000 00 00', iban: 'UA213223130000026007233566001' } },
    })])
    expect(shop.syncRequests()).toBe(1)
    expect(await service.get()).toMatchObject({ phone: '+380 44 000 00 00', pending: true })
  })

  it('clears an optional field', async () => {
    shop = createTestShop('admin')
    await shop.seed({ settings: serverSettings({ legalName: 'ФОП Тест' }) })
    await new SettingsService(shop.access).update({ legalName: null })
    expect(await shop.outbox()).toMatchObject([{ payload: { changes: { legalName: null } } }])
  })

  it('adds nothing when nothing changes', async () => {
    const service = await open()
    await service.update({ displayName: 'Автозапчастини', legalName: null })
    expect(await shop.outbox()).toStrictEqual([])
    expect(shop.syncRequests()).toBe(0)
  })

  it('refuses invalid values and saves none of the edit', async () => {
    const service = await open()
    await expect(service.update({ phone: '0', iban: 'UA213223130000026007233566002' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.update({ taxId: '123' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.update({ displayName: ' ' })).rejects.toMatchObject({ code: 'invalid' })
    await expect(service.update({ defaultMinStock: -1 })).rejects.toMatchObject({ code: 'invalid' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('lets a super admin edit, not staff', async () => {
    await (await open('super_admin')).update({ phone: '1' })
    expect(await shop.outbox()).toHaveLength(1)
    shop.db.close()

    await expect((await open('staff')).update({ phone: '1' })).rejects.toMatchObject({ code: 'forbidden' })
    expect(await shop.outbox()).toStrictEqual([])
  })

  it('refuses an edit before the first pull brings the row', async () => {
    shop = createTestShop('admin')
    await expect(new SettingsService(shop.access).update({ phone: '1' })).rejects.toMatchObject({ code: 'notFound' })
  })
})

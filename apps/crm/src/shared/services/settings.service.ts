import type { Overlaid, ShopSettings, ShopSettingsFields } from '@auto-crm/core'
import { ShopSettingsFieldsSchema } from '@auto-crm/core'
import type { z } from 'zod'

import { ServiceError } from './service-error'
import type { ShopAccess } from './shop-access'
import { shopAccess } from './shop-access'

export type SettingsChanges = Partial<z.input<typeof ShopSettingsFieldsSchema>>

// SET-1: the shop's settings. Everyone reads them (the name, the default
// low-stock threshold); admins and super admins edit them.
export class SettingsService {
  constructor(private readonly shop: ShopAccess) {}

  // Undefined until the first pull brings the row the server created.
  async get(): Promise<Overlaid<ShopSettings> | undefined> {
    const context = this.shop.context()
    return this.shop.settings(context, await this.shop.unconfirmed(context))
  }

  // Sends only the fields that change; an edit that changes nothing adds no
  // operation. Edits are last write wins per field, so the version read here
  // only tells the audit log what the edit was based on.
  async update(input: SettingsChanges): Promise<void> {
    const changes = this.shop.parse(ShopSettingsFieldsSchema.partial(), input)
    const current = await this.get()
    if (!current) throw new ServiceError('notFound')
    // zod's `partial()` keeps a key given as `undefined`, which means unchanged.
    const changed: Partial<ShopSettingsFields> = Object.fromEntries(
      Object.entries(changes as Record<string, unknown>).filter(([key, value]) => value !== undefined && value !== current[key as keyof ShopSettingsFields]),
    )
    if (Object.keys(changed).length === 0) return
    await this.shop.submit(() => ({
      type: 'settings.update',
      baseVersion: current.version,
      payload: { id: current.id, changes: changed },
    }))
  }
}

export const settingsService = new SettingsService(shopAccess)

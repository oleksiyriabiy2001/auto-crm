// The provisioning script's operations against local Supabase.
// Run with `pnpm test:contract` (needs `supabase start`).
import { createClient } from '@supabase/supabase-js'
import { describe, expect, inject, it } from 'vitest'
import { GatewayError } from '@auto-crm/core'
import { createSupabaseGateway } from '../src/gateway'
import { createProvisioning } from './provisioning.ts'

declare module 'vitest' {
  // Provided by vitest.contract.config.ts from `supabase status`.
  export interface ProvidedContext {
    supabase: { url: string, publishableKey: string, secretKey: string }
  }
}

const { url, publishableKey, secretKey } = inject('supabase')
// Listed in supabase/config.toml's auth redirect URLs.
const appUrl = 'http://localhost:5173'

const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } })
const provisioning = createProvisioning(admin, appUrl)

const uniqueEmail = (label: string) => `${label}-${crypto.randomUUID()}@provisioning.test`

// Opens the set-password link like a browser and sets a password with the
// session it hands to the app, as SetPasswordView does.
const setPasswordThroughLink = async (link: string): Promise<string> => {
  const response = await fetch(link, { redirect: 'manual' })
  const location = new URL(response.headers.get('location') ?? '')
  expect(`${location.origin}${location.pathname}`).toBe(`${appUrl}/set-password`)
  const fragment = new URLSearchParams(location.hash.slice(1))
  expect(fragment.get('type')).toBe('recovery')

  const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: sessionError } = await client.auth.setSession({
    access_token: fragment.get('access_token') ?? '',
    refresh_token: fragment.get('refresh_token') ?? '',
  })
  if (sessionError) throw sessionError
  const password = crypto.randomUUID()
  const { error } = await client.auth.updateUser({ password })
  if (error) throw error
  return password
}

const signIn = async (email: string, password: string) => {
  const gateway = createSupabaseGateway({ url, publishableKey, persistSession: false })
  await gateway.auth.signIn(email, password)
  return gateway
}

describe('provisioning', () => {
  it('creates a shop whose owner sets a password through the link and signs in as super admin', async () => {
    const email = uniqueEmail('owner')
    const shop = await provisioning.createShop({ shopName: 'СТО Провізія', ownerEmail: email, ownerName: 'Олег' })

    const gateway = await signIn(email, await setPasswordThroughLink(shop.setPasswordLink))
    const bootstrap = await gateway.bootstrap()
    expect(bootstrap.tenant).toMatchObject({ id: shop.tenantId, name: 'СТО Провізія', status: 'active' })
    expect(bootstrap.membership).toMatchObject({ userId: shop.userId, role: 'super_admin' })
    expect(bootstrap.profile.displayName).toBe('Олег')

    const settings = (await gateway.pullChanges({ cursor: null })).changes.shopSettings
    expect(settings).toStrictEqual([expect.objectContaining({ id: shop.tenantId, displayName: 'СТО Провізія', version: 1 })])
  })

  it('adds staff to an existing shop', async () => {
    const shop = await provisioning.createShop({ shopName: 'СТО Персонал', ownerEmail: uniqueEmail('owner'), ownerName: 'Олег' })
    const email = uniqueEmail('staff')
    const member = await provisioning.addUser({ tenantId: shop.tenantId, email, name: 'Марія', role: 'staff' })

    const gateway = await signIn(email, await setPasswordThroughLink(member.setPasswordLink))
    expect((await gateway.bootstrap()).membership).toMatchObject({ tenantId: shop.tenantId, role: 'staff' })
  })

  it('removes the new account when the shop step fails, so the email can be used again', async () => {
    const email = uniqueEmail('orphan')
    await expect(provisioning.addUser({ tenantId: crypto.randomUUID(), email, name: 'Ніхто', role: 'staff' })).rejects.toThrow(/foreign key/)

    const shop = await provisioning.createShop({ shopName: 'СТО Повтор', ownerEmail: email, ownerName: 'Ніхто' })
    expect(shop.tenantId).toBeTruthy()
  })

  it('issues a fresh set-password link for an existing account', async () => {
    const email = uniqueEmail('owner')
    await provisioning.createShop({ shopName: 'СТО Посилання', ownerEmail: email, ownerName: 'Олег' })

    const gateway = await signIn(email, await setPasswordThroughLink(await provisioning.setPasswordLink(email)))
    expect((await gateway.bootstrap()).membership.role).toBe('super_admin')
  })

  it('suspends and reactivates a shop', async () => {
    const email = uniqueEmail('owner')
    const shop = await provisioning.createShop({ shopName: 'СТО Пауза', ownerEmail: email, ownerName: 'Олег' })
    const gateway = await signIn(email, await setPasswordThroughLink(shop.setPasswordLink))

    await provisioning.suspend(shop.tenantId)
    await expect(gateway.pullChanges({ cursor: null })).rejects.toThrow(GatewayError)

    await provisioning.reactivate(shop.tenantId)
    await expect(gateway.pullChanges({ cursor: null })).resolves.toBeDefined()
  })

  it('reports an unknown shop when suspending', async () => {
    await expect(provisioning.suspend(crypto.randomUUID())).rejects.toThrow('shop not found')
  })
})

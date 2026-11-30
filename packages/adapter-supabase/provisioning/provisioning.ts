// Platform owner tasks (SPEC "Platform owner tasks"): create a shop with its
// super admin, add admins and staff, suspend and reactivate a shop. Runs only
// in the provisioning script, with a client made from the secret key.
//
// Nobody chooses a password for anyone: each new account gets a one-time link
// to the app's set-password screen. The link expires (auth `otp_expiry`, an
// hour by default); `setPasswordLink` issues a new one.
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

// The roles the script may add; the super admin is created only with the shop.
export const MemberRoleSchema = z.enum(['admin', 'staff'])

const name = z.string().trim().min(1)

export const CreateShopInputSchema = z.object({
  shopName: name,
  ownerEmail: z.email(),
  ownerName: name,
})
export type CreateShopInput = z.infer<typeof CreateShopInputSchema>

export const AddUserInputSchema = z.object({
  tenantId: z.uuid(),
  email: z.email(),
  name,
  role: MemberRoleSchema,
})
export type AddUserInput = z.infer<typeof AddUserInputSchema>

export interface ProvisionedAccount {
  userId: string
  setPasswordLink: string
}

export const createProvisioning = (admin: SupabaseClient, appUrl: string) => {
  const redirectTo = new URL('set-password', appUrl.endsWith('/') ? appUrl : `${appUrl}/`).href

  const setPasswordLink = async (email: string): Promise<string> => {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } })
    if (error) throw error
    return data.properties.action_link
  }

  // Creates the auth account, then runs the database step. If that step fails,
  // the account is deleted again so the email can be reused.
  const withNewAccount = async <T>(email: string, step: (userId: string) => Promise<T>): Promise<T & ProvisionedAccount> => {
    const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true })
    if (error) throw error
    const userId = data.user.id
    let result: T
    try {
      result = await step(userId)
    } catch (stepError) {
      const { error: deleteError } = await admin.auth.admin.deleteUser(userId)
      if (deleteError) throw new AggregateError([stepError, deleteError], `Account ${email} was created but the shop step failed and the account could not be removed`)
      throw stepError
    }
    return { ...result, userId, setPasswordLink: await setPasswordLink(email) }
  }

  const rpc = async (fn: string, args: Record<string, unknown>): Promise<unknown> => {
    const { data, error } = await admin.rpc(fn, args)
    if (error) throw new Error(error.message, { cause: error })
    return data
  }

  const setStatus = async (tenantId: string, status: 'active' | 'suspended') => {
    await rpc('set_shop_status', { p_tenant_id: z.uuid().parse(tenantId), p_status: status })
  }

  return {
    createShop: async (input: CreateShopInput) => {
      const { shopName, ownerEmail, ownerName } = CreateShopInputSchema.parse(input)
      return withNewAccount(ownerEmail, async (userId) => ({
        tenantId: z.uuid().parse(await rpc('provision_shop', { p_user_id: userId, p_shop_name: shopName, p_display_name: ownerName })),
      }))
    },
    addUser: async (input: AddUserInput) => {
      const { tenantId, email, name: displayName, role } = AddUserInputSchema.parse(input)
      return withNewAccount(email, async (userId) => {
        await rpc('add_shop_member', { p_tenant_id: tenantId, p_user_id: userId, p_display_name: displayName, p_role: role })
        return {}
      })
    },
    setPasswordLink: async (email: string) => setPasswordLink(z.email().parse(email)),
    suspend: async (tenantId: string) => setStatus(tenantId, 'suspended'),
    reactivate: async (tenantId: string) => setStatus(tenantId, 'active'),
  }
}

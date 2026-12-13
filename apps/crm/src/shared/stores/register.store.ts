import type { Id } from '@auto-crm/core'
import { IdSchema } from '@auto-crm/core'
import { defineStore } from 'pinia'

import { useSessionStore } from './session.store'

// The cash register the signed-in seller sells at, remembered on the device
// for each seller of each shop: every seller has their own register, and
// sellers may share a computer. The choice is made on the shift screen.
const keyFor = (tenantId: Id, userId: Id): string => `auto-crm:register:${tenantId}:${userId}`

// Whether this computer prints a slip after each sale and return (SHF-7): it
// has the receipt printer, so the setting is the device's, for every seller.
// Off until turned on, so a phone or a second computer never opens print
// dialogs.
const printKeyFor = (tenantId: Id): string => `auto-crm:print-receipts:${tenantId}`

const readPrint = (tenantId: Id): boolean => {
  try {
    return localStorage.getItem(printKeyFor(tenantId)) === 'on'
  } catch {
    return false
  }
}

const read = (tenantId: Id, userId: Id): Id | null => {
  try {
    const saved = IdSchema.safeParse(localStorage.getItem(keyFor(tenantId, userId)))
    return saved.success ? saved.data : null
  } catch {
    return null
  }
}

export const useRegisterStore = defineStore('register', () => {
  const session = useSessionStore()
  const tenantId = computed(() => session.shop?.tenant.id ?? null)
  const userId = computed(() => session.session?.userId ?? null)
  const registerId = ref<Id | null>(null)
  const printReceipts = ref(false)

  watch([tenantId, userId], ([tenant, user]) => {
    registerId.value = tenant === null || user === null ? null : read(tenant, user)
    printReceipts.value = tenant === null ? false : readPrint(tenant)
  }, { immediate: true })

  const choose = (id: Id): void => {
    registerId.value = id
    if (tenantId.value === null || userId.value === null) return
    try {
      localStorage.setItem(keyFor(tenantId.value, userId.value), id)
    } catch {
      // Storage unavailable (private mode): the choice lasts until reload.
    }
  }

  const setPrintReceipts = (on: boolean): void => {
    printReceipts.value = on
    if (tenantId.value === null) return
    try {
      localStorage.setItem(printKeyFor(tenantId.value), on ? 'on' : 'off')
    } catch {
      // Storage unavailable (private mode): the choice lasts until reload.
    }
  }

  return { registerId, choose, printReceipts, setPrintReceipts }
})

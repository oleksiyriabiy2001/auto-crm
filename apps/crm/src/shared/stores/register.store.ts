import type { Id } from '@auto-crm/core'
import { IdSchema } from '@auto-crm/core'
import { defineStore } from 'pinia'

import { useSessionStore } from './session.store'

// The cash register this device sells at, remembered on the device for each
// shop. Any device can be at any register; the choice is made on the shift
// screen.
const keyFor = (tenantId: Id): string => `auto-crm:register:${tenantId}`

const read = (tenantId: Id): Id | null => {
  try {
    const saved = IdSchema.safeParse(localStorage.getItem(keyFor(tenantId)))
    return saved.success ? saved.data : null
  } catch {
    return null
  }
}

export const useRegisterStore = defineStore('register', () => {
  const session = useSessionStore()
  const tenantId = computed(() => session.shop?.tenant.id ?? null)
  const registerId = ref<Id | null>(null)

  watch(tenantId, (id) => {
    registerId.value = id === null ? null : read(id)
  }, { immediate: true })

  const choose = (id: Id): void => {
    registerId.value = id
    if (tenantId.value === null) return
    try {
      localStorage.setItem(keyFor(tenantId.value), id)
    } catch {
      // Storage unavailable (private mode): the choice lasts until reload.
    }
  }

  return { registerId, choose }
})

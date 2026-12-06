import { defineStore } from 'pinia'

// The signed-in frame's own state: whether the desk sidebar is collapsed to
// its icon rail (remembered on this device) and whether the phone's
// slide-in menu is open.
const COLLAPSED_KEY = 'auto-crm:sidebar-collapsed'

const readCollapsed = (): boolean => {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

export const useShellStore = defineStore('shell', () => {
  const collapsed = ref(readCollapsed())
  const menuOpen = ref(false)

  watch(collapsed, (value) => {
    try {
      localStorage.setItem(COLLAPSED_KEY, value ? '1' : '0')
    } catch {
      // Storage unavailable (private mode): the choice lasts until reload.
    }
  })

  return { collapsed, menuOpen }
})

import type { Id } from '@auto-crm/core'
import { computed, shallowRef } from 'vue'

import type { ListMode, ScanDraft, ScanMode } from '../scan-list'
import { addScan, EMPTY_SCAN_DRAFT, parseScanDraft, removeLine, setLineQuantity } from '../scan-list'

// The scan screen's mode and lists, kept on this device per user so a reload
// or a trip to another screen loses nothing. Not synced: it becomes movements
// only when the user records it. Storage may be unavailable (private mode);
// then the draft lasts until the page closes.
export const useScanDraft = (storageKey: string) => {
  const read = (): ScanDraft => {
    try {
      return parseScanDraft(localStorage.getItem(storageKey))
    } catch {
      return EMPTY_SCAN_DRAFT
    }
  }
  const draft = shallowRef<ScanDraft>(read())

  const save = (next: ScanDraft): void => {
    draft.value = next
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Kept in memory only.
    }
  }
  const updateList = (mode: ListMode, change: (lines: ScanDraft['lists'][ListMode]) => ScanDraft['lists'][ListMode]): void => {
    save({ ...draft.value, lists: { ...draft.value.lists, [mode]: change(draft.value.lists[mode]) } })
  }

  return {
    mode: computed(() => draft.value.mode),
    lists: computed(() => draft.value.lists),
    setMode: (mode: ScanMode) => {
      save({ ...draft.value, mode })
    },
    add: (mode: ListMode, productId: Id) => {
      updateList(mode, (lines) => addScan(lines, productId))
    },
    setQuantity: (mode: ListMode, productId: Id, quantity: string) => {
      updateList(mode, (lines) => setLineQuantity(lines, productId, quantity))
    },
    remove: (mode: ListMode, productId: Id) => {
      updateList(mode, (lines) => removeLine(lines, productId))
    },
    clear: (mode: ListMode) => {
      updateList(mode, () => [])
    },
  }
}

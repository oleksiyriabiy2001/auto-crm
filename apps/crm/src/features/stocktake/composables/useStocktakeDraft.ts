import type { Id } from '@auto-crm/core'
import { computed, shallowRef } from 'vue'

import type { StocktakeDraft, StocktakeLine } from '../stocktake-list'
import { addCount, addProduct, parseStocktakeDraft, removeLine, setCounted } from '../stocktake-list'

// The stocktake in progress, kept on this device per user: a count can take
// hours and survive reloads and visits to other screens. It becomes movements
// only when applied. Storage may be unavailable (private mode); then the count
// lasts until the page closes.
export const useStocktakeDraft = (storageKey: string) => {
  const read = (): StocktakeDraft | null => {
    try {
      return parseStocktakeDraft(localStorage.getItem(storageKey))
    } catch {
      return null
    }
  }
  const draft = shallowRef<StocktakeDraft | null>(read())

  const save = (next: StocktakeDraft | null): void => {
    draft.value = next
    try {
      if (next === null) localStorage.removeItem(storageKey)
      else localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Kept in memory only.
    }
  }
  const updateLines = (change: (lines: readonly StocktakeLine[]) => StocktakeLine[]): void => {
    if (draft.value) save({ ...draft.value, lines: change(draft.value.lines) })
  }

  return {
    startedAt: computed(() => draft.value?.startedAt ?? null),
    lines: computed(() => draft.value?.lines ?? []),
    start: (now: Date) => {
      save({ startedAt: now.toISOString(), lines: [] })
    },
    finish: () => {
      save(null)
    },
    addCount: (productId: Id, currentStock: number) => {
      updateLines((lines) => addCount(lines, productId, currentStock))
    },
    addProduct: (productId: Id, currentStock: number) => {
      updateLines((lines) => addProduct(lines, productId, currentStock))
    },
    setCounted: (productId: Id, counted: string) => {
      updateLines((lines) => setCounted(lines, productId, counted))
    },
    remove: (productId: Id) => {
      updateLines((lines) => removeLine(lines, productId))
    },
  }
}

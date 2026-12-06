import type { MaybeRefOrGetter } from 'vue'

// Whether a CSS media query matches, kept current, for layout decisions CSS
// alone can't make (the sidebar collapses to an icon rail only on wide
// screens). Listens while the calling scope lives.
export const useMediaQuery = (query: MaybeRefOrGetter<string>) => {
  const matches = ref(false)
  watch(() => toValue(query), (value, _previous, onCleanup) => {
    const list = window.matchMedia(value)
    const update = () => {
      matches.value = list.matches
    }
    update()
    list.addEventListener('change', update)
    onCleanup(() => {
      list.removeEventListener('change', update)
    })
  }, { immediate: true })
  return readonly(matches)
}

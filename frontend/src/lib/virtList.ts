import { nextTick, onMounted, onUnmounted, ref, type Ref } from 'vue'

/** Cap a virtual list so short data does not leave a large empty pane. */
export function virtHeight(count: number, itemHeight = 72, maxHeight = 420) {
  if (count <= 0) return itemHeight
  return Math.min(maxHeight, count * itemHeight)
}

/**
 * Viewport height for a screen-filling virtual list.
 * Shows as many whole rows as fit in `available`, and stops at the last real
 * row when the day has fewer records than that. The unused remainder stays
 * page background instead of an empty list pane.
 */
export function fitListHeight(count: number, available: number, itemHeight = 72) {
  if (count <= 0 || itemHeight <= 0) return 0
  const room = Math.max(itemHeight, Math.floor(available))
  const fit = Math.max(1, Math.floor(room / itemHeight))
  return Math.min(count, fit) * itemHeight
}

/** Remaining pixels from an element's top to the bottom of `.app-main` content box. */
export function useRemainingHeight(el: Ref<HTMLElement | null>, extra = 0) {
  const height = ref(360)
  function measure() {
    const node = el.value
    const main = node?.closest('.app-main') as HTMLElement | null
    if (main && node) {
      const mainRect = main.getBoundingClientRect()
      const top = node.getBoundingClientRect().top
      const padB = parseFloat(getComputedStyle(main).paddingBottom) || 0
      // Prefer the scrollport bottom (above in-flow tab bar) over window.innerHeight.
      height.value = Math.max(240, Math.floor(mainRect.bottom - top - padB - extra))
      return
    }
    const top = node ? node.getBoundingClientRect().top : 180
    height.value = Math.max(240, Math.floor(window.innerHeight - top - 108 - extra))
  }
  onMounted(() => {
    void nextTick(measure)
    window.addEventListener('resize', measure)
  })
  onUnmounted(() => window.removeEventListener('resize', measure))
  return { height, measure }
}

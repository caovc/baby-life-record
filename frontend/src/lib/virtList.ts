import { nextTick, onMounted, onUnmounted, ref, type Ref } from 'vue'

/** Cap a virtual list so short data does not leave a large empty pane. */
export function virtHeight(count: number, itemHeight = 72, maxHeight = 420) {
  if (count <= 0) return itemHeight
  return Math.min(maxHeight, count * itemHeight)
}

/**
 * Viewport height for a screen-filling virtual list.
 * A short day stops at the last real row. A longer day uses the whole
 * `available` height, including a partial last row, so the pane reaches the
 * tab bar. The floating button overlays that pane.
 */
export function fitListHeight(count: number, available: number, itemHeight = 72) {
  if (count <= 0 || itemHeight <= 0) return 0
  const room = Math.max(itemHeight, Math.floor(available))
  return Math.min(count * itemHeight, room)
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

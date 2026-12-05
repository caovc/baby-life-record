import { nextTick, onMounted, onUnmounted, ref, type Ref } from 'vue'

/** Cap a virtual list so short data does not leave a large empty pane. */
export function virtHeight(count: number, itemHeight = 72, maxHeight = 420) {
  if (count <= 0) return itemHeight
  return Math.min(maxHeight, count * itemHeight)
}

/** Remaining pixels from an element's top to the bottom of `.app-main` (above tab / FAB padding). */
export function useRemainingHeight(el: Ref<HTMLElement | null>, extra = 0) {
  const height = ref(360)
  function measure() {
    const node = el.value
    const top = node ? node.getBoundingClientRect().top : 180
    const main = node?.closest('.app-main') as HTMLElement | null
    const padB = main ? parseFloat(getComputedStyle(main).paddingBottom) || 0 : 108
    height.value = Math.max(240, Math.floor(window.innerHeight - top - padB - extra))
  }
  onMounted(() => {
    void nextTick(measure)
    window.addEventListener('resize', measure)
  })
  onUnmounted(() => window.removeEventListener('resize', measure))
  return { height, measure }
}

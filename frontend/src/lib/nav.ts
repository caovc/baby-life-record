import { ref } from 'vue'
import { dayOffsetFromToday } from './utils'
export { dayFromChartIndex } from './chartDay'

/** Shared tab key for the main shell (home / timeline / stats / growth / me). */
export const activeTab = ref('home')

/** Switch to the timeline tab and set tlDay from a YYYY-MM-DD string. */
export function gotoTimelineDay(ds: string, applyTlDay: (offset: number) => void) {
  if (!ds) return
  applyTlDay(Math.min(0, dayOffsetFromToday(ds)))
  activeTab.value = 'timeline'
}

import type { RecordItem } from './types'
import { EDITABLE } from './types'

const QUICK = new Set(['feed', 'diaper', 'food', 'poop', 'spit', 'medicine', 'bath', 'pump', 'activity'])

/** Types that can be cloned at the current time without a form. */
export function canQuickRepeat(r: RecordItem) {
  return QUICK.has(r.type)
}

/** Types that open a prefilled new-record sheet instead of cloning. */
export function canPrefillRepeat(r: RecordItem) {
  return r.type === 'diary' || r.type === 'growth' || r.type === 'temp'
}

export function canSwipeEdit(r: RecordItem) {
  return EDITABLE.includes(r.type) || r.type === 'growth' || r.type === 'vaccine'
}

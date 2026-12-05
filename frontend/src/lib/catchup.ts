import { computed, ref } from 'vue'
import type { RecordItem } from './types'
import { contentKey } from './duplicates'
import { clampDate, dateLabel, offStr, todayStr } from './utils'

export const CATCHUP_LS_KEY = 'blr_catchup_drafts_v1'

export interface CatchupDraft {
  id: string
  babyId: string
  date: string
  type: string
  time: string
  st: Record<string, any>
  summary: string
  intraDup?: boolean
  error?: string
}

interface CatchupStore {
  version: 1
  byBaby: Record<string, Record<string, CatchupDraft[]>>
}

export const catchupOpen = ref(false)
/** True while the calendar date step is showing. */
export const catchupPicking = ref(true)
export const catchupDate = ref('')
export const catchupDrafts = ref<CatchupDraft[]>([])
export const catchupSubmitting = ref(false)

export function yesterdayStr() {
  return offStr(-1)
}

function emptyStore(): CatchupStore {
  return { version: 1, byBaby: {} }
}

function readStore(): CatchupStore {
  try {
    const raw = localStorage.getItem(CATCHUP_LS_KEY)
    if (!raw) return emptyStore()
    const parsed = JSON.parse(raw) as CatchupStore
    if (!parsed || parsed.version !== 1 || !parsed.byBaby) return emptyStore()
    return parsed
  } catch {
    return emptyStore()
  }
}

function writeStore(s: CatchupStore) {
  localStorage.setItem(CATCHUP_LS_KEY, JSON.stringify(s))
}

function draftFingerprint(d: CatchupDraft): string {
  const fake = { type: d.type, date: d.date, time: d.time, ...d.st } as RecordItem
  return `${contentKey(fake)}|${d.time}`
}

export function markIntraDups(list: CatchupDraft[]) {
  const counts = new Map<string, number>()
  for (const d of list) {
    const k = draftFingerprint(d)
    counts.set(k, (counts.get(k) || 0) + 1)
  }
  for (const d of list) {
    d.intraDup = (counts.get(draftFingerprint(d)) || 0) > 1
  }
}

export function loadCatchupDrafts(babyId: string, date: string): CatchupDraft[] {
  const all = readStore()
  const list = (all.byBaby[babyId]?.[date] || []).map(d => ({ ...d, st: { ...d.st } }))
  markIntraDups(list)
  return list
}

export function persistCatchupDrafts(babyId: string, date: string, list: CatchupDraft[]) {
  const all = readStore()
  if (!all.byBaby[babyId]) all.byBaby[babyId] = {}
  if (!list.length) delete all.byBaby[babyId][date]
  else all.byBaby[babyId][date] = list
  if (all.byBaby[babyId] && !Object.keys(all.byBaby[babyId]).length) delete all.byBaby[babyId]
  writeStore(all)
}

export function reloadCatchupDrafts(babyId: string, date: string) {
  catchupDrafts.value = loadCatchupDrafts(babyId, date)
}

export function saveCurrentCatchupDrafts(babyId: string) {
  if (!babyId || !catchupDate.value) return
  persistCatchupDrafts(babyId, catchupDate.value, catchupDrafts.value)
}

export function draftCountFor(babyId: string, date: string) {
  return loadCatchupDrafts(babyId, date).length
}

export function openCatchup(presetDate?: string) {
  catchupOpen.value = true
  catchupPicking.value = true
  catchupDate.value = clampCatchupDate(presetDate || yesterdayStr())
  catchupDrafts.value = []
}

export function confirmCatchupDate(babyId: string, date: string) {
  const today = todayStr()
  if (date > today) date = today
  catchupDate.value = date
  catchupPicking.value = false
  reloadCatchupDrafts(babyId, date)
}

export function changeCatchupDate(babyId: string, date: string) {
  confirmCatchupDate(babyId, date)
}

export function closeCatchup() {
  catchupOpen.value = false
  catchupPicking.value = true
}

export function nextCatchupTime(): string | null {
  const list = catchupDrafts.value
  if (list.length) {
    const last = [...list].sort((a, b) => a.time.localeCompare(b.time)).at(-1)!
    const [h, m] = last.time.split(':').map(Number)
    const tot = h * 60 + m + 30
    const hh = Math.floor((tot % 1440) / 60)
    const mm = tot % 60
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }
  return catchupDate.value === todayStr() ? null : '08:00'
}

export const catchupDateLabel = computed(() => {
  const d = catchupDate.value
  if (!d) return ''
  const base = dateLabel(d).split(' ')[0]
  if (d === todayStr()) return `${base}（今天）`
  if (d === yesterdayStr()) return `${base}（昨天）`
  return base
})

export const catchupHasIntraDup = computed(() => catchupDrafts.value.some(d => d.intraDup))

export function clampCatchupDate(date: string, birth?: string) {
  const today = todayStr()
  let d = date || yesterdayStr()
  if (d > today) d = today
  if (birth) d = clampDate(d, birth)
  return d
}

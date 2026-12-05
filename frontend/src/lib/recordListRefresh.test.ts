import { computed } from 'vue'

const g = globalThis as any
if (typeof g.window === 'undefined') g.window = globalThis
if (typeof g.document === 'undefined' || typeof g.document.addEventListener !== 'function') {
  g.document = {
    visibilityState: 'hidden',
    documentElement: { style: {} },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null },
    createElement() { return { style: {}, click() {} } },
  }
}
if (typeof g.localStorage === 'undefined') {
  g.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
}

const { state, recsOf, tombstoneRecord, noteRecordsChanged } = await import('./store.ts')

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

const day = '2026-12-05'
state.sync.autoSync = false
state.currentBabyId = 'baby-1'
state.babies = [{
  id: 'baby-1',
  name: '测试',
  gender: '女',
  birth: '2026-01-01',
  deleted: false,
}]
state.records = [
  { id: 'keep', babyId: 'baby-1', date: day, time: '08:00', type: 'feed', ml: 80, deleted: false },
  { id: 'drop', babyId: 'baby-1', date: day, time: '09:00', type: 'diaper', kind: '尿', deleted: false },
]
noteRecordsChanged()

// Warm the day index the way another page (首页今日记录) does, before the
// timeline list computed is created. That is the case where the list used to
// miss the delete.
const warmed = recsOf(day).map(r => r.id)
assert(warmed.includes('drop') && warmed.includes('keep'), 'seed records are indexed')

let runs = 0
const list = computed(() => {
  runs++
  return recsOf(day).map(r => r.id)
})
assert(list.value.includes('drop'), 'list shows the record before delete')
const subscribed = runs

tombstoneRecord('drop')

assert(!list.value.includes('drop'), 'deleted record leaves the list immediately')
assert(list.value.includes('keep'), 'other records stay')
assert(runs > subscribed, 'list recomputed after delete')

console.log('recordListRefresh ok')

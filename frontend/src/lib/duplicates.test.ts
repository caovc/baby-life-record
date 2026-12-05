import { findSuspectedDuplicates, summarizeDupDates } from './duplicates.ts'
import type { RecordItem } from './types.ts'

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

function feed(id: string, date: string, time: string, mode: string, extra: Partial<RecordItem> = {}): RecordItem {
  return { id, babyId: 'b1', date, time, type: 'feed', mode, deleted: false, ...extra }
}

// The imported old-app pair: 亲喂 10 分钟, five minutes apart on 2026-08-31.
const aug = [
  feed('a', '2026-08-31', '11:05', '亲喂', { minutes: 10 }),
  feed('b', '2026-08-31', '11:10', '亲喂', { minutes: 10 }),
  feed('c', '2026-08-31', '11:50', '亲喂', { minutes: 10 }),
]
const augPairs = findSuspectedDuplicates(aug, [])
assert(augPairs.length === 1, `aug pair count ${augPairs.length}`)
assert(augPairs[0].a === 'a' && augPairs[0].b === 'b', 'aug pair is 11:05 and 11:10')

const augDates = summarizeDupDates(augPairs, id => aug.find(r => r.id === id)?.date)
assert(augDates.length === 1 && augDates[0].date === '2026-08-31' && augDates[0].count === 1, 'aug date')

// 11月4日 feeds from the same import are not within 5 minutes of a matching record.
const nov4 = [
  feed('n1', '2026-11-04', '05:56', '瓶喂', { ml: 160 }),
  feed('n2', '2026-11-04', '08:30', '亲喂', { minutes: 10 }),
  feed('n3', '2026-11-04', '10:22', '瓶喂', { ml: 160 }),
  feed('n4', '2026-11-04', '14:10', '瓶喂', { ml: 170 }),
  feed('n5', '2026-11-04', '18:20', '瓶喂', { ml: 170 }),
  feed('n6', '2026-11-04', '23:10', '亲喂', { minutes: 10 }),
  feed('n7', '2026-11-04', '23:30', '瓶喂', { ml: 160 }),
]
assert(findSuspectedDuplicates(nov4, []).length === 0, 'nov 4 has no suspected pair')

// Four minutes apart, but after midnight: different days are not duplicates.
const night = [
  feed('x', '2026-09-01', '23:58', '瓶喂', { ml: 120 }),
  feed('y', '2026-09-02', '00:02', '瓶喂', { ml: 120 }),
]
assert(findSuspectedDuplicates(night, []).length === 0, 'different days are not suspected duplicates')

// Same content on later days must not be paired just because the day changed.
const daily = [
  feed('d1', '2026-08-01', '11:00', '亲喂', { minutes: 10 }),
  feed('d2', '2026-08-02', '11:00', '亲喂', { minutes: 10 }),
  feed('d3', '2026-08-02', '11:04', '亲喂', { minutes: 10 }),
]
const dailyPairs = findSuspectedDuplicates(daily, [])
assert(dailyPairs.length === 1 && dailyPairs[0].a === 'd2' && dailyPairs[0].b === 'd3', 'only the same-day pair')

console.log('duplicates dates ok')

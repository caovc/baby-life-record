import { fitListHeight, virtHeight } from './virtList.ts'

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

const row = 72
assert(fitListHeight(6, 700, row) === 6 * row, 'short day hugs the records')
assert(fitListHeight(20, 700, row) === 700, 'long day fills the room, partial row included')
assert(fitListHeight(20, 9 * row + 40, row) === 9 * row + 40, 'leftover space stays inside the scrolling list')
assert(fitListHeight(3, 10, row) === row, 'at least one row when there is data')
assert(fitListHeight(0, 700, row) === 0, 'empty day has no pane')
assert(virtHeight(2, row, 420) === 2 * row, 'capped helper still hugs short data')
assert(virtHeight(20, row, 420) === 420, 'capped helper still respects max')

console.log('virtList ok')

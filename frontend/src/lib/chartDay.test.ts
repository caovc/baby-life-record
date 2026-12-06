import { dayFromChartIndex } from './chartDay.ts'

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

function run() {
  const days = ['2026-10-01', '2026-10-13', '2026-10-29']
  assert(dayFromChartIndex(days, 1) === '2026-10-13', 'index 1')
  assert(dayFromChartIndex(days, 2) === '2026-10-29', 'index 2')
  assert(dayFromChartIndex(days, -1) === null, 'neg')
  assert(dayFromChartIndex(days, 3) === null, 'oob')
  assert(dayFromChartIndex(days, 1.5) === null, 'float')
  assert(dayFromChartIndex(days, '1' as any) === null, 'string')
  assert(dayFromChartIndex([], 0) === null, 'empty')
  console.log('chartDay tests passed')
}

run()

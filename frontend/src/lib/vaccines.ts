import type { Vaccine } from './types'
import { monthFloat, todayStr } from './utils'

/** 国家免疫规划常规疫苗（按月龄）。状态由出生日期计算，从不预填已接种。 */
export const VACCINE_SCHEDULE: { n: string; m: string; month: number }[] = [
  { n: '卡介苗', m: '0月龄', month: 0 },
  { n: '乙肝疫苗第1剂', m: '0月龄', month: 0 },
  { n: '乙肝疫苗第2剂', m: '1月龄', month: 1 },
  { n: '脊灰灭活疫苗第1剂', m: '2月龄', month: 2 },
  { n: '脊灰疫苗第2剂', m: '3月龄', month: 3 },
  { n: '百白破疫苗第1剂', m: '3月龄', month: 3 },
  { n: '脊灰疫苗第3剂', m: '4月龄', month: 4 },
  { n: '百白破疫苗第2剂', m: '4月龄', month: 4 },
  { n: '百白破疫苗第3剂', m: '5月龄', month: 5 },
  { n: '乙肝疫苗第3剂', m: '6月龄', month: 6 },
  { n: '流脑A群多糖第1剂', m: '6月龄', month: 6 },
  { n: '麻腮风减毒活疫苗第1剂', m: '8月龄', month: 8 },
  { n: '乙脑减毒活疫苗第1剂', m: '8月龄', month: 8 },
  { n: '流脑A群多糖第2剂', m: '9月龄', month: 9 },
  { n: '麻腮风减毒活疫苗第2剂', m: '18月龄', month: 18 },
  { n: '百白破疫苗第4剂', m: '18月龄', month: 18 },
  { n: '甲肝减毒活疫苗第1剂', m: '18月龄', month: 18 },
  { n: '乙脑减毒活疫苗第2剂', m: '2岁', month: 24 },
  { n: '流脑A+C第1剂', m: '3岁', month: 36 },
  { n: '脊灰疫苗第4剂', m: '4岁', month: 48 },
  { n: '白破疫苗', m: '6岁', month: 72 },
  { n: '流脑A+C第2剂', m: '6岁', month: 72 },
]

export function isScheduleName(n: string) {
  return VACCINE_SCHEDULE.some(x => x.n === n)
}

export function vaccineKey(v: Pick<Vaccine, 'n' | 'id' | 'custom'>): string {
  if (v.custom || v.id) return v.id || `custom:${v.n}`
  return `sched:${v.n}`
}

export function dueDate(birth: string, months: number) {
  const [y, m, d] = birth.split('-').map(Number)
  const dt = new Date(y, (m || 1) - 1 + months, d || 1)
  const yy = dt.getFullYear()
  const mm = String(dt.getMonth() + 1).padStart(2, '0')
  const dd = String(dt.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

function scheduleStatus(ageM: number, month: number, done: boolean, hidden?: boolean): Vaccine['s'] {
  if (done) return 'done'
  if (hidden) return ageM >= month ? 'due' : 'future'
  return ageM >= month ? 'due' : 'future'
}

/** Idempotent merge of the default schedule with saved (including custom) items. */
export function buildVaccineSchedule(birth: string, prev: Vaccine[] = []): Vaccine[] {
  const prevList = prev || []
  const schedNames = new Set(VACCINE_SCHEDULE.map(x => x.n))
  const prevMap = new Map(prevList.filter(v => !v.custom && schedNames.has(v.n)).map(v => [v.n, v]))
  const ageM = birth ? monthFloat(birth) : 0

  const scheduled: Vaccine[] = VACCINE_SCHEDULE.map(item => {
    const old = prevMap.get(item.n)
    const planned = birth ? dueDate(birth, item.month) : undefined
    if (old && old.s === 'done') {
      const actual = old.actual || old.d
      return {
        ...old,
        n: item.n,
        m: item.m,
        s: 'done',
        d: planned || old.d,
        actual,
        custom: false,
        deleted: false,
      }
    }
    return {
      n: item.n,
      m: item.m,
      s: birth ? scheduleStatus(ageM, item.month, false, old?.hidden) : 'future',
      d: planned,
      custom: false,
      hidden: old?.hidden,
      note: old?.note,
      maker: old?.maker,
      dose: old?.dose,
    }
  })

  const customs = prevList
    .filter(v => v.custom || (!schedNames.has(v.n) && v.n))
    .map(v => ({
      ...v,
      custom: true,
      id: v.id || `custom:${v.n}:${v.d || ''}`,
      s: v.s === 'done' ? 'done' as const : (v.s === 'future' ? 'future' as const : 'due' as const),
      actual: v.s === 'done' ? (v.actual || v.d) : undefined,
    }))

  return [...scheduled, ...customs]
}

export function visibleVaccines(list: Vaccine[], filter: 'all' | 'pending' | 'done' = 'all') {
  const live = (list || []).filter(v => !v.deleted && !v.hidden)
  if (filter === 'pending') return live.filter(v => v.s !== 'done')
  if (filter === 'done') return live.filter(v => v.s === 'done')
  return live
}

export function plannedDateOf(v: Vaccine) {
  return v.d || ''
}

export function actualDateOf(v: Vaccine) {
  return v.actual || (v.s === 'done' ? v.d : '') || ''
}

export function isOverdue(v: Vaccine, today = todayStr()) {
  return !v.deleted && !v.hidden && v.s !== 'done' && !!v.d && v.d <= today
}

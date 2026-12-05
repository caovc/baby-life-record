import type { RecordItem } from './types'
import { aliveRecords, currentSleeping, lastOf } from './store'
import { agoFrom, durHM, minDiff, nowHM, offStr, pad2, todayStr } from './utils'

export type StatRange = 'today' | 'week' | 'month' | 'cal'

export function normalizeStatView(v: string | undefined): StatRange {
  if (v === 'week' || v === 'month' || v === 'cal' || v === 'today') return v
  if (v === 'day') return 'today'
  return 'today'
}

export function monthDays(ym: string, capToday = true): string[] {
  const [y, m] = ym.split('-').map(Number)
  if (!y || !m) return []
  const last = new Date(y, m, 0).getDate()
  const today = todayStr()
  const days: string[] = []
  for (let d = 1; d <= last; d++) {
    const ds = `${y}-${pad2(m)}-${pad2(d)}`
    if (capToday && ds > today) break
    days.push(ds)
  }
  return days
}

export function daysForRange(view: StatRange, calMonth?: string): string[] {
  if (view === 'today') return [todayStr()]
  if (view === 'week') return Array.from({ length: 7 }, (_, i) => offStr(-(6 - i)))
  if (view === 'month') return Array.from({ length: 30 }, (_, i) => offStr(-(29 - i)))
  return monthDays(calMonth || todayStr().slice(0, 7))
}

export function rangeLabels(days: string[], view: StatRange): string[] {
  if (view === 'today') return ['今天']
  if (view === 'week') {
    const w = ['日', '一', '二', '三', '四', '五', '六']
    return days.map((ds, i) => (i === days.length - 1 ? '今' : w[new Date(ds + 'T08:00:00').getDay()]))
  }
  return days.map(d => String(Number(d.slice(8))))
}

function recTime(r: RecordItem) {
  return `${r.date}T${(r.time || '00:00').slice(0, 5)}`
}

export interface RangeSummary {
  days: string[]
  labels: string[]
  feedCount: number
  feedMl: number
  feedQin: number
  feedAvgIntervalMin: number | null
  lastFeed: RecordItem | null
  sleepCount: number
  sleepMin: number
  sleepLongestMin: number
  sleepOngoing: boolean
  diaperCount: number
  diaperWet: number
  diaperDirty: number
  diaperMixed: number
  poopCount: number
  lastPoop: RecordItem | null
  poopColors: { k: string; n: number }[]
  poopTextures: { k: string; n: number }[]
  lastTemp: RecordItem | null
  highTemps: RecordItem[]
  foodCount: number
  foodGrams: number
  pumpCount: number
  pumpMl: number
  spitCount: number
  medicineCount: number
  bathCount: number
  bathMin: number
  activityCount: number
  activityMin: number
  feedMlSeries: number[]
  feedCountSeries: number[]
  sleepHSeries: number[]
  diaperSeries: number[]
  poopSeries: number[]
  hasAny: boolean
}

export function summarizeRange(days: string[], labels: string[]): RangeSummary {
  const set = new Set(days)
  const all = aliveRecords().filter(r => !r.deleted && set.has(r.date))
  const byDay = new Map<string, RecordItem[]>()
  for (const d of days) byDay.set(d, [])
  for (const r of all) byDay.get(r.date)?.push(r)

  const feeds = all.filter(r => r.type === 'feed').slice().sort((a, b) => recTime(a).localeCompare(recTime(b)))
  const feedMl = feeds.reduce((s, r) => s + (r.ml || 0), 0)
  const feedQin = feeds.filter(r => r.mode === '亲喂').reduce((s, r) => s + (r.minutes || 0), 0)
  let feedAvg: number | null = null
  if (feeds.length >= 2) {
    const gaps: number[] = []
    for (let i = 1; i < feeds.length; i++) {
      const a = new Date(recTime(feeds[i - 1]) + ':00').getTime()
      const b = new Date(recTime(feeds[i]) + ':00').getTime()
      if (Number.isFinite(a) && Number.isFinite(b) && b > a) gaps.push((b - a) / 60000)
    }
    if (gaps.length) feedAvg = Math.round(gaps.reduce((s, n) => s + n, 0) / gaps.length)
  }

  const sleepEnds = all.filter(r => r.type === 'sleep' && r.action === 'end')
  const sleepDurs = sleepEnds.map(r => minDiff(r.from || '', r.time)).filter(n => n > 0)
  let sleepMin = sleepDurs.reduce((s, n) => s + n, 0)
  let sleepLongest = sleepDurs.reduce((m, n) => Math.max(m, n), 0)
  let sleepOngoing = false
  const sleeping = currentSleeping()
  if (sleeping && set.has(todayStr())) {
    const on = minDiff(sleeping.start, nowHM())
    if (on > 0) {
      sleepMin += on
      sleepLongest = Math.max(sleepLongest, on)
      sleepOngoing = true
    }
  }

  const diapers = all.filter(r => r.type === 'diaper')
  const poops = all.filter(r => r.type === 'poop')
  const colorMap = new Map<string, number>()
  const texMap = new Map<string, number>()
  for (const r of poops) {
    if (r.color) colorMap.set(r.color, (colorMap.get(r.color) || 0) + 1)
    if (r.texture) texMap.set(r.texture, (texMap.get(r.texture) || 0) + 1)
  }

  const temps = all.filter(r => r.type === 'temp').slice().sort((a, b) => recTime(a).localeCompare(recTime(b)))
  const foods = all.filter(r => r.type === 'food')
  const pumps = all.filter(r => r.type === 'pump')
  const baths = all.filter(r => r.type === 'bath')
  const acts = all.filter(r => r.type === 'activity')

  const feedMlSeries = days.map(d => (byDay.get(d) || []).filter(r => r.type === 'feed').reduce((s, r) => s + (r.ml || 0), 0))
  const feedCountSeries = days.map(d => (byDay.get(d) || []).filter(r => r.type === 'feed').length)
  const sleepHSeries = days.map(d => {
    let m = (byDay.get(d) || []).filter(r => r.type === 'sleep' && r.action === 'end').reduce((s, r) => s + minDiff(r.from || '', r.time), 0)
    if (sleeping && d === todayStr()) m += minDiff(sleeping.start, nowHM())
    return Math.round(m / 6) / 10
  })
  const diaperSeries = days.map(d => (byDay.get(d) || []).filter(r => r.type === 'diaper').length)
  const poopSeries = days.map(d => (byDay.get(d) || []).filter(r => r.type === 'poop').length)

  const hasAny = all.length > 0 || sleepOngoing

  return {
    days,
    labels,
    feedCount: feeds.length,
    feedMl,
    feedQin,
    feedAvgIntervalMin: feedAvg,
    lastFeed: lastOf('feed') || null,
    sleepCount: sleepEnds.length,
    sleepMin,
    sleepLongestMin: sleepLongest,
    sleepOngoing,
    diaperCount: diapers.length,
    diaperWet: diapers.filter(r => r.kind === '尿').length,
    diaperDirty: diapers.filter(r => r.kind === '便').length,
    diaperMixed: diapers.filter(r => r.kind === '尿+便').length,
    poopCount: poops.length,
    lastPoop: lastOf('poop') || null,
    poopColors: [...colorMap.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n),
    poopTextures: [...texMap.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n),
    lastTemp: temps.at(-1) || lastOf('temp') || null,
    highTemps: temps.filter(r => Number(r.celsius) >= 37.5),
    foodCount: foods.length,
    foodGrams: foods.reduce((s, r) => s + (r.grams || 0), 0),
    pumpCount: pumps.length,
    pumpMl: pumps.reduce((s, r) => s + (r.ml || 0), 0),
    spitCount: all.filter(r => r.type === 'spit').length,
    medicineCount: all.filter(r => r.type === 'medicine').length,
    bathCount: baths.length,
    bathMin: baths.reduce((s, r) => s + (r.minutes || 0), 0),
    activityCount: acts.length,
    activityMin: acts.reduce((s, r) => s + (r.minutes || 0), 0),
    feedMlSeries,
    feedCountSeries,
    sleepHSeries,
    diaperSeries,
    poopSeries,
    hasAny,
  }
}

export function formatAgo(r: RecordItem | null) {
  if (!r) return '暂无'
  return agoFrom(r.date, r.time)
}

import { WEEK } from './types'

export const pad2 = (n: number) => String(n).padStart(2, '0')

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

export function nowHM(d = new Date()) {
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

export function offStr(off: number) {
  const d = new Date()
  d.setDate(d.getDate() + off)
  return todayStr(d)
}

export function dateLabel(ds: string) {
  const d = new Date(ds + 'T08:00:00')
  return `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK[d.getDay()]}`
}

export function minDiff(a: string, b: string) {
  const [ah, am] = a.split(':').map(Number)
  const [bh, bm] = b.split(':').map(Number)
  let d = bh * 60 + bm - (ah * 60 + am)
  if (d < 0) d += 1440
  return d
}

export function durHM(m: number) {
  if (m < 60) return `${m}分钟`
  return `${Math.floor(m / 60)}h${m % 60 ? m % 60 + 'm' : ''}`
}

export function agoTxt(hm: string) {
  const d = new Date()
  const nm = d.getHours() * 60 + d.getMinutes()
  let diff = nm - minDiff('00:00', hm)
  if (diff < 0) diff += 1440
  if (diff < 1) return '刚刚'
  return durHM(diff) + '前'
}

export function ageText(birth?: string) {
  if (!birth) return '尚未建档'
  const n = new Date()
  const b = new Date(birth + 'T08:00:00')
  let m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth()
  let d = n.getDate() - b.getDate()
  if (d < 0) {
    m--
    d += new Date(n.getFullYear(), n.getMonth(), 0).getDate()
  }
  return `${m}个月${d}天`
}

export function monthFloat(birth?: string) {
  if (!birth) return 0
  return Math.round(((Date.now() - new Date(birth + 'T08:00:00').getTime()) / 86400000 / 30.44) * 10) / 10
}

export function monthFloatAt(ds: string, birth?: string) {
  if (!birth) return 0
  return Math.round(((new Date(ds + 'T08:00:00').getTime() - new Date(birth + 'T08:00:00').getTime()) / 86400000 / 30.44) * 10) / 10
}

export function mIdx(birth?: string) {
  return Math.max(0, Math.min(12, Math.round(monthFloat(birth))))
}

export function clampDate(d: string, minDate?: string) {
  const t = todayStr()
  if (!d || d > t) return t
  if (minDate && d < minDate) return minDate
  return d
}

export function pastDates(n = 14) {
  const out: string[] = []
  for (let i = 0; i < n; i++) out.push(offStr(-i))
  return out
}

/** Format an ISO/RFC3339 timestamp in the device local zone. */
export function formatFriendlyLocal(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const now = new Date()
  const hm = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  if (sameDay(d, now)) return `今天 ${hm}`
  const yest = new Date(now)
  yest.setDate(yest.getDate() - 1)
  if (sameDay(d, yest)) return `昨天 ${hm}`
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
}

export function recordStamp(date: string, time?: string) {
  const t = (time || '00:00').slice(0, 5)
  return new Date(`${date}T${t}:00`).getTime()
}

/** Elapsed time from a record's local date+time to now. Cross-day aware. */
export function agoFrom(date: string, time?: string) {
  const diff = Date.now() - recordStamp(date, time)
  if (!Number.isFinite(diff) || diff < 0) return [time, date].filter(Boolean).join(' ')
  if (diff < 60_000) return '刚刚'
  const m = Math.floor(diff / 60_000)
  if (m < 60) return `${m}分钟前`
  const h = Math.floor(m / 60)
  if (h < 24) return h + '小时' + (m % 60 ? (m % 60) + '分钟' : '') + '前'
  const days = Math.floor(h / 24)
  if (days < 14) return days + '天' + (h % 24 ? (h % 24) + '小时' : '') + '前'
  return `${Number(date.slice(5, 7))}月${Number(date.slice(8, 10))}日${time ? ' ' + time : ''}`
}


/** Join visible parts with spaces (no middle-dot separators). */
export function joinParts(...parts: Array<string | number | null | undefined | false>): string {
  return parts
    .map((p) => (p === false || p == null ? '' : String(p).trim()))
    .filter(Boolean)
    .join(' ')
}

/** Day offset from local today to `ds` (YYYY-MM-DD). Today is 0, yesterday is -1. */
export function dayOffsetFromToday(ds: string) {
  const t = new Date(todayStr() + 'T08:00:00')
  const d = new Date(ds + 'T08:00:00')
  if (Number.isNaN(d.getTime())) return 0
  return Math.round((d.getTime() - t.getTime()) / 86400000)
}

/** Display a calendar date without a hyphen that can wrap mid-token. */
export function formatDateSlash(ds?: string | null) {
  if (!ds) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds)
  return m ? `${m[1]}/${m[2]}/${m[3]}` : ds
}

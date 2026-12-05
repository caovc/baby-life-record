import type { RecordItem } from './types'

export function contentKey(r: RecordItem): string {
  switch (r.type) {
    case 'feed':
      return r.mode === '亲喂'
        ? `feed|亲喂|${r.side || ''}|${r.minutes || 0}`
        : `feed|${r.mode || ''}|${r.ml || 0}`
    case 'diaper':
      return `diaper|${r.kind || ''}|${r.texture || ''}|${!!r.cream}`
    case 'food':
      return `food|${(r.food || '').trim()}|${r.grams || 0}|${r.like || ''}|${!!r.allergy}`
    case 'growth':
      return `growth|${r.h || 0}|${r.w || 0}|${r.hc || 0}`
    case 'diary':
      return `diary|${(r.text || '').trim()}`
    case 'sleep':
      return `sleep|${r.action || ''}|${r.scene || ''}|${r.from || ''}|${r.time || ''}`
    case 'vaccine':
      return `vaccine|${r.name || ''}`
    case 'poop':
      return `poop|${r.color || ''}|${r.texture || ''}|${r.amount || ''}`
    case 'spit':
      return `spit|${r.amount || ''}`
    case 'temp':
      return `temp|${r.celsius || 0}|${r.site || ''}`
    case 'medicine':
      return `medicine|${(r.name || '').trim()}|${(r.dose || '').trim()}`
    case 'bath':
      return `bath|${r.minutes || 0}`
    case 'pump':
      return `pump|${r.side || ''}|${r.ml || 0}`
    case 'activity':
      return `activity|${r.scene || ''}|${r.minutes || 0}`
    default:
      return r.type
  }
}

function minuteStamp(r: RecordItem) {
  return `${r.date}T${(r.time || '00:00').slice(0, 5)}`
}

function parseTime(r: RecordItem) {
  const t = (r.time || '00:00').slice(0, 5)
  return new Date(`${r.date}T${t}:00`).getTime()
}

export function isDoubleTap(prev: RecordItem, next: Partial<RecordItem>, prevAt: number, now: number) {
  if (!prev || prev.deleted) return false
  if (prev.babyId !== next.babyId || prev.type !== next.type) return false
  const fake = { ...prev, ...next } as RecordItem
  if (contentKey(prev) !== contentKey(fake)) return false
  if (minuteStamp(prev) !== `${next.date}T${(next.time || '00:00').slice(0, 5)}`) return false
  return Math.abs(now - prevAt) <= 10_000
}

export function pairKey(a: string, b: string) {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

/**
 * Suspected duplicates: same baby + type + content within windowMin.
 * Grouped by (babyId, type, contentKey) then sorted by time so only nearby
 * pairs are compared — O(n log n) instead of O(n²).
 */
export function findSuspectedDuplicates(records: RecordItem[], ignores: string[], windowMin = 5) {
  const alive = records.filter(r => !r.deleted)
  const ignore = new Set(ignores)
  const out: { a: string; b: string }[] = []
  const seen = new Set<string>()
  const groups = new Map<string, RecordItem[]>()
  for (const r of alive) {
    const key = `${r.babyId}|${r.type}|${contentKey(r)}`
    let g = groups.get(key)
    if (!g) { g = []; groups.set(key, g) }
    g.push(r)
  }
  const win = windowMin * 60_000
  for (const g of groups.values()) {
    if (g.length < 2) continue
    g.sort((a, b) => parseTime(a) - parseTime(b))
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        const a = g[i], b = g[j]
        const ta = parseTime(a), tb = parseTime(b)
        if (tb - ta > win) break
        if (a.type === 'sleep' && a.action === 'end' && b.action === 'end') {
          const fa = new Date(`${a.date}T${(a.from || '00:00').slice(0, 5)}:00`).getTime()
          const fb = new Date(`${b.date}T${(b.from || '00:00').slice(0, 5)}:00`).getTime()
          if (Math.abs(fa - fb) > win) continue
        }
        const k = pairKey(a.id, b.id)
        if (ignore.has(k) || seen.has(k)) continue
        seen.add(k)
        out.push({ a: a.id, b: b.id })
      }
    }
  }
  return out
}

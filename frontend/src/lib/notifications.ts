import type { AppState, NotificationPrefs, RecordItem } from './types'
import { DEFAULT_NOTIFICATIONS, displayName } from './types'

export interface ReminderItem {
  id: string
  title: string
  body: string
  at: number
}

function prefsOf(state: AppState): NotificationPrefs {
  return {
    ...DEFAULT_NOTIFICATIONS,
    ...(state.notifications || {}),
  }
}

function parseLocal(date: string, time?: string) {
  const hm = time && /^\d{1,2}:\d{2}/.test(time) ? time.padStart(5, '0').slice(0, 5) : '00:00'
  const d = new Date(`${date}T${hm}:00`)
  return d
}

function activeBabies(state: AppState) {
  return (state.babies || []).filter(b => b && !b.deleted)
}

function lastFeedForBaby(state: AppState, babyId: string): RecordItem | undefined {
  return [...(state.records || [])]
    .filter(r => !r.deleted && r.babyId === babyId && r.type === 'feed')
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0]
}

export function buildReminderItems(state: AppState, now = Date.now()): ReminderItem[] {
  const prefs = prefsOf(state)
  const items: ReminderItem[] = []
  const soon = now + 5000
  const babies = activeBabies(state)

  for (const baby of babies) {
    const name = displayName(baby)
    if (prefs.feedEnabled) {
      const hours = Math.max(0.5, Math.min(12, Number(prefs.feedIntervalHours) || 3))
      const lf = lastFeedForBaby(state, baby.id)
      if (lf?.date) {
        const at = parseLocal(lf.date, lf.time).getTime() + hours * 3600 * 1000
        if (at > soon) {
          items.push({
            id: `feed-interval-${baby.id}`,
            title: `${name} 喂奶提醒`,
            body: `距上次喂奶已约 ${hours} 小时，该看看要不要喂了`,
            at: Math.floor(at / 1000),
          })
        }
      }
    }
    if (prefs.vaccineEnabled) {
      const vaccines = state.babyData?.[baby.id]?.vaccines || []
      const vaccineItems: ReminderItem[] = []
      for (const v of vaccines.filter((v: any) => v && v.s !== 'done' && !v.hidden && !v.deleted && v.d)) {
        const due = new Date(`${v.d}T09:00:00`)
        if (Number.isNaN(due.getTime())) continue
        const dayBefore = new Date(due)
        dayBefore.setDate(dayBefore.getDate() - 1)
        let at = dayBefore.getTime()
        let body = `明天建议接种「${v.n}」（计划 ${v.d}）`
        if (at <= soon) {
          at = due.getTime()
          body = `今天建议接种「${v.n}」（计划 ${v.d}）`
        }
        if (at <= soon) {
          at = soon
          body = `「${v.n}」建议接种日已过（计划 ${v.d}），尚未标记接种`
        }
        vaccineItems.push({
          id: `vaccine-${baby.id}-${encodeURIComponent(v.id || v.n)}`,
          title: `${name} 疫苗提醒`,
          body,
          at: Math.floor(at / 1000),
        })
      }
      vaccineItems.sort((a, b) => a.at - b.at)
      items.push(...vaccineItems.slice(0, 10))
    }
  }

  return items
}


export type PermStatus = 'granted' | 'denied' | 'asking' | 'unsupported' | 'unknown'

function babyRemind(): any {
  return (window as any).babyRemind
}

export function hasAndroidReminders() {
  return typeof window !== 'undefined' && !!babyRemind()?.schedule
}

export function checkPermission(): PermStatus {
  try {
    const br = babyRemind()
    if (br?.checkPermission) {
      const s = String(br.checkPermission() || 'unknown')
      if (s === 'granted' || s === 'denied' || s === 'asking' || s === 'unsupported') return s
      return 'unknown'
    }
  } catch { /* ignore */ }
  return 'unsupported'
}

export async function requestPermission(): Promise<PermStatus> {
  try {
    const br = babyRemind()
    if (br?.requestPermission) {
      const s = String(br.requestPermission() || 'unknown') as PermStatus
      if (s === 'asking') {
        for (let i = 0; i < 20; i++) {
          await new Promise(r => setTimeout(r, 400))
          const c = checkPermission()
          if (c === 'granted' || c === 'denied') return c
        }
        return checkPermission()
      }
      return s
    }
  } catch { /* ignore */ }
  try {
    const api = await loadReminderApi()
    if (api?.RequestPermission) {
      const s = await api.RequestPermission()
      return (s as PermStatus) || 'unknown'
    }
  } catch { /* ignore */ }
  return 'unsupported'
}

export async function syncReminders(state: AppState) {
  const items = buildReminderItems(state)
  const br = babyRemind()
  try {
    if (br?.schedule) {
      br.schedule(JSON.stringify({ items }))
      return
    }
    if (br?.cancelAll && items.length === 0) {
      br.cancelAll()
      return
    }
  } catch { /* ignore */ }
  try {
    const api = await loadReminderApi()
    if (api?.ScheduleReminders) {
      await api.ScheduleReminders(JSON.stringify({ items }))
    } else if (api?.CancelAllReminders && items.length === 0) {
      await api.CancelAllReminders()
    }
  } catch { /* ignore: preview / desktop / missing bindings */ }
}

async function loadReminderApi(): Promise<any | null> {
  try {
    const mod = await import('../../bindings/github.com/babylife/record/reminderservice.js')
    if (typeof mod.ScheduleReminders === 'function') return mod
  } catch { /* not generated yet or desktop */ }
  return null
}

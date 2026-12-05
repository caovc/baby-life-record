export type RecType = 'feed' | 'sleep' | 'diaper' | 'food' | 'diary' | 'growth' | 'vaccine' | 'poop' | 'spit' | 'temp' | 'medicine' | 'bath' | 'pump' | 'activity'

export interface RecordItem {
  id: string
  babyId: string
  date: string
  time: string
  type: RecType
  mode?: string
  side?: string
  minutes?: number
  ml?: number
  action?: 'start' | 'end'
  scene?: string
  from?: string
  kind?: string
  texture?: string
  cream?: boolean
  note?: string
  food?: string
  grams?: number
  like?: string
  allergy?: boolean
  text?: string
  h?: number
  w?: number
  hc?: number
  name?: string
  color?: string
  amount?: string
  alsoDiaper?: boolean
  celsius?: number
  site?: string
  dose?: string
  createdAt?: string
  updatedAt?: string
  updatedByDevice?: string
  deleted?: boolean
  caregiverName?: string
}

export interface Vaccine {
  n: string
  m: string
  s: 'done' | 'due' | 'future'
  /** Planned / suggested date */
  d?: string
  /** Actual vaccination date (done only). */
  actual?: string
  custom?: boolean
  id?: string
  maker?: string
  dose?: string
  note?: string
  hidden?: boolean
  deleted?: boolean
}

export interface GrowthPoint { m: number; w: number }

export interface BabyProfile {
  id: string
  name: string
  nickname?: string
  gender: '女' | '男'
  birth: string
  birthTime?: string
  avatarColor?: string
  avatarHash?: string
  createdAt?: string
  updatedAt?: string
  updatedByDevice?: string
  deleted?: boolean
}

/** Prefer nickname, then formal name. */
export function displayName(b?: Pick<BabyProfile, 'name' | 'nickname'> | null, fallback = '宝宝'): string {
  const nick = (b?.nickname || '').trim()
  if (nick) return nick
  const name = (b?.name || '').trim()
  if (name) return name
  return fallback
}

export function displayInitial(b?: Pick<BabyProfile, 'name' | 'nickname'> | null): string {
  const s = displayName(b, '宝')
  return s.slice(0, 1) || '宝'
}

export interface BabyRuntime {
  sleeping: { start: string; scene: string } | null
  vaccines: Vaccine[]
  growth: { h: number; w: number; hc: number; points: GrowthPoint[] }
  updatedAt?: string
  updatedByDevice?: string
}

export interface NotificationPrefs {
  feedEnabled: boolean
  feedIntervalHours: number
  vaccineEnabled: boolean
}

export const DEFAULT_NOTIFICATIONS: NotificationPrefs = {
  feedEnabled: true,
  feedIntervalHours: 3,
  vaccineEnabled: true,
}

export interface SyncPrefs {
  autoSync: boolean
  lastSyncAt?: string
  lastSyncResult?: string
}

export interface AppState {
  schemaVersion: number
  deviceId: string
  caregiverName: string
  babies: BabyProfile[]
  currentBabyId: string | null
  records: RecordItem[]
  babyData: Record<string, BabyRuntime>
  toggles: { feed: boolean; vaccine: boolean; sleep: boolean; sync: boolean }
  notifications: NotificationPrefs
  sync: SyncPrefs
  duplicateIgnores: string[]
  tlDay: number
  tlFilter: string
  statView: 'today' | 'week' | 'month' | 'cal' | 'day'
  // legacy (migration may briefly keep)
  baby?: BabyProfile | null
  sleeping?: { start: string; scene: string } | null
  vaccines?: Vaccine[]
  growth?: { h: number; w: number; hc: number; points: GrowthPoint[] }
}

export interface SheetState {
  kind: string | null
  editId: string | null
  /** Catch-up draft id when editing a staged item (not a saved record). */
  draftId?: string | null
  st: Record<string, any>
}

export const META: Record<string, { n: string; c: string; cl: string }> = {
  feed: { n: '喂养', c: '#4CAF7D', cl: '#E7F4EC' },
  sleep: { n: '睡眠', c: '#6B8FC2', cl: '#EAF1F8' },
  diaper: { n: '尿布', c: '#E3A94F', cl: '#FBF3E3' },
  food: { n: '辅食', c: '#E8945A', cl: '#FCEFE8' },
  diary: { n: '日记', c: '#9B8CD9', cl: '#F1EEF9' },
  growth: { n: '成长', c: '#3E9E6F', cl: '#E7F4EC' },
  vaccine: { n: '疫苗', c: '#61AB83', cl: '#E7F4EC' },
  catchup: { n: '补记', c: '#7D8F85', cl: '#E8EEEA' },
  poop: { n: '便便', c: '#C48A4A', cl: '#F6EDE3' },
  spit: { n: '吐奶', c: '#D9848E', cl: '#F8ECEE' },
  temp: { n: '体温', c: '#E05A4F', cl: '#FBECEA' },
  medicine: { n: '用药', c: '#5B8FA8', cl: '#E8F1F5' },
  bath: { n: '洗澡', c: '#4AA3B5', cl: '#E6F4F6' },
  pump: { n: '吸奶', c: '#7BA36A', cl: '#EEF5EA' },
  activity: { n: '活动', c: '#6B9E7A', cl: '#E8F3EB' },
  more: { n: '更多', c: '#7D8F85', cl: '#E8EEEA' },
}

/** Existing types kept; new types appended in 0.3.1. */
export const ORIGINAL_TYPES: RecType[] = ['feed', 'sleep', 'diaper', 'food', 'diary', 'growth', 'vaccine']
export const NEW_TYPES_031: RecType[] = ['poop', 'spit', 'temp', 'medicine', 'bath', 'pump', 'activity']

export const EDITABLE: RecType[] = [
  'feed', 'diaper', 'sleep', 'food', 'diary',
  'poop', 'spit', 'temp', 'medicine', 'bath', 'pump', 'activity',
]
export const FILTERS = ['全部', '喂养', '睡眠', '尿布', '便便', '辅食', '其他']
export const FILTER_TYPE_MAP: Record<string, string | string[]> = {
  '全部': '*',
  '喂养': ['feed', 'pump'],
  '睡眠': 'sleep',
  '尿布': 'diaper',
  '便便': 'poop',
  '辅食': 'food',
  '其他': ['diary', 'growth', 'vaccine', 'spit', 'temp', 'medicine', 'bath', 'activity'],
}

export const QUICK_ACTIONS = [
  { kind: 'feed', label: '喂奶' },
  { kind: 'sleep', label: '睡眠' },
  { kind: 'poop', label: '便便' },
  { kind: 'diaper', label: '尿布' },
  { kind: 'food', label: '辅食' },
  { kind: 'more', label: '更多' },
]
export const MORE_ACTIONS = [
  { kind: 'spit', label: '吐奶' },
  { kind: 'temp', label: '体温' },
  { kind: 'medicine', label: '用药' },
  { kind: 'bath', label: '洗澡' },
  { kind: 'pump', label: '吸奶' },
  { kind: 'activity', label: '活动' },
  { kind: 'diary', label: '日记' },
  { kind: 'growth', label: '身高体重' },
  { kind: 'catchup', label: '补记' },
]

export const POOP_ALERT_COLORS = ['红', '黑', '白']
export const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export const REF = {
  p50: [3.2, 4.2, 5.1, 5.8, 6.4, 6.9, 7.3, 7.6, 7.9, 8.2, 8.5, 8.7, 9.0],
  p3: [2.4, 3.6, 4.2, 4.4, 5.0, 5.4, 5.7, 6.1, 6.3, 6.4, 6.6, 6.8, 7.0],
  p97: [4.2, 5.3, 6.1, 7.0, 7.6, 8.3, 8.9, 9.2, 9.5, 9.8, 10.1, 10.5, 10.8],
}
export const LS_KEY = 'bb_tracker_demo_v1'
export const AVATAR_COLORS = ['#4CAF7D', '#6B8FC2', '#E3A94F', '#E8945A', '#9B8CD9', '#61AB83']

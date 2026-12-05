import { computed, h, reactive, ref } from 'vue'
import { Toast } from '@antdv-next/mobile'
import {
  AppState, BabyProfile, BabyRuntime, DEFAULT_NOTIFICATIONS, EDITABLE, LS_KEY, META, RecordItem, REF, SheetState, Vaccine, AVATAR_COLORS,
  displayName, displayInitial,
} from './types'
import {
  ageText, agoTxt, clampDate, dateLabel, durHM, formatFriendlyLocal, joinParts, minDiff, monthFloatAt,
  mIdx, nowHM, offStr, todayStr,
} from './utils'
import { buildVaccineSchedule, vaccineKey } from './vaccines'
import { syncReminders } from './notifications'
import { contentKey, findSuspectedDuplicates, isDoubleTap, pairKey, summarizeDupDates } from './duplicates'
import { dedupKey } from './importExport'
import type { SmartDraft } from './smartParse'
import {
  catchupDate, catchupDrafts, catchupOpen, catchupSubmitting,
  type CatchupDraft, markIntraDups, nextCatchupTime, persistCatchupDrafts,
} from './catchup'

export { EDITABLE } from './types'

function uuid() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID()
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

function nowISO() { return new Date().toISOString() }

function emptyRuntime(): BabyRuntime {
  return { sleeping: null, vaccines: [], growth: { h: 0, w: 0, hc: 0, points: [] } }
}

export function emptyState(): AppState {
  return {
    schemaVersion: 2,
    deviceId: uuid(),
    caregiverName: '我',
    babies: [],
    currentBabyId: null,
    records: [],
    babyData: {},
    toggles: { feed: true, vaccine: true, sleep: false, sync: true },
    notifications: { ...DEFAULT_NOTIFICATIONS },
    sync: { autoSync: true, lastSyncAt: '', lastSyncResult: '' },
    duplicateIgnores: [],
    tlDay: 0,
    tlFilter: '全部',
    statView: 'today',
  }
}

export function demoState(): AppState { return emptyState() }

export const state = reactive<AppState>(emptyState())
export const storageReady = ref(false)
export const storageError = ref('')
export const storageStatus = ref('')
export const dbPath = ref('')
export const usingBackend = ref(false)
export const needsSetup = ref(true)
export const savingSheet = ref(false)
export const syncBusy = ref(false)
export const syncHint = ref('')
export const syncHintWarn = ref(false)

let saveTimer: number | undefined
let syncTimer: number | undefined
let pollTimer: number | undefined
let storageApi: any = null
let lastSubmit: { at: number; rec: RecordItem } | null = null
/** Bumped only by a user edit. A cloud apply must not move it. */
let localEpoch = 0
let syncedEpoch = 0
let syncFollowUp = false
let followWantsToast = false
let followWantsAnnounce = false

/**
 * Bumped on any records / ignore-list change so day index + dup cache rebuild.
 * A ref, not a plain counter: day lists read it on every lookup. Otherwise a
 * computed that runs after the index is already warm never subscribes to
 * deletes, and the record list stays stale until the day or filter changes.
 */
const recordsEpoch = ref(0)
let indexEpoch = -1
let dayIndex = new Map<string, RecordItem[]>()
let aliveIndex = new Map<string | null, RecordItem[]>()
let dupCache: { epoch: number; babyId: string; ignoresLen: number; ignoresKey: string; pairs: { a: string; b: string }[] } | null = null

function yieldToMain(ms = 0): Promise<void> {
  return new Promise(resolve => {
    if (typeof requestIdleCallback === 'function' && ms === 0) {
      requestIdleCallback(() => resolve(), { timeout: 32 })
    } else {
      setTimeout(resolve, ms)
    }
  })
}

export function noteRecordsChanged() {
  recordsEpoch.value++
  dupCache = null
}

function pushRecord(rec: RecordItem) {
  state.records.push(rec)
  noteRecordsChanged()
}

function ensureRecordIndex() {
  const epoch = recordsEpoch.value
  if (indexEpoch === epoch) return
  const byDay = new Map<string, RecordItem[]>()
  const byBaby = new Map<string | null, RecordItem[]>()
  const allAlive: RecordItem[] = []
  for (const r of state.records || []) {
    if (r.deleted) continue
    allAlive.push(r)
    const bid = r.babyId || ''
    let ab = byBaby.get(bid)
    if (!ab) { ab = []; byBaby.set(bid, ab) }
    ab.push(r)
    const dk = `${bid}|${r.date}`
    let day = byDay.get(dk)
    if (!day) { day = []; byDay.set(dk, day) }
    day.push(r)
  }
  byBaby.set(null, allAlive)
  dayIndex = byDay
  aliveIndex = byBaby
  indexEpoch = epoch
}


const toastBodyStyle = 'display:block;max-width:min(86vw,320px);white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere;line-height:1.45;text-align:center'

export function toast(msg: string) {
  // Center avoids the bottom tab bar / 导入记录 row; wrap long CN/EN messages.
  Toast.show({
    content: h('div', { class: 'blr-toast-body', style: toastBodyStyle }, msg),
    position: 'center',
    class: 'blr-toast',
    maskClickable: true,
  })
}

export function toastWithUndo(msg: string, onUndo: () => void) {
  const handler = Toast.show({
    content: h('div', { class: 'blr-toast-body', style: toastBodyStyle + ';display:flex;align-items:center;gap:16px;justify-content:center' }, [
      h('span', { style: 'flex:1;min-width:0;white-space:pre-wrap;word-break:break-word' }, msg),
      h('span', {
        style: 'color:var(--am-color-primary);font-weight:600;flex-shrink:0',
        onClick: (e: Event) => {
          e.preventDefault()
          e.stopPropagation()
          handler.close()
          onUndo()
        },
      }, '撤销'),
    ]),
    position: 'center',
    class: 'blr-toast',
    duration: 4500,
    maskClickable: true,
  })
}

export function activeBabies() {
  return (state.babies || []).filter(b => b && !b.deleted)
}

export function currentBaby(): BabyProfile | null {
  const id = state.currentBabyId
  if (!id) return null
  return activeBabies().find(b => b.id === id) || null
}

export function ensureRuntime(babyId: string): BabyRuntime {
  if (!state.babyData[babyId]) state.babyData[babyId] = emptyRuntime()
  const rt = state.babyData[babyId]
  if (!rt.vaccines) rt.vaccines = []
  if (!rt.growth) rt.growth = { h: 0, w: 0, hc: 0, points: [] }
  if (rt.sleeping === undefined) rt.sleeping = null
  return rt
}

function touchMeta(obj: Record<string, any>) {
  obj.updatedAt = nowISO()
  obj.updatedByDevice = state.deviceId
}

export function aliveRecords(babyId?: string | null) {
  ensureRecordIndex()
  const id = babyId === undefined ? state.currentBabyId : babyId
  if (!id) return aliveIndex.get(null) || []
  return aliveIndex.get(id) || []
}

function afterApply() {
  if (!state.schemaVersion) state.schemaVersion = 2
  if (!state.deviceId) state.deviceId = uuid()
  if (!state.caregiverName) state.caregiverName = '我'
  if (!state.babies) state.babies = []
  if (!state.records) state.records = []
  if (!state.babyData) state.babyData = {}
  if (!state.toggles) state.toggles = { feed: true, vaccine: true, sleep: false, sync: true }
  if (!state.notifications) {
    state.notifications = {
      feedEnabled: state.toggles.feed,
      feedIntervalHours: DEFAULT_NOTIFICATIONS.feedIntervalHours,
      vaccineEnabled: state.toggles.vaccine,
    }
  }
  if (!state.sync) state.sync = { autoSync: true, lastSyncAt: '', lastSyncResult: '' }
  if (!state.duplicateIgnores) state.duplicateIgnores = []

  // Client-side legacy shape → multi-baby (Go usually already migrated)
  if ((!state.babies || !state.babies.length) && (state as any).baby?.name) {
    const b = (state as any).baby
    const id = uuid()
    const baby: BabyProfile = {
      id,
      name: b.name,
      nickname: (b.nickname || '').trim() || undefined,
      gender: b.gender || '女',
      birth: b.birth,
      birthTime: b.birthTime,
      avatarColor: b.avatarColor || AVATAR_COLORS[0],
      avatarHash: b.avatarHash || undefined,
      createdAt: nowISO(),
      updatedAt: nowISO(),
      updatedByDevice: state.deviceId,
      deleted: false,
    }
    state.babies = [baby]
    state.currentBabyId = id
    state.babyData[id] = {
      sleeping: (state as any).sleeping || null,
      vaccines: (state as any).vaccines || [],
      growth: (state as any).growth || { h: 0, w: 0, hc: 0, points: [] },
      updatedAt: nowISO(), updatedByDevice: state.deviceId,
    }
    state.records = (state.records || []).map((r: any) => ({
      ...r,
      id: String(r.id?.length > 8 ? r.id : uuid()),
      babyId: id,
      createdAt: r.createdAt || nowISO(),
      updatedAt: r.updatedAt || nowISO(),
      updatedByDevice: r.updatedByDevice || state.deviceId,
      deleted: !!r.deleted,
      caregiverName: r.caregiverName || state.caregiverName,
    }))
    delete (state as any).baby
  }

  if (state.currentBabyId && !activeBabies().some(b => b.id === state.currentBabyId)) {
    state.currentBabyId = activeBabies()[0]?.id || null
  }
  for (const b of activeBabies()) void ensureAvatarURL(b.avatarHash)
  for (const b of activeBabies()) {
    const rt = ensureRuntime(b.id)
    if (b.birth) rt.vaccines = buildVaccineSchedule(b.birth, rt.vaccines || [])
  }
  needsSetup.value = activeBabies().length === 0
  noteRecordsChanged()
}

function applyStateJSON(raw: string) {
  const parsed = JSON.parse(raw) as AppState
  const empty = emptyState()
  Object.assign(state, empty, parsed)
  if (!state.babyData) state.babyData = {}
  afterApply()
}

export function applyCloudState(raw: string) {
  applyStateJSON(raw)
  void syncReminders(state)
}

async function loadStorageApi() {
  if (storageApi) return storageApi
  try {
    const mod = await import('../../bindings/github.com/babylife/record/storageservice.js')
    if (typeof mod.Bootstrap === 'function') {
      storageApi = mod
      return storageApi
    }
  } catch { storageApi = null }
  return storageApi
}

function applyPreviewFallback(legacy: string, status: string) {
  if (legacy) {
    try { applyStateJSON(legacy); storageStatus.value = status || 'preview-legacy-memory' }
    catch { Object.assign(state, emptyState()); afterApply(); storageStatus.value = 'preview-empty' }
  } else {
    Object.assign(state, emptyState()); afterApply(); storageStatus.value = 'preview-empty'
  }
}

/** True when a Wails / OEM bridge can carry Call — not Android-only window.wails. */
function hasNativeBridge(): boolean {
  const w = window as any
  if (typeof w?._wails?.invoke === 'function') return true
  if (typeof w?.wails?.invoke === 'function') return true
  if (w?.webkit?.messageHandlers?.external) return true
  if (typeof w?.babyRemind !== 'undefined') return true
  if (typeof w?.babySmart !== 'undefined') return true
  return false
}

export async function initStorage() {
  storageError.value = ''
  const seedJSON = JSON.stringify(emptyState())
  const legacy = localStorage.getItem(LS_KEY) || ''
  const api = await loadStorageApi()

  // Use storage bindings whenever Bootstrap exists. Do NOT gate on Android-only
  // window.wails / babyRemind — iOS WKWebView talks via webkit.messageHandlers /
  // window._wails, so that hard check skipped Bootstrap and never wrote SQLite.
  if (!api || typeof api.Bootstrap !== 'function') {
    usingBackend.value = false
    applyPreviewFallback(legacy, 'preview-legacy-memory')
    storageReady.value = true
    void syncReminders(state)
    return
  }

  usingBackend.value = true
  try {
    const res = await api.Bootstrap(legacy, seedJSON)
    dbPath.value = res.dbPath || res.DBPath || ''
    storageStatus.value = res.status || res.Status || ''
    const msg = res.message || res.Message || ''
    const status = storageStatus.value
    if (status === 'corrupt') {
      storageError.value = msg || '数据库损坏，已备份。可选择清空全部数据后重新建档。'
      storageReady.value = true
      needsSetup.value = false
      return
    }
    const raw = res.stateJson || res.StateJSON || ''
    if (raw) applyStateJSON(raw)
    else { Object.assign(state, emptyState()); afterApply() }
    if (status === 'migrated') {
      localStorage.removeItem(LS_KEY)
      toast('已从旧版本地缓存迁移到 SQLite')
    }
    storageReady.value = true
    if (status !== 'corrupt') void syncReminders(state)
    if (state.sync?.autoSync) {
      void syncNow(true, { announce: true })
      armQuietSyncPoll()
    }
  } catch (e: any) {
    // Browser UI preview: Call fails with no native bridge — fall back quietly.
    if (!hasNativeBridge()) {
      usingBackend.value = false
      applyPreviewFallback(legacy, 'preview-legacy-memory')
      storageReady.value = true
      void syncReminders(state)
      return
    }
    storageError.value = '存储初始化失败'
    storageReady.value = true
  }
}

export function save(opts?: { sync?: boolean }) {
  const userEdit = isUserEdit(opts)
  if (userEdit) localEpoch++
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(async () => {
    try {
      if (usingBackend.value && storageApi) {
        await storageApi.SaveState(JSON.stringify(state))
      }
    } catch (e: any) {
      toast('保存失败，请稍后重试')
    }
    void syncReminders(state)
    if (!state.sync?.autoSync) {
      disarmQuietSyncPoll()
      return
    }
    if (userEdit) {
      scheduleSync(2500)
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') armQuietSyncPoll()
    }
  }, 120)
}

function isUserEdit(opts?: { sync?: boolean }): boolean {
  if (!opts || typeof opts !== 'object') return true
  return opts.sync !== false
}

export function persistNotificationPrefs() { save() }

/** Quiet pull while the app is on screen. Does not delay an open or a save. */
export function armQuietSyncPoll() {
  if (pollTimer) window.clearInterval(pollTimer)
  pollTimer = window.setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return
    if (!state.sync?.autoSync) return
    void syncNow(true)
  }, 50_000)
}

export function disarmQuietSyncPoll() {
  if (pollTimer) window.clearInterval(pollTimer)
  pollTimer = undefined
}

function scheduleSync(delay = 2500) {
  if (localEpoch === syncedEpoch) return
  if (syncBusy.value) {
    syncFollowUp = true
    return
  }
  window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(() => {
    if (localEpoch === syncedEpoch) return
    void syncNow(true)
  }, delay)
}

function syncFailMessage(raw: unknown): string {
  const s = String(raw ?? '').trim()
  if (!s) return '同步失败'
  const chars = Array.from(s)
  if (chars.length <= 400) return s
  return chars.slice(0, 400).join('') + '…'
}

function cloudNotConfigured(msg: string): boolean {
  return msg.includes('请先填写坚果云') || msg.includes('请先设置备份加密口令')
}

function showSyncFailure(message: string, silent: boolean) {
  const msg = syncFailMessage(message || '同步失败')
  if (!silent) toast(msg)
  if (cloudNotConfigured(message) || cloudNotConfigured(msg)) {
    if (syncHint.value.startsWith('正在同步')) {
      syncHint.value = ''
      syncHintWarn.value = false
    }
    return
  }
  syncHint.value = '还不是最新：' + msg
  syncHintWarn.value = true
}

export async function syncNow(silent = false, opts?: { announce?: boolean }) {
  const announce = !!opts?.announce
  if (announce) {
    syncHint.value = '正在同步最新记录…'
    syncHintWarn.value = false
  }
  if (syncBusy.value) {
    syncFollowUp = true
    if (!silent) followWantsToast = true
    if (announce) followWantsAnnounce = true
    return
  }
  syncBusy.value = true
  let syncedThisRun = false
  try {
    const api = await loadStorageApi()
    if (!api?.SyncNow) {
      if (announce && syncHint.value.startsWith('正在同步')) {
        syncHint.value = ''
        syncHintWarn.value = false
      }
      if (!silent) toast('当前环境无法同步')
      return
    }
    let settled = false
    for (let attempt = 0; attempt < 6 && !settled; attempt++) {
      const epoch = localEpoch
      // Hand the in-memory draft over so an empty SQLite can still merge.
      const localDraft = JSON.stringify(state)
      if (usingBackend.value && storageApi) {
        try { await storageApi.SaveState(localDraft) } catch { /* SyncNow still gets the draft */ }
      }
      if (localEpoch !== epoch) continue
      let res: any
      try {
        res = await api.SyncNow(localDraft)
      } catch (e: any) {
        if (localEpoch !== epoch) continue
        if (!state.sync) state.sync = { autoSync: true, lastSyncAt: '', lastSyncResult: '' }
        state.sync.lastSyncResult = 'fail'
        showSyncFailure(String(e?.message || e || '同步失败'), silent)
        settled = true
        break
      }
      if (localEpoch !== epoch) continue
      const ok = !!(res?.ok ?? res?.OK)
      const message = String(res?.message || res?.Message || '')
      const stateJson = res?.stateJson || res?.StateJSON || ''
      if (!ok) {
        if (!state.sync) state.sync = { autoSync: true, lastSyncAt: '', lastSyncResult: '' }
        state.sync.lastSyncResult = message || 'fail'
        showSyncFailure(message || '同步失败', silent)
        settled = true
        break
      }
      if (stateJson) applyCloudState(stateJson)
      if (!state.sync) state.sync = { autoSync: true, lastSyncAt: '', lastSyncResult: '' }
      state.sync.lastSyncAt = new Date().toISOString()
      state.sync.lastSyncResult = 'ok'
      syncedEpoch = epoch
      window.clearTimeout(syncTimer)
      syncedThisRun = true
      // Persist lastSyncAt without scheduling another sync.
      save({ sync: false })
      syncHint.value = ''
      syncHintWarn.value = false
      if (!silent) toast(message || '同步完成')
      settled = true
    }
    if (!settled) syncFollowUp = true
  } finally {
    syncBusy.value = false
    if (!syncedThisRun && syncHint.value.startsWith('正在同步') && !syncFollowUp) {
      syncHint.value = ''
    }
    const again = syncFollowUp
    const wantToast = followWantsToast
    const wantAnnounce = followWantsAnnounce
    syncFollowUp = false
    followWantsToast = false
    followWantsAnnounce = false
    if (again) void syncNow(!wantToast, wantAnnounce ? { announce: true } : undefined)
  }
}

export function saveBaby(profile: Omit<BabyProfile, 'id'> & { id?: string }) {
  const now = nowISO()
  if (profile.id) {
    const i = state.babies.findIndex(b => b.id === profile.id)
    if (i >= 0) {
      state.babies[i] = { ...state.babies[i], ...profile, updatedAt: now, updatedByDevice: state.deviceId }
      const rt = ensureRuntime(profile.id)
      rt.vaccines = buildVaccineSchedule(profile.birth, rt.vaccines)
      touchMeta(rt as any)
    }
  } else {
    const id = uuid()
    const color = AVATAR_COLORS[activeBabies().length % AVATAR_COLORS.length]
    const baby: BabyProfile = {
      id,
      name: profile.name,
      nickname: (profile.nickname || '').trim() || undefined,
      gender: profile.gender,
      birth: profile.birth,
      birthTime: profile.birthTime,
      avatarColor: profile.avatarColor || color,
      avatarHash: profile.avatarHash || undefined,
      createdAt: now,
      updatedAt: now,
      updatedByDevice: state.deviceId,
      deleted: false,
    }
    state.babies.push(baby)
    state.babyData[id] = {
      sleeping: null,
      vaccines: buildVaccineSchedule(profile.birth, []),
      growth: { h: 0, w: 0, hc: 0, points: [] },
      updatedAt: now, updatedByDevice: state.deviceId,
    }
    state.currentBabyId = id
  }
  needsSetup.value = false
  save()
}

export function switchBaby(id: string) {
  if (!activeBabies().some(b => b.id === id)) return
  state.currentBabyId = id
  save()
  void syncReminders(state)
  toast('已切换到 ' + displayName(currentBaby()))
}

export async function deleteBaby(id: string) {
  const baby = state.babies.find(b => b.id === id)
  if (!baby) return
  touchMeta(baby as any)
  baby.deleted = true
  // tombstone records
  for (const r of state.records) {
    if (r.babyId === id && !r.deleted) {
      r.deleted = true
      touchMeta(r as any)
    }
  }
  noteRecordsChanged()
  if (state.currentBabyId === id) {
    state.currentBabyId = activeBabies()[0]?.id || null
  }
  needsSetup.value = activeBabies().length === 0
  save()
  void syncReminders(state)
  toast('已删除宝宝及其记录')
}

export async function clearAll() {
  const seedJSON = JSON.stringify(emptyState())
  if (usingBackend.value && storageApi?.ResetDemo) {
    try {
      const res = await storageApi.ResetDemo(seedJSON)
      const raw = res.stateJson || res.StateJSON || seedJSON
      applyStateJSON(raw)
      storageError.value = ''
      storageStatus.value = res.status || 'fresh'
      localStorage.removeItem(LS_KEY)
      needsSetup.value = true
      void syncReminders(state)
      toast('已清空全部数据')
      return
    } catch (e: any) {
      toast('清空失败：' + (e?.message || e))
      return
    }
  }
  Object.assign(state, emptyState())
  afterApply()
  localStorage.removeItem(LS_KEY)
  needsSetup.value = true
  void syncReminders(state)
  toast('已清空全部数据')
}

export const babyName = computed(() => displayName(currentBaby(), '未建档'))
export const babyFormalName = computed(() => currentBaby()?.name || '')
export const babyNickname = computed(() => (currentBaby()?.nickname || '').trim())
export const babyGender = computed(() => currentBaby()?.gender || '')
export const babyBirth = computed(() => currentBaby()?.birth || '')
export const babyAgeLabel = computed(() => currentBaby()?.birth ? ageText(currentBaby()!.birth) : '尚未建档')
export const babyInitial = computed(() => displayInitial(currentBaby()))
export const babyAge = computed(() => currentBaby()?.birth ? ageText(currentBaby()!.birth) : '尚未建档')
export const babyColor = computed(() => currentBaby()?.avatarColor || '#4CAF7D')
export const babyAvatarHash = computed(() => currentBaby()?.avatarHash || '')

/** hash -> data URL cache for circular avatars */
export const avatarURLs = reactive<Record<string, string>>({})

export async function ensureAvatarURL(hash?: string | null) {
  const h = (hash || '').trim().toLowerCase()
  if (!h) return ''
  if (avatarURLs[h]) return avatarURLs[h]
  const api = await loadStorageApi()
  if (!api?.GetAvatarDataURL) return ''
  try {
    const res = await api.GetAvatarDataURL(h)
    if (res?.ok && (res.dataUrl || res.DataURL)) {
      avatarURLs[h] = res.dataUrl || res.DataURL
      return avatarURLs[h]
    }
  } catch { /* ignore */ }
  return ''
}

export function babyAvatarSrc(b?: BabyProfile | null) {
  const h = (b?.avatarHash || '').trim().toLowerCase()
  if (!h) return ''
  return avatarURLs[h] || ''
}

const DIAPER_LABEL: Record<string, string> = { '尿': '湿', '便': '脏', '尿+便': '混合' }

export function recTitle(r: RecordItem) {
  if (r.type === 'feed') {
    if (r.mode === '亲喂') return joinParts('亲喂', r.side, `${r.minutes || 0} 分钟`)
    return joinParts(r.mode || '瓶喂', `${r.ml || 0} ml`)
  }
  if (r.type === 'diaper') return joinParts('尿布', DIAPER_LABEL[r.kind || ''] || r.kind, r.cream ? '护臀霜' : '')
  if (r.type === 'sleep') return r.action === 'start' ? joinParts('入睡', r.scene) : joinParts('醒来', '睡了 ' + durHM(minDiff(r.from || '', r.time)))
  if (r.type === 'food') return joinParts('辅食', r.food, r.grams ? `${r.grams}g` : '', r.allergy ? '过敏' : '')
  if (r.type === 'diary') return (r.text || '').slice(0, 36) || '日记'
  if (r.type === 'growth') return joinParts(r.h != null ? `身高 ${r.h}` : '', r.w != null ? `体重 ${r.w}` : '')
  if (r.type === 'vaccine') return joinParts('接种', r.name)
  if (r.type === 'poop') return joinParts('便便', r.color, r.texture, r.amount) || '便便 已记录'
  if (r.type === 'spit') return joinParts('吐奶', r.amount || '已记录')
  if (r.type === 'temp') return joinParts('体温', `${r.celsius ?? '--'}℃`, r.site, Number(r.celsius) > 37.5 ? '偏高' : '')
  if (r.type === 'medicine') return joinParts('用药', r.name, r.dose)
  if (r.type === 'bath') return r.minutes ? joinParts('洗澡', `${r.minutes} 分钟`) : '洗澡'
  if (r.type === 'pump') return joinParts('吸奶', r.side, `${r.ml || 0} ml`)
  if (r.type === 'activity') return joinParts(r.scene || '活动', `${r.minutes || 0} 分钟`)
  return META[r.type]?.n || r.type
}

export function recsOf(d: string) {
  ensureRecordIndex()
  const id = state.currentBabyId || ''
  return dayIndex.get(`${id}|${d}`) || []
}

export function allSorted() {
  return [...aliveRecords()].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
}

/** Latest alive record of type for current baby — single pass, no full sort. */
export function lastOf(type: string) {
  const rs = aliveRecords()
  let best: RecordItem | null = null
  let bestKey = ''
  for (const r of rs) {
    if (r.type !== type) continue
    const k = (r.date || '') + (r.time || '')
    if (!best || k > bestKey) { best = r; bestKey = k }
  }
  return best || undefined
}

export function todayStats(day = todayStr()) {
  const rs = recsOf(day)
  const feeds = rs.filter(r => r.type === 'feed')
  const ml = feeds.filter(r => r.ml).reduce((s, r) => s + (r.ml || 0), 0)
  const qin = feeds.filter(r => r.mode === '亲喂').reduce((s, r) => s + (r.minutes || 0), 0)
  const sleepMin = rs.filter(r => r.type === 'sleep' && r.action === 'end')
    .reduce((s, r) => s + minDiff(r.from || '', r.time), 0)
  const diapers = rs.filter(r => r.type === 'diaper')
  const bians = diapers.filter(r => r.kind !== '尿').length
  const poops = rs.filter(r => r.type === 'poop')
  const foods = rs.filter(r => r.type === 'food').length
  const diary = rs.filter(r => r.type === 'diary').length
  return { feeds, ml, qin, sleepMin, diapers, bians, poops, foods, diary }
}

export function dayLabels(days: string[]) {
  const w = ['日', '一', '二', '三', '四', '五', '六']
  return days.map(ds => w[new Date(ds + 'T08:00:00').getDay()])
}

export function rangeDays(n: number) {
  return Array.from({ length: n }, (_, i) => offStr(-(n - 1 - i)))
}

export function rangeStats(days: string[]) {
  const aggs = days.map(d => todayStats(d))
  return {
    days,
    labels: dayLabels(days),
    aggs,
    ml: aggs.map(a => a.ml),
    sleepH: aggs.map(a => Math.round(a.sleepMin / 6) / 10),
    diapers: aggs.map(a => a.diapers.length),
    poops: aggs.map(a => a.poops.length),
    foods: aggs.map(a => a.foods),
    totMl: aggs.reduce((s, a) => s + a.ml, 0),
    totSleep: aggs.reduce((s, a) => s + a.sleepMin, 0),
    totDiaper: aggs.reduce((s, a) => s + a.diapers.length, 0),
    totPoop: aggs.reduce((s, a) => s + a.poops.length, 0),
    totFood: aggs.reduce((s, a) => s + a.foods, 0),
    totQin: aggs.reduce((s, a) => s + a.qin, 0),
  }
}

export function pctOf(v: number) {
  const i = mIdx(currentBaby()?.birth)
  const p50 = REF.p50[i]
  const p97 = REF.p97[i]
  return Math.max(1, Math.min(99, Math.round(50 + (v - p50) / (p97 - p50) * 45)))
}

export function defaultSt(kind: string): Record<string, any> {
  const t = nowHM()
  const d = todayStr()
  const baby = currentBaby()
  const rt = baby ? ensureRuntime(baby.id) : emptyRuntime()
  switch (kind) {
    case 'feed': return { mode: '瓶喂', side: '左侧', minutes: 15, ml: 150, time: t, date: d }
    case 'diaper': return { kind: '尿', texture: '正常', cream: false, note: '', time: t, date: d }
    case 'sleep': return { scene: '小睡', time: t, date: d }
    case 'food': return { food: '', grams: 20, like: '爱吃', allergy: false, time: t, date: d }
    case 'diary': return { text: '', time: t, date: d }
    case 'growth': return { h: rt.growth.h || 50, w: rt.growth.w || 5, hc: rt.growth.hc || 40, time: t, date: d }
    case 'vaccine': return { vi: 0, date: d }
    case 'poop': return { color: '黄', texture: '软', amount: '中', note: '', alsoDiaper: true, time: t, date: d }
    case 'spit': return { amount: '少', note: '', time: t, date: d }
    case 'temp': return { celsius: 36.5, site: '腋温', time: t, date: d }
    case 'medicine': return { name: '', dose: '', note: '', time: t, date: d }
    case 'bath': return { minutes: 10, note: '', time: t, date: d }
    case 'pump': return { side: '左侧', ml: 60, time: t, date: d }
    case 'activity': return { scene: '户外', minutes: 20, time: t, date: d }
    default: return { time: t, date: d }
  }
}

export const sheet = reactive<SheetState>({ kind: null, editId: null, draftId: null, st: {} })
export const sheetOpen = ref(false)

let lastFab: { kind: string; at: number } | null = null
const FAB_DEBOUNCE_MS = 800

/** One-tap default records from the FloatButton. Skips the 10s form double-tap, but debounces repeat taps of the same kind. */
export function quickRecordDefault(kind: string) {
  const baby = currentBaby()
  if (!baby) { toast('请先建档'); return }
  const now = Date.now()
  if (lastFab && lastFab.kind === kind && now - lastFab.at < FAB_DEBOUNCE_MS) {
    toast('操作太快了')
    return
  }
  lastFab = { kind, at: now }
  const dt = todayStr()
  const tm = nowHM()
  let rec: RecordItem | null = null
  if (kind === 'diaper') {
    rec = stampNew({ id: uuid(), babyId: baby.id, date: dt, time: tm, type: 'diaper', kind: '尿', cream: false })
  } else if (kind === 'poop') {
    rec = stampNew({ id: uuid(), babyId: baby.id, date: dt, time: tm, type: 'poop', color: '黄', texture: '软', amount: '中', alsoDiaper: false })
  } else if (kind === 'spit') {
    rec = stampNew({ id: uuid(), babyId: baby.id, date: dt, time: tm, type: 'spit', amount: '少' })
  } else {
    openSheet(kind)
    return
  }
  pushRecord(rec)
  save()
  toastWithUndo('已记录，可撤销', () => { tombstoneRecord(rec!.id); toast('已撤销') })
}

export function openSheet(kind: string, vi?: number) {
  sheet.kind = kind
  sheet.editId = null
  sheet.draftId = null
  sheet.st = defaultSt(kind)
  if (kind === 'vaccine' && vi != null) {
    sheet.st.vi = vi
    const list = currentBaby() ? ensureRuntime(currentBaby()!.id).vaccines : []
    if (list[vi]) sheet.st.vKey = vaccineKey(list[vi])
    const v = list[vi]
    if (v) {
      sheet.st.date = v.actual || (v.s === 'done' ? v.d : todayStr()) || todayStr()
      sheet.st.planDate = v.d || ''
      sheet.st.status = v.s === 'done' ? 'done' : 'pending'
      sheet.st.name = v.n
      sheet.st.maker = v.maker || ''
      sheet.st.dose = v.dose || ''
      sheet.st.note = v.note || ''
      sheet.st.custom = !!v.custom
    }
  }
  if (catchupOpen.value && catchupDate.value) {
    sheet.st.date = catchupDate.value
    const nt = nextCatchupTime()
    if (nt) sheet.st.time = nt
  }
  sheetOpen.value = true
}

export function openEdit(id: string) {
  const r = aliveRecords().find(x => x.id === id)
  if (!r) return
  if (r.type === 'vaccine') {
    const list = currentVaccines()
    const i = list.findIndex(v => v.n === r.name)
    openSheet('vaccine', i >= 0 ? i : 0)
    if (r.date) sheet.st.date = r.date
    if (r.time) sheet.st.time = r.time
    return
  }
  if (!EDITABLE.includes(r.type) && r.type !== 'growth') return
  sheet.kind = r.type
  sheet.editId = r.id
  sheet.st = defaultSt(r.type)
  sheet.st.date = r.date
  sheet.st.time = r.time
  if (r.type === 'feed') {
    sheet.st.mode = r.mode
    if (r.mode === '亲喂') { sheet.st.side = r.side; sheet.st.minutes = r.minutes }
    else sheet.st.ml = r.ml
  }
  if (r.type === 'diaper') {
    sheet.st.kind = r.kind; sheet.st.texture = r.texture || '正常'
    sheet.st.cream = !!r.cream; sheet.st.note = r.note || ''
  }
  if (r.type === 'food') { sheet.st.food = r.food; sheet.st.grams = r.grams; sheet.st.like = r.like; sheet.st.allergy = !!r.allergy }
  if (r.type === 'diary') sheet.st.text = r.text
  if (r.type === 'growth') { sheet.st.h = r.h; sheet.st.w = r.w; sheet.st.hc = r.hc }
  if (r.type === 'poop') {
    sheet.st.color = r.color; sheet.st.texture = r.texture; sheet.st.amount = r.amount
    sheet.st.note = r.note || ''; sheet.st.alsoDiaper = !!r.alsoDiaper
  }
  if (r.type === 'spit') { sheet.st.amount = r.amount; sheet.st.note = r.note || '' }
  if (r.type === 'temp') { sheet.st.celsius = r.celsius; sheet.st.site = r.site }
  if (r.type === 'medicine') { sheet.st.name = r.name; sheet.st.dose = r.dose; sheet.st.note = r.note || '' }
  if (r.type === 'bath') { sheet.st.minutes = r.minutes; sheet.st.note = r.note || '' }
  if (r.type === 'pump') { sheet.st.side = r.side; sheet.st.ml = r.ml }
  if (r.type === 'activity') { sheet.st.scene = r.scene; sheet.st.minutes = r.minutes }
  if (r.type === 'sleep') {
    if (r.action === 'start') sheet.st.scene = r.scene || '小睡'
    else sheet.st.from = r.from
  }
  sheetOpen.value = true
}

export function closeSheet() {
  sheetOpen.value = false
  sheet.kind = null
  sheet.editId = null
  sheet.draftId = null
  savingSheet.value = false
}

function stampNew(rec: RecordItem) {
  const now = nowISO()
  rec.createdAt = now
  rec.updatedAt = now
  rec.updatedByDevice = state.deviceId
  rec.caregiverName = state.caregiverName || '我'
  rec.deleted = false
  return rec
}

export function saveSheet() {
  const baby = currentBaby()
  if (!baby) { toast('请先建档'); return }
  const st = sheet.st
  const k = sheet.kind
  if (!k || k === 'catchup' || savingSheet.value) return
  savingSheet.value = true
  try {
    if (catchupOpen.value && catchupDate.value) {
      stashDraftFromSheet()
      return
    }
    const ed = !!sheet.editId
    const dt = clampDate(st.date, baby.birth)
    const t = st.time || nowHM()
    const rt = ensureRuntime(baby.id)

    if (k === 'vaccine' || k === 'vaccine-new') {
      saveVaccineFromSheet(baby.id)
      return
    }

    if (ed) {
      const i = state.records.findIndex(x => x.id === sheet.editId)
      if (i < 0) { closeSheet(); return }
      const old = state.records[i]
      const upd: RecordItem = { ...old, date: dt, time: t }
      if (k === 'feed') {
        upd.mode = st.mode
        if (st.mode === '亲喂') { upd.side = st.side; upd.minutes = st.minutes; delete upd.ml }
        else { upd.ml = st.ml; delete upd.side; delete upd.minutes }
      } else if (k === 'diaper') {
        upd.kind = st.kind; upd.texture = st.kind !== '尿' ? st.texture : ''
        upd.cream = !!st.cream; upd.note = st.note || ''
      } else if (k === 'food') {
        upd.food = st.food; upd.grams = st.grams; upd.like = st.like; upd.allergy = !!st.allergy
      } else if (k === 'diary') {
        upd.text = st.text
      } else if (k === 'poop') {
        upd.color = st.color; upd.texture = st.texture; upd.amount = st.amount
        upd.note = st.note || ''; upd.alsoDiaper = !!st.alsoDiaper
      } else if (k === 'spit') {
        upd.amount = st.amount; upd.note = st.note || ''
      } else if (k === 'temp') {
        upd.celsius = st.celsius; upd.site = st.site
      } else if (k === 'medicine') {
        upd.name = st.name; upd.dose = st.dose; upd.note = st.note || ''
      } else if (k === 'bath') {
        upd.minutes = st.minutes; upd.note = st.note || ''
      } else if (k === 'pump') {
        upd.side = st.side; upd.ml = st.ml
      } else if (k === 'activity') {
        upd.scene = st.scene; upd.minutes = st.minutes
      } else if (k === 'sleep' && old.action === 'start') {
        upd.scene = st.scene
        const end = state.records.find(x => x.type === 'sleep' && x.action === 'end' && x.from === old.time && x.babyId === baby.id && !x.deleted)
        if (end) { end.from = t; touchMeta(end as any) }
        if (rt.sleeping && rt.sleeping.start === old.time) rt.sleeping.start = t
      }
      touchMeta(upd as any)
      state.records[i] = upd
      noteRecordsChanged()
      save(); closeSheet()
      toast(dt !== todayStr() ? '已修改 同步到 ' + dateLabel(dt).split(' ')[0] : '已修改该条记录')
      return
    }

    let rec: RecordItem | null = null
    let msg = ''
    if (k === 'feed') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'feed', time: t, mode: st.mode }
      if (st.mode === '亲喂') { rec.side = st.side; rec.minutes = st.minutes }
      else rec.ml = st.ml
      msg = '已记录喂奶 ' + recTitle(rec as RecordItem)
    } else if (k === 'diaper') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'diaper', time: t, kind: st.kind, texture: st.kind !== '尿' ? st.texture : '', cream: !!st.cream, note: st.note || '' }
      msg = '已记录换尿布'
    } else if (k === 'sleep') {
      if (rt.sleeping) {
        rec = { id: '', babyId: baby.id, date: dt, type: 'sleep', time: t, action: 'end', from: rt.sleeping.start, scene: rt.sleeping.scene }
        msg = '已记录醒来 睡了 ' + durHM(minDiff(rec.from!, t))
        rt.sleeping = null
      } else {
        rec = { id: '', babyId: baby.id, date: dt, type: 'sleep', time: t, action: 'start', scene: st.scene }
        rt.sleeping = { start: t, scene: st.scene }
        msg = '晚安，已开始记录睡眠'
      }
      touchMeta(rt as any)
    } else if (k === 'food') {
      if (!st.food) { toast('先填一下食物名称'); return }
      rec = { id: '', babyId: baby.id, date: dt, type: 'food', time: t, food: st.food, grams: st.grams, like: st.like, allergy: !!st.allergy }
      msg = '已记录辅食 ' + st.food
    } else if (k === 'diary') {
      if (!st.text) { toast('写点什么再保存吧'); return }
      rec = { id: '', babyId: baby.id, date: dt, type: 'diary', time: t, text: st.text }
      msg = '日记已保存'
    } else if (k === 'poop') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'poop', time: t, color: st.color, texture: st.texture, amount: st.amount, note: st.note || '', alsoDiaper: !!st.alsoDiaper }
      msg = '已记录便便'
    } else if (k === 'spit') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'spit', time: t, amount: st.amount, note: st.note || '' }
      msg = '已记录吐奶'
    } else if (k === 'temp') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'temp', time: t, celsius: st.celsius, site: st.site }
      msg = Number(st.celsius) > 37.5 ? '已记录体温 超过 37.5℃，建议留意精神与进食' : '已记录体温'
    } else if (k === 'medicine') {
      if (!st.name) { toast('请填写药名'); return }
      rec = { id: '', babyId: baby.id, date: dt, type: 'medicine', time: t, name: st.name, dose: st.dose || '', note: st.note || '' }
      msg = '已记录用药 ' + st.name
    } else if (k === 'bath') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'bath', time: t, minutes: st.minutes, note: st.note || '' }
      msg = '已记录洗澡'
    } else if (k === 'pump') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'pump', time: t, side: st.side, ml: st.ml }
      msg = '已记录吸奶 ' + (st.ml || 0) + ' ml'
    } else if (k === 'activity') {
      rec = { id: '', babyId: baby.id, date: dt, type: 'activity', time: t, scene: st.scene, minutes: st.minutes }
      msg = '已记录' + (st.scene || '活动')
    } else if (k === 'growth') {
      const m = monthFloatAt(dt, baby.birth)
      const pts = rt.growth.points || []
      if (!pts.length || m > pts[pts.length - 1].m + 0.3) pts.push({ m, w: st.w })
      rt.growth.points = pts
      if ((Date.now() - new Date(dt + 'T08:00:00').getTime()) / 86400000 <= 3) {
        rt.growth.h = st.h; rt.growth.w = st.w; rt.growth.hc = st.hc
      }
      touchMeta(rt as any)
      rec = stampNew({ id: uuid(), babyId: baby.id, date: dt, type: 'growth', time: t, h: st.h, w: st.w, hc: st.hc })
      if (lastSubmit && isDoubleTap(lastSubmit.rec, rec, lastSubmit.at, Date.now())) {
        toast('刚刚已记录'); return
      }
      pushRecord(rec)
      lastSubmit = { at: Date.now(), rec }
      save(); closeSheet()
      toast('成长档案已更新 体重约 P' + pctOf(st.w))
      return
    }

    if (!rec) return
    rec.id = uuid()
    stampNew(rec)
    if (lastSubmit && isDoubleTap(lastSubmit.rec, rec, lastSubmit.at, Date.now())) {
      toast('刚刚已记录'); return
    }
    pushRecord(rec)
    lastSubmit = { at: Date.now(), rec }
    if (rec.type === 'poop' && rec.alsoDiaper) {
      const dip: RecordItem = stampNew({
        id: uuid(), babyId: baby.id, date: dt, type: 'diaper', time: t, kind: '便',
        texture: rec.texture, note: rec.note || '', cream: false,
      })
      pushRecord(dip)
      msg += ' 已同时记尿布'
    }
    save(); closeSheet()
    toast(dt !== todayStr() ? '已补记到 ' + dateLabel(dt).split(' ')[0] + ' ' + msg : msg)
  } finally {
    savingSheet.value = false
  }
}


export function buildCatchupRecords(kind: string, st: Record<string, any>, babyId: string, date: string): { recs: RecordItem[]; error?: string } {
  const baby = currentBaby()
  const dt = clampDate(date, baby?.birth)
  const t = st.time || '08:00'
  const recs: RecordItem[] = []
  if (kind === 'feed') {
    const rec: RecordItem = { id: '', babyId, date: dt, type: 'feed', time: t, mode: st.mode }
    if (st.mode === '亲喂') { rec.side = st.side; rec.minutes = st.minutes }
    else rec.ml = st.ml
    recs.push(rec)
  } else if (kind === 'diaper') {
    recs.push({ id: '', babyId, date: dt, type: 'diaper', time: t, kind: st.kind, texture: st.kind !== '尿' ? st.texture : '', cream: !!st.cream, note: st.note || '' })
  } else if (kind === 'sleep') {
    recs.push({ id: '', babyId, date: dt, type: 'sleep', time: t, action: 'start', scene: st.scene })
    if (st.endTime) {
      recs.push({ id: '', babyId, date: dt, type: 'sleep', time: st.endTime, action: 'end', from: t, scene: st.scene })
    }
  } else if (kind === 'food') {
    if (!st.food) return { recs: [], error: '先填一下食物名称' }
    recs.push({ id: '', babyId, date: dt, type: 'food', time: t, food: st.food, grams: st.grams, like: st.like, allergy: !!st.allergy })
  } else if (kind === 'diary') {
    if (!st.text) return { recs: [], error: '写点什么再保存吧' }
    recs.push({ id: '', babyId, date: dt, type: 'diary', time: t, text: st.text })
  } else if (kind === 'poop') {
    recs.push({ id: '', babyId, date: dt, type: 'poop', time: t, color: st.color, texture: st.texture, amount: st.amount, note: st.note || '', alsoDiaper: !!st.alsoDiaper })
    if (st.alsoDiaper) {
      recs.push({ id: '', babyId, date: dt, type: 'diaper', time: t, kind: '便', texture: st.texture, note: st.note || '', cream: false })
    }
  } else if (kind === 'spit') {
    recs.push({ id: '', babyId, date: dt, type: 'spit', time: t, amount: st.amount, note: st.note || '' })
  } else if (kind === 'temp') {
    recs.push({ id: '', babyId, date: dt, type: 'temp', time: t, celsius: st.celsius, site: st.site })
  } else if (kind === 'medicine') {
    if (!st.name) return { recs: [], error: '请填写药名' }
    recs.push({ id: '', babyId, date: dt, type: 'medicine', time: t, name: st.name, dose: st.dose || '', note: st.note || '' })
  } else if (kind === 'bath') {
    recs.push({ id: '', babyId, date: dt, type: 'bath', time: t, minutes: st.minutes, note: st.note || '' })
  } else if (kind === 'pump') {
    recs.push({ id: '', babyId, date: dt, type: 'pump', time: t, side: st.side, ml: st.ml })
  } else if (kind === 'activity') {
    recs.push({ id: '', babyId, date: dt, type: 'activity', time: t, scene: st.scene, minutes: st.minutes })
  } else if (kind === 'growth') {
    recs.push({ id: '', babyId, date: dt, type: 'growth', time: t, h: st.h, w: st.w, hc: st.hc })
  } else {
    return { recs: [], error: '暂不支持补填这一类型' }
  }
  return { recs }
}

export function stashDraftFromSheet() {
  const baby = currentBaby()
  if (!baby || !catchupOpen.value || !catchupDate.value) { savingSheet.value = false; return }
  const k = sheet.kind
  if (!k || k === 'catchup' || k === 'vaccine') { savingSheet.value = false; return }
  const st: Record<string, any> = { ...sheet.st, date: catchupDate.value }
  const built = buildCatchupRecords(k, st, baby.id, catchupDate.value)
  if (built.error) { toast(built.error); savingSheet.value = false; return }
  const summary = built.recs.map(r => recTitle(r)).join(' ')
  const draft: CatchupDraft = {
    id: sheet.draftId || uuid(),
    babyId: baby.id,
    date: catchupDate.value,
    type: k,
    time: st.time || '08:00',
    st,
    summary,
  }
  const list = [...catchupDrafts.value]
  const i = list.findIndex(d => d.id === draft.id)
  if (i >= 0) list[i] = { ...draft }
  else list.push(draft)
  markIntraDups(list)
  catchupDrafts.value = list
  persistCatchupDrafts(baby.id, catchupDate.value, list)
  closeSheet()
  toast(i >= 0 ? '已更新暂存' : '已加入暂存')
}

export function openCatchupDraft(id: string) {
  const d = catchupDrafts.value.find(x => x.id === id)
  if (!d) return
  sheet.kind = d.type
  sheet.editId = null
  sheet.draftId = d.id
  sheet.st = { ...defaultSt(d.type), ...d.st, date: catchupDate.value }
  sheetOpen.value = true
}

export function removeCatchupDraft(id: string) {
  const baby = currentBaby()
  if (!baby) return
  const list = catchupDrafts.value.filter(d => d.id !== id)
  markIntraDups(list)
  catchupDrafts.value = list
  persistCatchupDrafts(baby.id, catchupDate.value, list)
}

export function clearCatchupDrafts() {
  const baby = currentBaby()
  if (!baby || !catchupDate.value) return
  catchupDrafts.value = []
  persistCatchupDrafts(baby.id, catchupDate.value, [])
}

function applyGrowthOnSubmit(rec: RecordItem) {
  const baby = currentBaby()
  if (!baby) return
  const rt = ensureRuntime(baby.id)
  const m = monthFloatAt(rec.date, baby.birth)
  const pts = rt.growth.points || []
  if (!pts.length || m > pts[pts.length - 1].m + 0.3) pts.push({ m, w: rec.w || 0 })
  rt.growth.points = pts
  if ((Date.now() - new Date(rec.date + 'T08:00:00').getTime()) / 86400000 <= 3) {
    rt.growth.h = rec.h || rt.growth.h
    rt.growth.w = rec.w || rt.growth.w
    rt.growth.hc = rec.hc || rt.growth.hc
  }
  touchMeta(rt as any)
}

/** Batch-save catch-up drafts. Skips the 10s double-tap rule; still tags 疑似重复 after insert. */
export async function submitCatchupDrafts() {
  const baby = currentBaby()
  if (!baby || !catchupDate.value) { toast('请先选择补填日期'); return }
  if (catchupSubmitting.value) return
  const pending = [...catchupDrafts.value].sort((a, b) => a.time.localeCompare(b.time))
  if (!pending.length) { toast('还没有暂存的记录'); return }
  catchupSubmitting.value = true
  const savedIds: string[] = []
  const failed: CatchupDraft[] = []
  try {
    for (const d of pending) {
      try {
        const built = buildCatchupRecords(d.type, d.st, baby.id, catchupDate.value)
        if (built.error || !built.recs.length) {
          failed.push({ ...d, error: built.error || '无法生成记录' })
          continue
        }
        for (const rec of built.recs) {
          rec.id = uuid()
          stampNew(rec)
          pushRecord(rec)
          savedIds.push(rec.id)
          if (rec.type === 'growth') applyGrowthOnSubmit(rec)
        }
      } catch (e: any) {
        failed.push({ ...d, error: String(e?.message || e || '保存失败') })
      }
    }
    markIntraDups(failed)
    catchupDrafts.value = failed
    persistCatchupDrafts(baby.id, catchupDate.value, failed)
    save()
    const n = savedIds.length
    if (n && !failed.length) {
      toastWithUndo(`已保存 ${n} 条补填`, () => {
        for (const id of savedIds) tombstoneRecord(id)
        catchupDrafts.value = pending
        persistCatchupDrafts(baby.id, catchupDate.value, pending)
        save()
        toast('已全部撤销，记录回到暂存')
      })
    } else if (n && failed.length) {
      toast(`已保存 ${n} 条，${failed.length} 条失败仍留在暂存`)
    } else if (!n && failed.length) {
      toast(`没有保存成功：${failed[0].error || '请检查暂存内容'}`)
    }
  } finally {
    catchupSubmitting.value = false
  }
}

export function undo(id: string) {
  tombstoneRecord(id)
  toast('已撤销该条记录')
}

function sleepStartClear(r: RecordItem) {
  const baby = currentBaby()
  if (baby && r.type === 'sleep' && r.action === 'start') {
    const rt = ensureRuntime(baby.id)
    if (rt.sleeping && rt.sleeping.start === r.time && r.date === todayStr()) {
      rt.sleeping = null
      touchMeta(rt as any)
    }
  }
}

export function tombstoneRecord(id: string) {
  const r = state.records.find(x => x.id === id)
  if (!r || r.deleted) return
  r.deleted = true
  touchMeta(r as any)
  sleepStartClear(r)
  noteRecordsChanged()
  save()
}

export function restoreRecord(id: string) {
  const r = state.records.find(x => x.id === id)
  if (!r || !r.deleted) return
  r.deleted = false
  touchMeta(r as any)
  noteRecordsChanged()
  const baby = currentBaby()
  if (baby && r.type === 'sleep' && r.action === 'start' && r.date === todayStr()) {
    const laterEnd = state.records.some(x =>
      !x.deleted && x.type === 'sleep' && x.action === 'end' && x.from === r.time && x.babyId === r.babyId)
    if (!laterEnd) {
      const rt = ensureRuntime(baby.id)
      if (!rt.sleeping) {
        rt.sleeping = { start: r.time, scene: r.scene || '小睡' }
        touchMeta(rt as any)
      }
    }
  }
  save()
  toast('已撤销')
}

export function deleteRecordWithUndo(id: string) {
  const r = state.records.find(x => x.id === id)
  if (!r || r.deleted) return
  tombstoneRecord(id)
  toastWithUndo('已删除', () => restoreRecord(id))
}

export function openRecordEditor(id: string) {
  openEdit(id)
}

export function openPrefillFrom(id: string) {
  const r = aliveRecords().find(x => x.id === id)
  if (!r) return
  openEdit(r.id)
  if (r.type === 'vaccine') return
  sheet.editId = null
  sheet.st.date = todayStr()
  sheet.st.time = nowHM()
  sheetOpen.value = true
}

let lastRepeatAt = 0
const REPEAT_DEBOUNCE_MS = 800

export function repeatOrPrefill(id: string) {
  const r = aliveRecords().find(x => x.id === id)
  if (!r) return
  if (r.type === 'diary' || r.type === 'growth' || r.type === 'temp') {
    openPrefillFrom(id)
    toast('已按这条预填，确认后保存')
    return
  }
  const quick = ['feed', 'diaper', 'food', 'poop', 'spit', 'medicine', 'bath', 'pump', 'activity']
  if (!quick.includes(r.type)) {
    toast('这类记录请手动记一笔')
    return
  }
  const now = Date.now()
  if (now - lastRepeatAt < REPEAT_DEBOUNCE_MS) {
    toast('操作太快了')
    return
  }
  lastRepeatAt = now
  const rec: RecordItem = {
    ...r,
    id: uuid(),
    date: todayStr(),
    time: nowHM(),
  }
  stampNew(rec)
  pushRecord(rec)
  save()
  toastWithUndo('已再记一条', () => { tombstoneRecord(rec.id); toast('已撤销') })
}

export function findVaccine(keyOrIndex: string | number): { rt: BabyRuntime; v: Vaccine; index: number } | null {
  const baby = currentBaby()
  if (!baby) return null
  const rt = ensureRuntime(baby.id)
  const list = rt.vaccines || []
  if (typeof keyOrIndex === 'number') {
    const v = list[keyOrIndex]
    return v ? { rt, v, index: keyOrIndex } : null
  }
  const index = list.findIndex(v => vaccineKey(v) === keyOrIndex)
  if (index < 0) return null
  return { rt, v: list[index], index }
}

export function openVaccineForm(keyOrIndex?: string | number | null, asNew = false) {
  if (asNew) {
    sheet.kind = 'vaccine-new'
    sheet.editId = null
    sheet.draftId = null
    sheet.st = {
      name: '', maker: '', dose: '', note: '',
      planDate: '', date: todayStr(), status: 'pending', custom: true,
    }
    sheetOpen.value = true
    return
  }
  const found = keyOrIndex == null ? null : findVaccine(keyOrIndex)
  if (!found) { toast('找不到疫苗项'); return }
  openSheet('vaccine', found.index)
}

function restorePendingStatus(v: Vaccine, birth?: string) {
  if (!v.custom && birth) {
    v.s = (buildVaccineSchedule(birth, [{ ...v, s: 'due', actual: undefined }]).find(x => x.n === v.n)?.s) || 'due'
  } else {
    v.s = v.d && v.d > todayStr() ? 'future' : 'due'
  }
}

export function saveVaccineFromSheet(babyId: string) {
  const baby = state.babies.find(b => b.id === babyId && !b.deleted)
  if (!baby) { toast('请先建档'); savingSheet.value = false; return }
  const st = sheet.st
  const rt = ensureRuntime(babyId)
  const isNew = sheet.kind === 'vaccine-new'
  const status = st.status === 'done' ? 'done' : 'pending'
  const actual = st.date ? clampDate(st.date, baby.birth) : ''
  if (status === 'done') {
    if (!actual) { toast('已接种需要填写实际接种日期'); savingSheet.value = false; return }
    if (actual > todayStr()) { toast('实际接种日期不能是未来'); savingSheet.value = false; return }
  }
  if (isNew) {
    const name = String(st.name || '').trim()
    if (!name) { toast('请填写疫苗名称'); savingSheet.value = false; return }
    const v: Vaccine = {
      id: uuid(),
      custom: true,
      n: name,
      m: st.dose || '自定义',
      s: status === 'done' ? 'done' : (st.planDate && st.planDate > todayStr() ? 'future' : 'due'),
      d: st.planDate || undefined,
      actual: status === 'done' ? actual : undefined,
      maker: st.maker || undefined,
      dose: st.dose || undefined,
      note: st.note || undefined,
    }
    rt.vaccines.push(v)
    touchMeta(rt as any)
    if (v.s === 'done') {
      pushRecord(stampNew({ id: uuid(), babyId, date: actual, time: nowHM(), type: 'vaccine', name: v.n }))
    }
    save(); closeSheet(); toast('已添加自定义疫苗 ' + v.n)
    return
  }
  const found = st.vKey != null ? findVaccine(String(st.vKey)) : findVaccine(Number(st.vi) || 0)
  if (!found) { toast('找不到疫苗项'); savingSheet.value = false; return }
  const { v } = found
  if (v.custom) {
    if (st.name) v.n = String(st.name).trim()
    v.maker = st.maker || undefined
    v.dose = st.dose || undefined
    v.note = st.note || undefined
    if (st.dose) v.m = st.dose
  }
  if (st.planDate) v.d = st.planDate
  const wasDone = v.s === 'done'
  if (status === 'done') {
    v.s = 'done'
    v.actual = actual
    if (!wasDone) {
      pushRecord(stampNew({ id: uuid(), babyId, date: actual, time: nowHM(), type: 'vaccine', name: v.n }))
    }
  } else {
    if (wasDone) {
      const match = [...state.records].reverse().find(r =>
        !r.deleted && r.type === 'vaccine' && r.babyId === babyId && r.name === v.n)
      if (match) tombstoneRecord(match.id)
      v.actual = undefined
    }
    restorePendingStatus(v, baby.birth)
  }
  touchMeta(rt as any)
  save(); closeSheet()
  toast(v.s === 'done' ? '已记录接种 ' + v.n : '已保存疫苗 ' + v.n)
}

export function markVaccine(keyOrIndex: string | number) {
  const found = findVaccine(keyOrIndex)
  if (!found || found.v.s === 'done' || found.v.deleted) return
  const baby = currentBaby()
  if (!baby) return
  const { rt, v, index } = found
  v.s = 'done'
  v.actual = todayStr()
  touchMeta(rt as any)
  const rec = stampNew({
    id: uuid(), babyId: baby.id, date: v.actual, time: nowHM(), type: 'vaccine', name: v.n,
  })
  pushRecord(rec)
  save()
  toastWithUndo('已标记接种 ' + v.n + '（实际日期今天，可编辑）', () => { unmarkVaccine(index, true) })
}

export function unmarkVaccine(keyOrIndex: string | number, silent = false) {
  const found = findVaccine(keyOrIndex)
  if (!found) return
  const baby = currentBaby()
  if (!baby) return
  const { rt, v } = found
  const wasDone = v.s === 'done'
  v.actual = undefined
  restorePendingStatus(v, baby.birth)
  touchMeta(rt as any)
  const match = [...state.records].reverse().find(r =>
    !r.deleted && r.type === 'vaccine' && r.babyId === baby.id && r.name === v.n)
  if (match) tombstoneRecord(match.id)
  else save()
  if (!silent && wasDone) toast('已撤销接种，计划日期仍保留')
}

export function hideVaccine(keyOrIndex: string | number) {
  const found = findVaccine(keyOrIndex)
  if (!found || found.v.custom) return
  const { rt, v } = found
  v.hidden = true
  touchMeta(rt as any)
  save()
  toastWithUndo('已忽略该计划疫苗', () => { v.hidden = false; touchMeta(rt as any); save(); toast('已恢复') })
}

export function deleteCustomVaccine(keyOrIndex: string | number) {
  const found = findVaccine(keyOrIndex)
  if (!found || !found.v.custom) { toast('默认计划免疫项目不能删除'); return }
  const { rt, v } = found
  v.deleted = true
  touchMeta(rt as any)
  save()
  toastWithUndo('已删除自定义疫苗', () => { v.deleted = false; touchMeta(rt as any); save(); toast('已恢复') })
}

export { formatFriendlyLocal }

export function suspectedPairs() {
  ensureRecordIndex()
  const babyId = state.currentBabyId || ''
  const ignores = state.duplicateIgnores || []
  const ignoresKey = ignores.length <= 8 ? ignores.join(',') : `${ignores.length}:${ignores[0]}:${ignores[ignores.length - 1]}`
  if (
    dupCache
    && dupCache.epoch === recordsEpoch.value
    && dupCache.babyId === babyId
    && dupCache.ignoresLen === ignores.length
    && dupCache.ignoresKey === ignoresKey
  ) {
    return dupCache.pairs
  }
  const pairs = findSuspectedDuplicates(aliveRecords(), ignores)
  dupCache = { epoch: recordsEpoch.value, babyId, ignoresLen: ignores.length, ignoresKey, pairs }
  return pairs
}

/** Ids involved in suspected pairs (shared by list rows). */
export function suspectedDupIdSet(): Set<string> {
  const s = new Set<string>()
  for (const p of suspectedPairs()) { s.add(p.a); s.add(p.b) }
  return s
}

/** Calendar days that contain a suspected pair, newest first. */
export function suspectedDupDates(): { date: string; count: number }[] {
  const dateOf = new Map<string, string>()
  for (const r of state.records) {
    if (!r.deleted && r.date) dateOf.set(r.id, r.date)
  }
  return summarizeDupDates(suspectedPairs(), id => dateOf.get(id))
}

export function mergeDuplicatePair(keepId: string, dropId: string) {
  const drop = state.records.find(r => r.id === dropId)
  const keep = state.records.find(r => r.id === keepId)
  if (!drop || !keep) return
  // keep earlier created
  const keepIsEarlier = (keep.createdAt || '') <= (drop.createdAt || '')
  const tomb = keepIsEarlier ? drop : keep
  const stay = keepIsEarlier ? keep : drop
  tomb.deleted = true
  touchMeta(tomb as any)
  touchMeta(stay as any)
  noteRecordsChanged()
  save()
  toast('已合并为一条，并同步删除另一条')
}

export function ignoreDuplicatePair(a: string, b: string) {
  const k = pairKey(a, b)
  if (!state.duplicateIgnores.includes(k)) state.duplicateIgnores.push(k)
  dupCache = null
  save()
  toast('已忽略这对疑似重复')
}

export async function exportCsv() {
  const fileName = `baby-records-${todayStr()}.csv`
  let csv = ''
  const nameOf = (id: string) => {
    const b = state.babies.find(x => x.id === id)
    return displayName(b)
  }
  const header = 'id,babyId,babyName,date,time,type,caregiver,detail\n'
  const rows = aliveRecords().map(r => {
    const detail = JSON.stringify(recTitle(r)).replace(/^"|"$/g, '')
    return `${r.id},${r.babyId},${nameOf(r.babyId)},${r.date},${r.time},${r.type},${r.caregiverName || ''},"${detail.replace(/"/g, '""')}"`
  }).join('\n')
  csv = header + rows
  if (usingBackend.value && storageApi?.ExportCSV) {
    try { csv = await storageApi.ExportCSV() } catch { /* use local */ }
  }
  const native = (window as any).babyShare
  if (native && typeof native.saveAndShareCsv === 'function') {
    try {
      const raw = native.saveAndShareCsv(fileName, csv)
      const res = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (res && res.ok) {
        const loc = res.path ? `「${res.path}」` : '下载目录'
        toast(`已保存到${loc}，并打开系统分享菜单`)
        return
      }
      if (res && res.message) toast(res.message)
    } catch (e) {
      console.warn('babyShare failed', e)
    }
  }

  const file = new File(['\ufeff' + csv], fileName, { type: 'text/csv;charset=utf-8' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (typeof navigator.share === 'function') {
    try {
      const payload: ShareData = { title: fileName, files: [file] }
      if (!nav.canShare || nav.canShare(payload)) {
        await navigator.share(payload)
        toast('已打开分享菜单')
        return
      }
    } catch (e: any) {
      if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) return
    }
  }

  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
  toast(`已下载 ${fileName}（浏览器预览）。真机上会保存到「下载」并打开系统分享。`)
}


export const dueVaccine = computed(() => {
  const baby = currentBaby()
  if (!baby) return undefined
  return ensureRuntime(baby.id).vaccines.find(v => v.s === 'due' && !v.hidden && !v.deleted)
})

export function homeSinceText() {
  const baby = currentBaby()
  if (!baby) return '尚未建档'
  const rt = ensureRuntime(baby.id)
  if (rt.sleeping) {
    return `宝宝正在睡觉 从 ${rt.sleeping.start} 开始，已睡 ${durHM(minDiff(rt.sleeping.start, nowHM()))}`
  }
  const lf = lastOf('feed'), ld = lastOf('diaper'), lp = lastOf('poop')
  const dTag = (r: RecordItem) => r.date === todayStr() ? '' : '（' + dateLabel(r.date).split(' ')[0] + '）'
  return `距上次喂奶 ${lf ? agoTxt(lf.time) + dTag(lf) : '暂无'} 距上次换尿布 ${ld ? agoTxt(ld.time) + dTag(ld) : '暂无'} 距上次便便 ${lp ? agoTxt(lp.time) + dTag(lp) : '暂无'}`
}

export function currentVaccines() {
  const baby = currentBaby()
  return baby ? ensureRuntime(baby.id).vaccines : []
}

export function currentGrowth() {
  const baby = currentBaby()
  return baby ? ensureRuntime(baby.id).growth : emptyRuntime().growth
}

export function currentSleeping() {
  const baby = currentBaby()
  return baby ? ensureRuntime(baby.id).sleeping : null
}


function isoFromDateTime(date: string, time: string) {
  const src = `${date} ${time || '00:00'}`
  const d = new Date(src.replace(/-/g, '/'))
  return Number.isNaN(d.getTime()) ? nowISO() : d.toISOString()
}

function prepareImportRec(raw: RecordItem, babyId: string): RecordItem {
  const rec: RecordItem = { ...raw }
  rec.id = uuid()
  rec.babyId = babyId
  rec.deleted = false
  rec.updatedByDevice = state.deviceId
  if (!rec.caregiverName) rec.caregiverName = state.caregiverName || '我'
  rec.createdAt = rec.createdAt || isoFromDateTime(rec.date, rec.time)
  rec.updatedAt = rec.updatedAt || rec.createdAt
  return rec
}

/** Small-batch sync write (smart-record / few rows). Large imports should use applyImportedRecordsAsync. */
export function applyImportedRecords(recs: RecordItem[]): { imported: number; skipped: number } {
  const baby = currentBaby()
  if (!baby) { toast('请先创建宝宝档案，再导入记录'); return { imported: 0, skipped: 0 } }
  const exist = new Set(aliveRecords().filter(r => r.babyId === baby.id).map(r => dedupKey(baby.id, r)))
  const batch: RecordItem[] = []
  let skipped = 0
  for (const raw of recs) {
    const rec = prepareImportRec(raw, baby.id)
    const key = dedupKey(baby.id, rec)
    if (exist.has(key)) { skipped++; continue }
    exist.add(key)
    batch.push(rec)
  }
  if (batch.length) {
    state.records = state.records.concat(batch)
    noteRecordsChanged()
    save()
  }
  return { imported: batch.length, skipped }
}

export type ImportProgress = { phase: 'dedupe' | 'write' | 'save' | 'done'; done: number; total: number }

/**
 * Chunked import: yields to the main thread between batches so the UI stays responsive.
 * Dedup semantics match applyImportedRecords (no overwrite of existing).
 */
export async function applyImportedRecordsAsync(
  recs: RecordItem[],
  onProgress?: (p: ImportProgress) => void,
): Promise<{ imported: number; skipped: number }> {
  const baby = currentBaby()
  if (!baby) { toast('请先创建宝宝档案，再导入记录'); return { imported: 0, skipped: 0 } }
  const total = recs.length
  onProgress?.({ phase: 'dedupe', done: 0, total })
  await yieldToMain()
  const exist = new Set(aliveRecords().filter(r => r.babyId === baby.id).map(r => dedupKey(baby.id, r)))
  const prepared: RecordItem[] = []
  let skipped = 0
  const CHUNK = 250
  for (let i = 0; i < recs.length; i++) {
    const rec = prepareImportRec(recs[i], baby.id)
    const key = dedupKey(baby.id, rec)
    if (exist.has(key)) skipped++
    else { exist.add(key); prepared.push(rec) }
    if (i % CHUNK === CHUNK - 1) {
      onProgress?.({ phase: 'dedupe', done: i + 1, total })
      await yieldToMain()
    }
  }
  onProgress?.({ phase: 'write', done: 0, total: prepared.length })
  await yieldToMain()
  // One concat per chunk — avoids N reactive pushes freezing the UI.
  let written = 0
  for (let i = 0; i < prepared.length; i += CHUNK) {
    const slice = prepared.slice(i, i + CHUNK)
    state.records = state.records.concat(slice)
    written += slice.length
    noteRecordsChanged()
    onProgress?.({ phase: 'write', done: written, total: prepared.length })
    await yieldToMain()
  }
  if (prepared.length) {
    onProgress?.({ phase: 'save', done: prepared.length, total: prepared.length })
    await yieldToMain()
    save()
  }
  onProgress?.({ phase: 'done', done: prepared.length, total: prepared.length })
  return { imported: prepared.length, skipped }
}

export function applySmartDrafts(drafts: SmartDraft[]): { imported: number; skipped: number } {
  const recs: RecordItem[] = drafts.map(d => {
    const rec: RecordItem = {
      id: '',
      babyId: '',
      date: d.date,
      time: d.time,
      type: d.type as any,
      note: d.note || '',
      createdAt: isoFromDateTime(d.date, d.time),
      updatedAt: isoFromDateTime(d.date, d.time),
      ...d.fields,
    }
    return rec
  })
  return applyImportedRecords(recs)
}

export async function shareExportedFile(fileName: string, mime: string, data: Uint8Array | string) {
  const native = (window as any).babyShare
  let base64 = ''
  if (typeof data === 'string') {
    base64 = btoa(unescape(encodeURIComponent(data)))
  } else {
    const { bytesToBase64 } = await import('./xlsxMini')
    base64 = bytesToBase64(data)
  }
  if (native && typeof native.saveAndShareFile === 'function') {
    try {
      const raw = native.saveAndShareFile(fileName, mime, base64)
      const res = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (res && res.ok) {
        toast(`已保存到「${res.path || '下载'}」，并打开系统分享菜单`)
        return
      }
      if (res && res.message) toast(res.message)
    } catch (e) { console.warn('babyShare failed', e) }
  }
  // also keep csv-only bridge
  if (native && mime.includes('csv') && typeof native.saveAndShareCsv === 'function' && typeof data === 'string') {
    try {
      const raw = native.saveAndShareCsv(fileName, data.replace(/^\ufeff/, ''))
      const res = typeof raw === 'string' ? JSON.parse(raw) : raw
      if (res && res.ok) { toast(`已保存到「${res.path || '下载'}」，并打开系统分享菜单`); return }
    } catch { /* fall through */ }
  }
  const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data)], { type: mime })
  const file = new File([blob], fileName, { type: mime })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (typeof navigator.share === 'function') {
    try {
      const payload: ShareData = { title: fileName, files: [file] }
      if (!nav.canShare || nav.canShare(payload)) {
        await navigator.share(payload)
        toast('已打开分享菜单')
        return
      }
    } catch (e: any) {
      if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) return
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
  toast(`已下载 ${fileName}（浏览器预览）。真机上会保存到「下载」并打开系统分享。`)
}

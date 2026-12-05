<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Modal } from '@antdv-next/mobile'
import BabyForm from '../components/BabyForm.vue'
import {
  state, toast, save, applyCloudState, clearAll, saveBaby, deleteBaby, switchBaby,
  babyName, babyAge, babyInitial, babyBirth, babyGender, babyFormalName, babyNickname,
  babyColor, babyAvatarSrc, ensureAvatarURL, currentBaby, activeBabies, syncNow, syncBusy,
  persistNotificationPrefs, avatarURLs, applyImportedRecordsAsync, shareExportedFile, aliveRecords,
  type ImportProgress,
} from '../lib/store'
import { parseImportFile, buildPreview, buildNativeXlsx, buildNativeCsv, TYPE_LABEL, type ImportPreview } from '../lib/importExport'
import { openSmartRecord } from '../lib/smart'
import { checkPermission, requestPermission, type PermStatus } from '../lib/notifications'
import type { BabyProfile } from '../lib/types'
import { displayName, displayInitial } from '../lib/types'
import { UiIcons, iconNode } from '../lib/icons'
import { formatFriendlyLocal, todayStr } from '../lib/utils'

const cloudUrl = ref('https://dav.jianguoyun.com/dav/')
const cloudUsername = ref('')
const cloudAppPassword = ref('')
const cloudBackupPassword = ref('')
const cloudRemoteDir = ref('baby-life-record')
const cloudHasAppPassword = ref(false)
const cloudHasBackupPassword = ref(false)
const busy = ref('')
const editOpen = ref(false)
const addOpen = ref(false)
const manageOpen = ref(false)
const shareOpen = ref(false)
const exportOpen = ref(false)
const importOpen = ref(false)
const importBusy = ref(false)
const importPreview = ref<ImportPreview | null>(null)
const importFileName = ref('')
const importProgress = ref('')
const exportScope = ref<'current' | 'all'>('current')
const exportFmt = ref<'xlsx' | 'csv'>('xlsx')
const fileInput = ref<HTMLInputElement | null>(null)
const inviteText = ref('')
const editing = ref<BabyProfile | null>(null)
const perm = ref<PermStatus>('unknown')
let api: any = null

const hours = computed({
  get: () => state.notifications?.feedIntervalHours ?? 3,
  set: (v: number | string | null) => {
    const n = Math.max(0.5, Math.min(12, Number(v) || 3))
    state.notifications.feedIntervalHours = n
    persistNotificationPrefs()
  },
})

const caregiver = computed({
  get: () => state.caregiverName || '我',
  set: (v: string) => { state.caregiverName = (v || '我').trim() || '我'; save() },
})

const babies = computed(() => activeBabies())
const currentSrc = computed(() => babyAvatarSrc(currentBaby()))
const editPreview = computed(() => editing.value ? (avatarURLs[(editing.value.avatarHash || '').toLowerCase()] || '') : '')


async function loadApi() {
  if (api) return api
  try {
    const mod = await import('../../bindings/github.com/babylife/record/storageservice.js')
    api = typeof mod.BackupToCloud === 'function' || typeof mod.SyncNow === 'function' ? mod : null
  } catch { api = null }
  return api
}

async function loadCloud() {
  const a = await loadApi()
  if (!a?.GetCloudSettings) return
  try {
    const s = await a.GetCloudSettings()
    cloudUrl.value = s.url || cloudUrl.value
    cloudUsername.value = s.username || ''
    cloudRemoteDir.value = s.remoteDir || 'baby-life-record'
    cloudHasAppPassword.value = !!s.hasAppPassword
    cloudHasBackupPassword.value = !!s.hasBackupPassword
  } catch { /* ignore */ }
}

function refreshPerm() { perm.value = checkPermission() }

onMounted(() => {
  void loadCloud()
  refreshPerm()
  for (const b of babies.value) void ensureAvatarURL(b.avatarHash)
  void ensureAvatarURL(currentBaby()?.avatarHash)
})

watch(babies, (list) => { for (const b of list) void ensureAvatarURL(b.avatarHash) }, { deep: true })

async function onToggleFeed(checked: boolean) {
  if (checked) {
    const s = await requestPermission()
    perm.value = s
    if (s === 'denied') {
      state.notifications.feedEnabled = false
      persistNotificationPrefs()
      toast('通知权限未开启，请在系统设置中允许通知')
      return
    }
  }
  state.notifications.feedEnabled = checked
  persistNotificationPrefs()
}

async function onToggleVaccine(checked: boolean) {
  if (checked) {
    const s = await requestPermission()
    perm.value = s
    if (s === 'denied') {
      state.notifications.vaccineEnabled = false
      persistNotificationPrefs()
      toast('通知权限未开启，请在系统设置中允许通知')
      return
    }
  }
  state.notifications.vaccineEnabled = checked
  persistNotificationPrefs()
}

async function onClear() {
  const ok = await Modal.confirmAsync({
    title: '清空全部数据？',
    content: '所有宝宝、记录、疫苗和成长数据都会删除，并回到首次建档。此操作不可撤销。',
    okText: '清空',
    cancelText: '取消',
    okType: 'danger',
  })
  if (ok) await clearAll()
}

function openEdit(b?: BabyProfile | null) {
  editing.value = b ? { ...b } : (currentBaby() ? { ...currentBaby()! } : null)
  if (editing.value?.avatarHash) void ensureAvatarURL(editing.value.avatarHash)
  editOpen.value = true
}

function onSaveEdit(profile: BabyProfile) {
  if (!profile.id) return
  saveBaby(profile)
  if (profile.avatarHash) void ensureAvatarURL(profile.avatarHash)
  editOpen.value = false
  toast('宝宝资料已更新')
}

function onAddBaby(profile: BabyProfile) {
  const { id: _ignore, ...rest } = profile as any
  saveBaby(rest)
  addOpen.value = false
  toast('已添加宝宝')
}

async function onDeleteBaby(b: BabyProfile) {
  if (babies.value.length <= 1) {
    toast('至少保留一个宝宝，或使用「清空全部数据」')
    return
  }
  const ok = await Modal.confirmAsync({
    title: `删除「${displayName(b)}」？`,
    content: '该宝宝的记录会标记删除并在同步时传播到其他设备。',
    okText: '删除',
    cancelText: '取消',
    okType: 'danger',
  })
  if (ok) await deleteBaby(b.id)
}

async function saveCloud() {
  const a = await loadApi()
  if (!a?.SaveCloudSettings) { toast('当前环境无 Go 后端，无法保存云设置'); return }
  busy.value = 'save'
  try {
    const s = await a.SaveCloudSettings(
      cloudUrl.value, cloudUsername.value, cloudAppPassword.value, cloudBackupPassword.value, cloudRemoteDir.value || 'baby-life-record',
    )
    cloudHasAppPassword.value = !!s.hasAppPassword
    cloudHasBackupPassword.value = !!s.hasBackupPassword
    cloudAppPassword.value = ''
    cloudBackupPassword.value = ''
    toast('云设置已保存')
  } catch (e: any) {
    toast('保存失败，请稍后重试')
  } finally {
    busy.value = ''
  }
}

async function backup() {
  const a = await loadApi()
  if (!a?.BackupToCloud) { toast('当前环境无 Go 后端'); return }
  if (cloudAppPassword.value || cloudBackupPassword.value || cloudUsername.value) await saveCloud()
  if (!cloudHasAppPassword.value && !cloudAppPassword.value) { toast('请先填写并保存第三方应用密码'); return }
  busy.value = 'backup'
  try {
    const res = await a.BackupToCloud()
    toast(res.message || (res.ok ? '备份成功' : '备份失败'))
    await loadCloud()
  } catch (e: any) {
    toast('备份失败，请稍后重试')
  } finally {
    busy.value = ''
  }
}

async function restore() {
  const ok = await Modal.confirmAsync({
    title: '从云端整份恢复？',
    content: '将覆盖本地当前状态（照顾者合并请用「立即同步」）。确定继续？',
    okText: '恢复',
    cancelText: '取消',
    okType: 'danger',
  })
  if (!ok) return
  const a = await loadApi()
  if (!a?.RestoreFromCloud) { toast('当前环境无 Go 后端'); return }
  busy.value = 'restore'
  try {
    const res = await a.RestoreFromCloud()
    if (res.ok && (res.stateJson || res.StateJSON)) applyCloudState(res.stateJson || res.StateJSON)
    toast(res.message || (res.ok ? '恢复成功' : '恢复失败'))
  } catch (e: any) {
    toast('恢复失败，请稍后重试')
  } finally {
    busy.value = ''
  }
}

async function onSync() {
  if (cloudAppPassword.value || cloudBackupPassword.value) await saveCloud()
  await syncNow(false)
  for (const b of activeBabies()) void ensureAvatarURL(b.avatarHash)
}

async function loadInvite() {
  const a = await loadApi()
  if (!a?.InviteInfo) {
    inviteText.value = '请先保存坚果云设置。家人需使用同一远程目录与备份加密口令，并在「我的」填写自己的称呼后点立即同步。'
    return
  }
  try {
    inviteText.value = await a.InviteInfo()
  } catch (e: any) {
    inviteText.value = String(e?.message || e)
  }
}

async function openShare() {
  shareOpen.value = true
  await loadInvite()
}

async function copyInvite() {
  try {
    await navigator.clipboard.writeText(inviteText.value)
    toast('邀请说明已复制')
  } catch {
    toast('复制失败，请长按文字手动复制')
  }
}

function formatImportProgress(p: ImportProgress) {
  if (p.phase === 'dedupe') return `正在核对重复 ${p.done}/${p.total}…`
  if (p.phase === 'write') return `正在写入 ${p.done}/${p.total}…`
  if (p.phase === 'save') return '正在保存…'
  return ''
}

async function onPickImport(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files && input.files[0]
  input.value = ''
  if (!file) return
  if (!currentBaby()) { toast('请先创建宝宝档案，再导入记录'); return }
  importBusy.value = true
  importProgress.value = '正在读取文件…'
  importFileName.value = file.name
  try {
    await new Promise<void>(r => setTimeout(r, 0))
    const parsed = await parseImportFile(file)
    importProgress.value = `正在生成预览（${parsed.records.length} 条）…`
    await new Promise<void>(r => setTimeout(r, 0))
    importPreview.value = buildPreview(parsed, currentBaby()!.id, aliveRecords())
    importOpen.value = true
    importProgress.value = ''
  } catch (e: any) {
    toast('无法读取文件，请重试')
    importProgress.value = ''
  } finally { importBusy.value = false }
}

async function confirmImport() {
  const pv = importPreview.value
  if (!pv) return
  importBusy.value = true
  importProgress.value = `准备导入 ${pv.importable} 条…`
  try {
    const { imported, skipped } = await applyImportedRecordsAsync(pv.records, (p) => {
      importProgress.value = formatImportProgress(p)
    })
    importOpen.value = false
    importPreview.value = null
    importProgress.value = ''
    toast(imported ? (`已导入 ${imported} 条` + (skipped ? `，跳过 ${skipped} 条重复` : '')) : (skipped ? '这些记录已经存在，没有重复写入' : '没有可导入的记录'))
  } finally {
    importBusy.value = false
    importProgress.value = ''
  }
}

function recordsForExport() {
  const all = aliveRecords()
  if (exportScope.value === 'all') return all
  const id = currentBaby()?.id
  return id ? all.filter(r => r.babyId === id) : all
}

async function doExport() {
  const baby = currentBaby()
  const recs = recordsForExport()
  if (!recs.length) { toast('没有可导出的记录'); return }
  const fileDate = todayStr()
  const name = baby ? (baby.nickname || baby.name || '宝宝') : '宝宝'
  const id = exportScope.value === 'all' ? '' : (baby?.id || '')
  const cg = state.caregiverName || ''
  exportOpen.value = false
  if (exportFmt.value === 'xlsx') {
    const data = buildNativeXlsx(recs, name, id, cg)
    await shareExportedFile(`baby-records-${fileDate}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data)
  } else {
    const csv = buildNativeCsv(recs, name, id, cg)
    await shareExportedFile(`baby-records-${fileDate}.csv`, 'text/csv;charset=utf-8', csv)
  }
}

function typeCountText(counts: Record<string, number>) {
  return Object.entries(counts).map(([k, n]) => `${TYPE_LABEL[k] || k} ${n} 条`).join('  ')
}
</script>

<template>
  <div class="page">
    <am-card>
      <div class="home-head">
        <am-avatar
          :size="48"
          :src="currentSrc || undefined"
          :style="{ background: babyColor, color: '#fff', fontWeight: 700 }"
        >{{ babyInitial }}</am-avatar>
        <div class="home-head-text">
          <div class="title-action-row">
            <div class="home-name">
              {{ babyName }}
              <am-tag v-if="babyGender" color="success" fill="soft">{{ babyGender }}</am-tag>
            </div>
            <am-button class="title-action-btn" size="small" color="primary" fill="none" @click="openEdit()">编辑</am-button>
          </div>
          <div class="muted">
            <template v-if="babyNickname && babyFormalName">姓名 {{ babyFormalName }} </template>
            {{ babyBirth }} 出生 {{ babyAge }}
          </div>
        </div>
      </div>
    </am-card>

    <am-list header="多宝宝">
      <am-list-item
        :prefix="iconNode(UiIcons.switchBaby, 18)"
        title="管理宝宝"
        :description="'当前 ' + babies.length + ' 位'"
        clickable
        @click="manageOpen = true"
      />
      <am-list-item title="添加宝宝" clickable @click="addOpen = true" />
    </am-list>

    <am-list header="照顾者共享">
      <am-list-item title="我的称呼" description="记录上会显示，如妈妈 / 爸爸">
        <template #extra>
          <am-input v-model:value="caregiver" :style="{ width: '120px', textAlign: 'right' }" :maxlength="12" />
        </template>
      </am-list-item>
      <am-list-item
        :prefix="iconNode(UiIcons.caregivers, 18)"
        title="共享说明 / 邀请"
        description="坚果云同一目录 + 同一备份口令"
        clickable
        @click="openShare"
      />
      <am-list-item title="立即同步" :description="state.sync?.lastSyncAt ? ('上次 ' + formatFriendlyLocal(state.sync.lastSyncAt)) : '按单条记录合并，含头像'">
        <template #extra>
          <am-button size="small" color="primary" :loading="syncBusy || busy==='save'" @click="onSync">同步</am-button>
        </template>
      </am-list-item>
      <am-list-item title="自动同步">
        <template #extra>
          <am-switch v-model:checked="state.sync.autoSync" @change="save" />
        </template>
      </am-list-item>
    </am-list>

    <am-list header="通知提醒">
      <am-list-item :prefix="iconNode(UiIcons.feedRemind, 18)" title="喂奶间隔提醒" description="最后一次喂奶后再提醒">
        <template #extra>
          <am-switch :checked="state.notifications.feedEnabled" @change="onToggleFeed" />
        </template>
      </am-list-item>
      <am-list-item v-if="state.notifications.feedEnabled" title="提醒间隔（小时）">
        <template #extra>
          <am-input-number v-model:value="hours" mode="spinner" :min="0.5" :max="12" :step="0.5" :style="{ width: '132px' }" />
        </template>
      </am-list-item>
      <am-list-item :prefix="iconNode(UiIcons.vaccineRemind, 18)" title="疫苗提醒" description="应接种日前一天上午 9:00">
        <template #extra>
          <am-switch :checked="state.notifications.vaccineEnabled" @change="onToggleVaccine" />
        </template>
      </am-list-item>
      <am-list-item :prefix="iconNode(UiIcons.sleepRemind, 18)" title="睡前记录提醒" description="应用内开关，暂不发系统通知">
        <template #extra>
          <am-switch v-model:checked="state.toggles.sleep" @change="save" />
        </template>
      </am-list-item>
    </am-list>

    <am-notice-bar v-if="perm === 'denied'" color="warning" wrap :closeable="false">
      系统通知权限未开启。请到系统设置允许通知，否则到点不会弹出提醒。
    </am-notice-bar>

    <am-list header="记录导入与导出">
      <am-list-item :prefix="iconNode(UiIcons.smart, 18)" title="智能记录" description="语音、截图或粘贴后预览再保存" clickable @click="openSmartRecord()" />
      <am-list-item :prefix="iconNode(UiIcons.exportCsv, 18)" title="导入记录" :description="importBusy && importProgress ? importProgress : '支持旧版导出表和本应用的 xlsx、csv'" clickable :disabled="importBusy" @click="fileInput?.click()" />
      <am-list-item :prefix="iconNode(UiIcons.exportCsv, 18)" title="导出并分享" description="Excel 或 CSV，保存到下载后再分享" clickable @click="exportOpen = true" />
    </am-list>
    <input ref="fileInput" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" style="display:none" @change="onPickImport">

    <am-card title="云备份 坚果云 WebDAV">
      <div class="muted" style="margin-bottom:12px">
        数据与头像先加密再上传。照顾者共享请用「立即同步」（分片合并）；下方整份备份/恢复适合单机搬家。
        须使用<strong>第三方应用密码</strong>，不是登录密码。
      </div>
      <am-form layout="vertical">
        <am-form-item label="WebDAV 地址">
          <am-input v-model:value="cloudUrl" placeholder="https://dav.jianguoyun.com/dav/" />
        </am-form-item>
        <am-form-item label="账号（邮箱）">
          <am-input v-model:value="cloudUsername" autocomplete="username" />
        </am-form-item>
        <am-form-item :label="cloudHasAppPassword ? '第三方应用密码（已保存，留空不改）' : '第三方应用密码'">
          <am-input type="password" v-model:value="cloudAppPassword" placeholder="应用密码" autocomplete="new-password" />
        </am-form-item>
        <am-form-item :label="cloudHasBackupPassword ? '备份加密口令（已保存，留空不改）' : '备份加密口令'">
          <am-input type="password" v-model:value="cloudBackupPassword" placeholder="家人需相同口令" autocomplete="new-password" />
        </am-form-item>
        <am-form-item label="远程目录">
          <am-input v-model:value="cloudRemoteDir" placeholder="baby-life-record" />
        </am-form-item>
      </am-form>
      <am-space direction="vertical" block :style="{ width: '100%' }">
        <am-button color="primary" block :loading="busy === 'save'" :disabled="!!busy" @click="saveCloud">保存云设置</am-button>
        <am-space block :style="{ width: '100%' }">
          <am-button color="primary" fill="outline" block :loading="busy === 'backup'" :disabled="!!busy" @click="backup">整份备份</am-button>
          <am-button block :loading="busy === 'restore'" :disabled="!!busy" @click="restore">整份恢复</am-button>
        </am-space>
      </am-space>
    </am-card>

    <am-list header="数据">
      <am-list-item title="清空全部数据" description="删除本机记录并重新建档" clickable @click="onClear" />
    </am-list>

    <div class="muted" style="padding:4px 4px 8px">宝宝生活记录 0.3.17 SQLite + 坚果云增量同步</div>

    <am-popup :open="editOpen" placement="bottom" round closable :destroy-on-hidden="true" @update:open="v => editOpen = v">
      <div style="padding:16px 16px 24px; max-height:85vh; overflow:auto">
        <div class="sheet-title" style="margin-bottom:12px">编辑宝宝资料</div>
        <BabyForm :model-value="editing" :preview-src="editPreview" submit-text="保存资料" @submit="onSaveEdit" />
      </div>
    </am-popup>

    <am-popup :open="addOpen" placement="bottom" round closable :destroy-on-hidden="true" @update:open="v => addOpen = v">
      <div style="padding:16px 16px 24px; max-height:85vh; overflow:auto">
        <div class="sheet-title" style="margin-bottom:12px">添加宝宝</div>
        <BabyForm submit-text="添加" @submit="onAddBaby" />
      </div>
    </am-popup>

    <am-popup :open="manageOpen" placement="bottom" round closable @update:open="v => manageOpen = v">
      <div style="padding:16px 16px 24px">
        <div class="sheet-title">管理宝宝</div>
        <div class="baby-manage-list">
          <div v-for="b in babies" :key="b.id" class="baby-manage-row">
            <div class="baby-manage-main">
              <am-avatar
                class="baby-manage-avatar"
                :size="40"
                :src="babyAvatarSrc(b) || undefined"
                :style="{ background: b.avatarColor || '#4CAF7D', color: '#fff' }"
              >{{ displayInitial(b) }}</am-avatar>
              <div class="baby-manage-text">
                <div class="baby-manage-name">{{ displayName(b) }}</div>
                <div class="baby-manage-meta">
                  <span v-if="b.nickname && b.name">姓名 {{ b.name }}</span>
                  <span>{{ b.birth }}</span>
                  <span>{{ b.gender }}</span>
                </div>
              </div>
            </div>
            <div class="baby-manage-actions">
              <am-tag v-if="b.id === currentBaby()?.id" color="success" fill="soft">当前</am-tag>
              <am-button size="mini" fill="none" @click.stop="switchBaby(b.id)">切换</am-button>
              <am-button size="mini" fill="none" @click.stop="openEdit(b); manageOpen=false">编辑</am-button>
              <am-button size="mini" fill="none" color="danger" @click.stop="onDeleteBaby(b)">删除</am-button>
            </div>
          </div>
        </div>
      </div>
    </am-popup>

    <am-popup :open="shareOpen" placement="bottom" round closable @update:open="v => shareOpen = v">
      <div style="padding:16px 16px 24px">
        <div class="sheet-title">照顾者共享</div>
        <div class="muted" style="white-space:pre-wrap; margin:12px 0">{{ inviteText }}</div>
        <am-button color="primary" block @click="copyInvite">复制邀请说明</am-button>
      </div>
    </am-popup>
  
    <am-popup :open="exportOpen" placement="bottom" round closable @update:open="v => exportOpen = v">
      <div class="sheet-body">
        <div class="sheet-title">导出并分享</div>
        <div class="muted" style="margin-bottom:12px">先保存到手机「下载」目录，再弹出系统分享菜单。浏览器预览会改为下载文件。</div>
        <am-list>
          <am-list-item title="范围">
            <template #extra>
              <am-selector :value="[exportScope]" :options="[{label:'当前宝宝',value:'current'},{label:'全部宝宝',value:'all'}]" :show-check-mark="false" @update:value="(v: string[]) => { if (v?.[0]) exportScope = v[v.length-1] as any }" />
            </template>
          </am-list-item>
          <am-list-item title="格式">
            <template #extra>
              <am-selector :value="[exportFmt]" :options="[{label:'Excel',value:'xlsx'},{label:'CSV',value:'csv'}]" :show-check-mark="false" @update:value="(v: string[]) => { if (v?.[0]) exportFmt = v[v.length-1] as any }" />
            </template>
          </am-list-item>
        </am-list>
        <am-button color="primary" block style="margin-top:16px" @click="doExport">导出并分享</am-button>
      </div>
    </am-popup>

    <am-popup :open="importOpen" placement="bottom" round closable @update:open="v => importOpen = v">
      <div class="sheet-body">
        <div class="sheet-title">导入预览</div>
        <am-notice-bar v-if="importBusy && importProgress" color="info" wrap :closeable="false">{{ importProgress }}</am-notice-bar>
        <div v-if="importPreview" class="muted">
          <div>文件 {{ importFileName }}（{{ importPreview.format }}）</div>
          <div>日期 {{ importPreview.dateFrom || '—' }} 至 {{ importPreview.dateTo || '—' }}</div>
          <div>共识别 {{ importPreview.total }} 条，可导入 {{ importPreview.importable }} 条，重复 {{ importPreview.duplicate }} 条，无法识别 {{ importPreview.unrecognized }} 条</div>
          <div style="margin-top:8px">{{ typeCountText(importPreview.typeCounts) }}</div>
          <div style="margin-top:8px">{{ importPreview.duplicateNote }}</div>
          <div v-if="importPreview.issues.length" style="margin-top:8px">{{ importPreview.issues.slice(0, 8).join('；') }}</div>
        </div>
        <am-notice-bar color="info" wrap :closeable="false" style="margin-top:12px">确认后才会写入当前宝宝档案，重复内容不会覆盖已有记录。</am-notice-bar>
        <div class="title-action-row" style="margin-top:16px">
          <am-button fill="outline" @click="importOpen = false">取消</am-button>
          <am-button color="primary" :loading="importBusy" :disabled="!importPreview?.importable" @click="confirmImport">确认导入</am-button>
        </div>
      </div>
    </am-popup>
</div>
</template>

<style scoped>
.baby-manage-list { margin-top: 4px; }
.baby-manage-row {
  padding: 12px 0;
  border-bottom: 1px solid var(--line, #E4EEE7);
}
.baby-manage-row:last-child { border-bottom: none; }
.baby-manage-main {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.baby-manage-avatar { flex: none; }
.baby-manage-text { flex: 1; min-width: 0; }
.baby-manage-name {
  font-size: 16px;
  font-weight: 650;
  line-height: 1.3;
}
.baby-manage-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin-top: 4px;
  color: var(--muted, #7D8F85);
  font-size: 13px;
  line-height: 1.4;
}
.baby-manage-meta span { white-space: nowrap; }
.baby-manage-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 2px 4px;
  margin-top: 8px;
}
</style>

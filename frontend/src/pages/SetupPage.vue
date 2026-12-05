<script setup lang="ts">
import { computed, ref } from 'vue'
import BabyForm from '../components/BabyForm.vue'
import { applyCloudState, save, saveBaby, state, toast } from '../lib/store'
import type { BabyProfile } from '../lib/types'
import { SmileOutlined } from '@antdv-next/icons'

const mode = ref<'new' | 'sync'>('new')
const modeOptions = [
  { label: '新建档案', value: 'new' },
  { label: '同步已有档案', value: 'sync' },
]

const cloudUrl = ref('https://dav.jianguoyun.com/dav/')
const cloudUsername = ref('')
const cloudAppPassword = ref('')
const cloudBackupPassword = ref('')
const cloudRemoteDir = ref('baby-life-record')
const caregiverName = ref('')
const busy = ref(false)

const heroDesc = computed(() => mode.value === 'sync'
  ? '已有家庭档案时，用坚果云 WebDAV 同步到这台手机。每台设备可以填写自己的称呼。'
  : '第一次打开需要先填写宝宝信息。记录将保存在本机，不会预装演示数据。')

function onSubmit(profile: BabyProfile) {
  saveBaby(profile)
}

/**
 * Same host signals as the storage layer. A plain Vite preview still installs
 * window._wails.invoke as a no-op, so that function only counts when the Wails
 * host has injected window._wails.environment (desktop, wails dev, packaged app).
 */
function hasNativeBridge(): boolean {
  const w = window as any
  if (typeof w?.wails?.invoke === 'function' || typeof w?.wails?.invokeAsync === 'function') return true
  if (w?.webkit?.messageHandlers?.external) return true
  if (typeof w?.chrome?.webview?.postMessage === 'function') return true
  if (typeof w?.babyRemind !== 'undefined') return true
  if (typeof w?.babySmart !== 'undefined') return true
  if (typeof w?._wails?.invoke === 'function' && w?._wails?.environment?.OS) return true
  return false
}

let api: any = null
async function loadApi() {
  if (api) return api
  try {
    const mod = await import('../../bindings/github.com/babylife/record/storageservice.js')
    api = typeof mod.BackupToCloud === 'function' || typeof mod.SyncNow === 'function' ? mod : null
  } catch { api = null }
  return api
}

function persistCaregiver() {
  const name = caregiverName.value.trim()
  if (!name) return
  state.caregiverName = name
  save()
}

async function onSyncExisting() {
  const a = await loadApi()
  if (!hasNativeBridge() || !a?.SaveCloudSettings || !a?.SyncNow) {
    toast('当前是浏览器预览，同步已有档案需要安装包')
    return
  }
  const username = cloudUsername.value.trim()
  const appPassword = cloudAppPassword.value
  const backupPassword = cloudBackupPassword.value
  if (!username) { toast('请填写坚果云账号（邮箱）'); return }
  if (!appPassword) { toast('请填写第三方应用密码'); return }
  if (!backupPassword) { toast('请填写备份加密口令'); return }

  persistCaregiver()
  // Draft is the in-memory archive only. Passwords go to SaveCloudSettings, never into this JSON.
  const localDraft = JSON.stringify(state)
  const url = cloudUrl.value.trim() || 'https://dav.jianguoyun.com/dav/'
  const remoteDir = cloudRemoteDir.value.trim() || 'baby-life-record'

  busy.value = true
  try {
    await a.SaveCloudSettings(url, username, appPassword, backupPassword, remoteDir)
  } catch (e: any) {
    toast(String(e?.message || e || '').trim() || '同步失败')
    busy.value = false
    return
  }
  try {
    const res = await a.SyncNow(localDraft)
    const ok = !!(res?.ok ?? res?.OK)
    const message = String(res?.message ?? res?.Message ?? '').trim()
    if (ok) {
      const stateJson = res?.stateJson || res?.StateJSON || ''
      if (stateJson) applyCloudState(stateJson)
      cloudAppPassword.value = ''
      cloudBackupPassword.value = ''
      toast(message || '同步完成')
    } else {
      toast(message || '同步失败')
    }
  } catch (e: any) {
    toast(String(e?.message || e || '').trim() || '同步失败')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="setup-page">
    <am-nav-bar :back-arrow="false" :bordered="false">首次建档</am-nav-bar>
    <div class="setup-hero">
      <am-avatar :size="64" style="background:#4CAF7D;color:#fff">
        <SmileOutlined />
      </am-avatar>
      <h1 class="setup-title">欢迎使用宝宝生活记录</h1>
      <p class="setup-desc">{{ heroDesc }}</p>
    </div>
    <am-segmented v-model:value="mode" :options="modeOptions" block class="setup-mode" />
    <am-card v-if="mode === 'new'">
      <BabyForm submit-text="完成建档，开始记录" @submit="onSubmit" />
    </am-card>
    <am-card v-else>
      <p class="setup-sync-note">数据加密后再同步。须使用第三方应用密码，不是登录密码。</p>
      <am-form layout="vertical">
        <am-form-item label="WebDAV 地址">
          <am-input v-model:value="cloudUrl" placeholder="https://dav.jianguoyun.com/dav/" />
        </am-form-item>
        <am-form-item label="坚果云账号（邮箱）" required>
          <am-input v-model:value="cloudUsername" placeholder="name@example.com" autocomplete="username" />
        </am-form-item>
        <am-form-item label="第三方应用密码" required>
          <am-input type="password" v-model:value="cloudAppPassword" placeholder="应用密码" autocomplete="new-password" />
        </am-form-item>
        <am-form-item label="备份加密口令" required>
          <am-input type="password" v-model:value="cloudBackupPassword" placeholder="家人需相同口令" autocomplete="new-password" />
        </am-form-item>
        <am-form-item label="远程目录">
          <am-input v-model:value="cloudRemoteDir" placeholder="baby-life-record" />
        </am-form-item>
        <am-form-item label="我的称呼（选填）">
          <am-input v-model:value="caregiverName" placeholder="如妈妈 / 爸爸" :maxlength="12" />
        </am-form-item>
        <am-button color="primary" block size="large" :loading="busy" :disabled="busy" @click="onSyncExisting">同步已有档案，开始记录</am-button>
      </am-form>
    </am-card>
  </div>
</template>

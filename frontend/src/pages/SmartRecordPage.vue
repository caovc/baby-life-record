<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { LeftOutlined } from '@antdv-next/icons'
import { closeSmartRecord } from '../lib/smart'
import { parseSmartText, draftSummary, TYPE_LABELS, type SmartDraft } from '../lib/smartParse'
import { applySmartDrafts, currentBaby, toast } from '../lib/store'
import { UiIcons, iconNode } from '../lib/icons'

const tab = ref<'voice' | 'shot' | 'paste'>('paste')
const text = ref('')
const listening = ref(false)
const ocrBusy = ref(false)
const nativeNote = ref('')
const permNote = ref('')
const drafts = ref<(SmartDraft & { keep: boolean })[]>([])
const saving = ref(false)
const nativeCap = ref({ speech: false, ocr: false, speechOnDevice: false, platform: '' as string, speechMode: '' as string, tryDirect: false })

const tabs = [
  { label: '粘贴', value: 'paste' },
  { label: '语音', value: 'voice' },
  { label: '截图', value: 'shot' },
]

const typeOptions = Object.entries(TYPE_LABELS).filter(([k]) => k !== 'diary' && k !== 'growth' && k !== 'vaccine').map(([value, label]) => ({ label, value }))

function cap() {
  const api = (window as any).babySmart
  if (api && typeof api.capabilities === 'function') {
    try {
      const raw = api.capabilities()
      const c = typeof raw === 'string' ? JSON.parse(raw) : raw
      nativeCap.value = {
        speech: !!c.speech,
        ocr: !!c.ocr,
        speechOnDevice: !!c.speechOnDevice,
        platform: typeof c.platform === 'string' ? c.platform : '',
        speechMode: typeof c.speechMode === 'string' ? c.speechMode : '',
        tryDirect: !!c.tryDirect,
      }
      return
    } catch { /* ignore */ }
  }
  nativeCap.value = { speech: false, ocr: false, speechOnDevice: false, platform: '', speechMode: '', tryDirect: false }
}

const isNative = computed(() => nativeCap.value.speech || nativeCap.value.ocr || !!(window as any).babySmart)

function runParse(src = text.value, defaultDate = '') {
  const list = parseSmartText(src, new Date(), defaultDate)
  drafts.value = list.map(d => ({ ...d, keep: true }))
  if (!list.length) toast('没有解析出记录，请改一下文字再试')
}

async function pasteClipboard() {
  try {
    const t = await navigator.clipboard.readText()
    if (!t) { toast('剪贴板是空的'); return }
    text.value = t
    runParse(t)
  } catch {
    toast('无法读取剪贴板，请手动粘贴到输入框')
  }
}

function onSmartEvent(ev: Event) {
  const d = (ev as CustomEvent).detail || {}
  if (d.type === 'partial' && d.text) text.value = d.text
  if (d.type === 'final' && d.text) {
    text.value = d.text
    listening.value = false
    runParse(d.text)
  }
  if (d.type === 'error') {
    listening.value = false
    permNote.value = d.message || '语音识别失败'
    toast(permNote.value)
  }
  if (d.type === 'ocr') {
    ocrBusy.value = false
    if (d.text) { text.value = d.text; runParse(d.text, d.date || '') }
    else { permNote.value = d.message || '没有识别到文字，可以改一下或手动粘贴'; toast(permNote.value) }
  }
  if (d.type === 'share-text' && d.text) {
    tab.value = 'paste'
    text.value = d.text
    runParse(d.text)
  }
  if (d.type === 'notice' && d.message) {
    permNote.value = d.message
  }
  if (d.type === 'denied') {
    permNote.value = d.message || '权限被拒绝'
    listening.value = false
    ocrBusy.value = false
  }
}

async function startVoice() {
  cap()
  permNote.value = ''
  const api = (window as any).babySmart
  const hasBridge = !!api
  if (!nativeCap.value.speech) {
    if (hasBridge) {
      // Already inside the installed app — do not say "go use the install package".
      nativeNote.value = '暂时无法启动语音输入。请到系统设置里启用「语音识别 / 语音输入」，或改用粘贴、截图。'
    } else {
      nativeNote.value = '当前环境没有系统语音识别。请在已安装的 iPhone 或 Android App 里使用，或先用粘贴解析。'
    }
    toast(nativeNote.value)
    return
  }
  try {
    const raw = api.requestMic ? api.requestMic() : '{"ok":true}'
    const res = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (res && res.ok === false) {
      permNote.value = res.message || '没有麦克风权限。请在系统设置里允许，才能用语音记录。'
      toast(permNote.value)
      return
    }
  } catch { /* start anyway */ }
  if (nativeCap.value.platform === 'ios' && nativeCap.value.speech && !nativeCap.value.speechOnDevice) {
    permNote.value = '当前设备可能不支持离线中文语音，将尝试系统联网识别。转写后的解析仍在本地完成，不会把记录送到我们的云端。'
  } else if (nativeCap.value.platform === 'android' && (nativeCap.value.speechMode === 'system_ui' || nativeCap.value.speechMode === 'try_direct' || nativeCap.value.tryDirect)) {
    permNote.value = '即将打开系统语音输入。转写后的解析仍在本地完成。'
  }
  listening.value = true
  text.value = ''
  try { api.startSpeech() } catch (e: any) {
    listening.value = false
    permNote.value = e?.message || '无法启动语音识别'
    toast(permNote.value)
  }
}

function stopVoice() {
  const api = (window as any).babySmart
  try { api?.stopSpeech?.() } catch { /* ignore */ }
  listening.value = false
  if (text.value.trim()) runParse(text.value)
}

async function onPickImage(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files && input.files[0]
  input.value = ''
  if (!file) return
  permNote.value = ''
  cap()
  if (!nativeCap.value.ocr) {
    if ((window as any).babySmart) {
      nativeNote.value = '当前设备的截图识字不可用。请改用粘贴，或稍后再试。'
    } else {
      nativeNote.value = '当前环境没有系统截图识字。请在已安装的 iPhone（Vision）或 Android（本地 OCR）App 里使用，或先把文字粘贴到这里。'
    }
    toast(nativeNote.value)
    return
  }
  ocrBusy.value = true
  try {
    const buf = new Uint8Array(await file.arrayBuffer())
    let bin = ''
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i])
    const b64 = btoa(bin)
    const api = (window as any).babySmart
    const raw = api.ocrBase64(b64)
    const res = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (res && res.async) return // result via event
    ocrBusy.value = false
    if (res && res.text) { text.value = res.text; runParse(res.text) }
    else { permNote.value = res?.message || '没有识别到文字，可以改一下或手动粘贴'; toast(permNote.value) }
  } catch (e: any) {
    ocrBusy.value = false
    permNote.value = e?.message || '识别失败，请手动粘贴文字'
    toast(permNote.value)
  }
}

function removeDraft(i: number) { drafts.value.splice(i, 1) }

async function confirmSave() {
  const baby = currentBaby()
  if (!baby) { toast('请先创建宝宝档案'); return }
  const keep = drafts.value.filter(d => d.keep)
  if (!keep.length) { toast('请至少保留一条记录'); return }
  saving.value = true
  try {
    const { imported, skipped } = applySmartDrafts(keep)
    if (imported) {
      toast(skipped ? `已保存 ${imported} 条，跳过 ${skipped} 条重复` : `已保存 ${imported} 条记录`)
      closeSmartRecord()
    } else toast(skipped ? '这些记录已经存在，没有重复写入' : '没有可保存的记录')
  } finally { saving.value = false }
}

onMounted(() => {
  cap()
  window.addEventListener('baby-smart', onSmartEvent as EventListener)
  if (!isNative.value) {
    nativeNote.value = '语音和截图识别需要 iPhone / Android 安装包里的系统能力。这里可以先粘贴或输入文字做解析预览。'
  }
})
onUnmounted(() => {
  window.removeEventListener('baby-smart', onSmartEvent as EventListener)
  try { (window as any).babySmart?.stopSpeech?.() } catch { /* ignore */ }
})
</script>

<template>
  <div class="catchup-page smart-page">
    <header class="catchup-bar">
      <am-button fill="none" shape="circle" aria-label="返回" @click="closeSmartRecord()">
        <template #icon><LeftOutlined /></template>
      </am-button>
      <div class="catchup-bar-title">智能记录</div>
      <span class="catchup-bar-spacer" />
    </header>

    <div class="catchup-work">
      <am-segmented v-model:value="tab" :options="tabs" block />

      <am-notice-bar v-if="nativeNote" color="info" wrap :closeable="true" @close="nativeNote = ''">{{ nativeNote }}</am-notice-bar>
      <am-notice-bar v-if="permNote" color="warning" wrap :closeable="true" @close="permNote = ''">{{ permNote }}</am-notice-bar>

      <div v-if="tab === 'paste'" class="smart-pane">
        <p class="catchup-lead">从微信复制消息，或手动粘贴。解析在手机本地完成，不会把记录发到云端。</p>
        <am-textarea v-model:value="text" placeholder="例如：昨天下午三点喂了 150 毫升奶粉" :rows="5" auto-size />
        <div class="title-action-row" style="margin-top:10px">
          <am-button fill="outline" color="primary" @click="pasteClipboard">读取剪贴板</am-button>
          <am-button color="primary" :disabled="!text.trim()" @click="runParse()">解析</am-button>
        </div>
      </div>

      <div v-else-if="tab === 'voice'" class="smart-pane">
        <p class="catchup-lead">优先使用系统语音识别转成中文（iPhone：Speech，可离线则优先本地；Android：系统语音引擎），再走同一套本地解析。部分设备可能需要联网识别，但解析本身不会把记录送到我们的云或第三方大模型。</p>
        <div class="title-action-row">
          <am-button v-if="!listening" color="primary" @click="startVoice">
            <template #icon><component :is="iconNode(UiIcons.smart, 16)" /></template>
            开始说话
          </am-button>
          <am-button v-else color="danger" @click="stopVoice">停止并解析</am-button>
        </div>
        <div v-if="listening" class="muted" style="margin-top:8px">正在听…</div>
        <am-textarea v-model:value="text" placeholder="转写文字会显示在这里，也可以改" :rows="4" style="margin-top:10px" />
        <am-button style="margin-top:10px" color="primary" fill="outline" :disabled="!text.trim()" @click="runParse()">用当前文字解析</am-button>
      </div>

      <div v-else class="smart-pane">
        <p class="catchup-lead">从相册选择微信截图，用系统本地识字（iPhone：Vision；Android：ML Kit 中文）识别文字。看不清时可以改字或改用粘贴。</p>
        <label class="action-cell action-cell-wide">
          <span class="action-ico" style="color:#3E9E6F"><component :is="iconNode(UiIcons.ocr, 22)" /></span>
          <span class="action-label">{{ ocrBusy ? '正在识别…' : '选择截图' }}</span>
          <input type="file" accept="image/*" style="display:none" :disabled="ocrBusy" @change="onPickImage">
        </label>
        <am-textarea v-model:value="text" placeholder="识别结果可以在这里修改" :rows="4" style="margin-top:10px" />
        <am-button style="margin-top:10px" color="primary" fill="outline" :disabled="!text.trim()" @click="runParse()">用当前文字解析</am-button>
      </div>

      <div class="catchup-section-title">预览（{{ drafts.filter(d => d.keep).length }}）</div>
      <p v-if="!drafts.length" class="muted">解析后会在这里列出将要保存的记录，确认后才写入当前宝宝档案。</p>
      <div v-for="(d, i) in drafts" :key="i" class="preview-row">
        <div class="preview-row-main">
          <div class="preview-row-title">{{ draftSummary(d) }}</div>
          <div class="preview-row-actions">
            <am-button size="small" fill="none" color="danger" @click="removeDraft(i)">删除</am-button>
          </div>
        </div>
        <div class="smart-edit-grid">
          <am-input v-model:value="d.date" placeholder="日期" />
          <am-input v-model:value="d.time" placeholder="时间" />
        </div>
        <am-selector
          :value="[d.type]"
          :options="typeOptions"
          :show-check-mark="false"
          @update:value="(v: string[]) => { if (v && v[0]) d.type = v[v.length - 1] }"
        />
        <div v-if="d.type === 'feed' || d.type === 'pump'" class="smart-edit-grid">
          <am-input :value="d.fields.mode || ''" placeholder="方式" @update:value="(v: string) => d.fields.mode = v" />
          <am-input :value="String(d.fields.ml ?? d.fields.minutes ?? '')" placeholder="奶量或分钟" @update:value="(v: string) => { const n = Number(v); if (d.fields.mode === '亲喂') d.fields.minutes = n; else d.fields.ml = n }" />
        </div>
        <am-input v-if="d.type === 'temp'" :value="String(d.fields.celsius ?? '')" placeholder="体温 ℃" @update:value="(v: string) => d.fields.celsius = Number(v)" />
        <div v-if="d.inferred.length" class="muted" style="margin-top:4px">推断字段：{{ d.inferred.join('、') }}（可改）</div>
      </div>
    </div>

    <div class="catchup-footer" style="padding-left:12px;padding-right:12px">
      <am-button fill="outline" @click="closeSmartRecord()">取消</am-button>
      <am-button color="primary" :loading="saving" :disabled="!drafts.length || saving" @click="confirmSave">确认写入</am-button>
    </div>
  </div>
</template>

<style scoped>
.smart-pane { margin: 12px 0 4px; }
.smart-edit-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 8px 0;
}
.preview-row { padding: 10px 0; }
</style>

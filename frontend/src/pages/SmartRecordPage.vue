<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { LeftOutlined } from '@antdv-next/icons'
import { closeSmartRecord } from '../lib/smart'
import { applySmartEvent, type SmartEventDetail } from '../lib/smartVoiceEvent'
import { parseSmartText, draftSummary, TYPE_LABELS, type SmartDraft } from '../lib/smartParse'
import { applySmartDrafts, babyBirth, currentBaby, toast } from '../lib/store'
import { UiIcons, iconNode } from '../lib/icons'
import { todayStr } from '../lib/utils'
import { POOP_ALERT_COLORS } from '../lib/types'

const tab = ref<'voice' | 'shot' | 'paste'>('paste')
const text = ref('')
const listening = ref(false)
const ocrBusy = ref(false)
const nativeNote = ref('')
const permNote = ref('')
const drafts = ref<(SmartDraft & { keep: boolean })[]>([])
const saving = ref(false)
const nativeCap = ref({ speech: false, ocr: false, speechOnDevice: false, platform: '' as string, speechMode: '' as string, tryDirect: false })
const today = computed(() => todayStr())
const minDate = computed(() => babyBirth.value || undefined)
const maxDate = computed(() => today.value)

const tabs = [
  { label: '粘贴', value: 'paste' },
  { label: '语音', value: 'voice' },
  { label: '截图', value: 'shot' },
]

const typeOptions = Object.entries(TYPE_LABELS).filter(([k]) => k !== 'diary' && k !== 'growth' && k !== 'vaccine').map(([value, label]) => ({ label, value }))

const feedModeOptions = [
  { label: '亲喂', value: '亲喂' },
  { label: '瓶喂（母乳/配方奶）', value: '瓶喂' },
  { label: '配方奶', value: '配方奶' },
]
const sideOptions = [
  { label: '左侧', value: '左侧' },
  { label: '右侧', value: '右侧' },
  { label: '双侧', value: '双侧' },
]
const diaperKindOptions = [
  { label: '湿（尿尿）', value: '尿' },
  { label: '脏（便便）', value: '便' },
  { label: '混合', value: '尿+便' },
]
const textureOptions = [
  { label: '正常', value: '正常' },
  { label: '偏软', value: '偏软' },
  { label: '水样', value: '水样' },
  { label: '颗粒', value: '颗粒' },
]
const sceneOptions = [
  { label: '白天小睡', value: '小睡' },
  { label: '夜间睡眠', value: '夜间' },
]
const likeOptions = [
  { label: '爱吃', value: '爱吃' },
  { label: '一般', value: '一般' },
  { label: '拒绝', value: '拒绝' },
]
const foodQuick = [
  { label: '高铁米粉', value: '高铁米粉' },
  { label: '南瓜泥', value: '南瓜泥' },
  { label: '苹果泥', value: '苹果泥' },
  { label: '蛋黄', value: '蛋黄' },
]
const poopColorOptions = [
  { label: '黄', value: '黄' }, { label: '绿', value: '绿' }, { label: '棕', value: '棕' },
  { label: '黑', value: '黑' }, { label: '红', value: '红' }, { label: '白', value: '白' },
]
const poopTextureOptions = [
  { label: '稀水', value: '稀水' }, { label: '糊状', value: '糊状' }, { label: '软', value: '软' },
  { label: '成形', value: '成形' }, { label: '硬', value: '硬' },
]
const amountOptions = [
  { label: '少', value: '少' }, { label: '中', value: '中' }, { label: '多', value: '多' },
]
const siteOptions = [
  { label: '额温', value: '额温' }, { label: '腋温', value: '腋温' },
  { label: '耳温', value: '耳温' }, { label: '肛温', value: '肛温' }, { label: '口温', value: '口温' },
]
const activityOptions = [
  { label: '户外', value: '户外' }, { label: '趴卧', value: '趴卧' },
  { label: '散步', value: '散步' }, { label: '晒太阳', value: '晒太阳' },
]
const sleepActionOptions = [
  { label: '入睡', value: 'start' },
  { label: '醒来', value: 'end' },
]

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
  const d = ((ev as CustomEvent).detail || {}) as SmartEventDetail
  const effect = applySmartEvent(d)
  if (effect.text !== undefined) text.value = effect.text
  if (effect.listening !== undefined) listening.value = effect.listening
  if (effect.ocrBusy !== undefined) ocrBusy.value = effect.ocrBusy
  if (effect.permNote !== undefined) permNote.value = effect.permNote
  if (effect.toast) toast(effect.toast)
  if (effect.tab) tab.value = effect.tab
  if (effect.parseText !== undefined) runParse(effect.parseText, effect.parseDate || '')
}

async function startVoice() {
  cap()
  permNote.value = ''
  const api = (window as any).babySmart
  const hasBridge = !!api
  if (!nativeCap.value.speech) {
    if (hasBridge) {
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

function setField(d: SmartDraft, key: string, v: string[] | string | number | boolean | null | undefined) {
  if (Array.isArray(v)) d.fields[key] = v?.[0] ?? ''
  else d.fields[key] = v
}

function selValue(d: SmartDraft, key: string): string[] {
  const v = d.fields[key]
  return v != null && v !== '' ? [String(v)] : []
}

function setFeedMode(d: SmartDraft, v: string[]) {
  const mode = v?.[v.length - 1]
  if (!mode) return
  d.fields.mode = mode
  if (mode === '亲喂') {
    if (d.fields.ml != null && d.fields.minutes == null) d.fields.minutes = 15
    delete d.fields.ml
  } else {
    if (d.fields.minutes != null && d.fields.ml == null) d.fields.ml = 120
    delete d.fields.minutes
    delete d.fields.side
  }
}

function jumpDraftToday(d: SmartDraft) {
  d.date = today.value
}

function poopAlert(d: SmartDraft) {
  return POOP_ALERT_COLORS.includes(d.fields.color)
}

function tempHigh(d: SmartDraft) {
  return Number(d.fields.celsius) > 37.5
}

async function confirmSave() {
  const baby = currentBaby()
  if (!baby) { toast('请先创建宝宝档案'); return }
  const keep = drafts.value.filter(d => d.keep)
  if (!keep.length) { toast('请至少保留一条记录'); return }
  saving.value = true
  try {
    const { imported, skipped } = applySmartDrafts(keep)
    if (imported) {
      toast(skipped ? `已保存 ${imported} 条，跳过 ${skipped} 条重复，可以继续记录` : `已保存 ${imported} 条，可以继续记录`)
      text.value = ''
      drafts.value = []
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
        <p class="catchup-lead">从微信复制消息，或一次粘贴多条记录。解析在手机本地完成，不会把记录发到云端。</p>
        <am-textarea v-model:value="text" placeholder="一次可粘贴多条，例如：15:26 母乳10分钟，16:00 换尿布" :rows="5" auto-size />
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
        <am-textarea v-model:value="text" placeholder="转写会显示在这里。一句话里的多条记录会一起解析" :rows="4" style="margin-top:10px" />
        <am-button style="margin-top:10px" color="primary" fill="outline" :disabled="!text.trim()" @click="runParse()">用当前文字解析</am-button>
      </div>

      <div v-else class="smart-pane">
        <p class="catchup-lead">从相册选择微信截图，用系统本地识字（iPhone：Vision；Android：ML Kit 中文）识别文字。看不清时可以改字或改用粘贴。</p>
        <label class="action-cell action-cell-wide">
          <span class="action-ico" style="color:#3E9E6F"><component :is="iconNode(UiIcons.ocr, 22)" /></span>
          <span class="action-label">{{ ocrBusy ? '正在识别…' : '选择截图' }}</span>
          <input type="file" accept="image/*" style="display:none" :disabled="ocrBusy" @change="onPickImage">
        </label>
        <am-textarea v-model:value="text" placeholder="识别结果可以修改。多条记录会一起列出来" :rows="4" style="margin-top:10px" />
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

        <div class="smart-dt-row">
          <am-date-picker
            v-model:value="d.date"
            picker="date"
            value-format="YYYY-MM-DD"
            format="YYYY年M月D日"
            :min-date="minDate"
            :max-date="maxDate"
            title="选择日期"
            placeholder="选择日期"
          />
          <am-button
            size="small"
            :fill="d.date === today ? 'solid' : 'outline'"
            color="primary"
            :disabled="d.date === today"
            @click="jumpDraftToday(d)"
          >今天</am-button>
          <am-date-picker
            v-model:value="d.time"
            picker="time"
            value-format="HH:mm"
            format="HH:mm"
            title="选择时间"
            placeholder="选择时间"
          />
        </div>

        <am-selector
          :value="[d.type]"
          :options="typeOptions"
          :show-check-mark="false"
          @update:value="(v: string[]) => { if (v && v[0]) d.type = v[v.length - 1] }"
        />

        <!-- feed -->
        <template v-if="d.type === 'feed'">
          <div class="smart-field-label">喂养方式</div>
          <am-selector
            :value="selValue(d, 'mode')"
            :options="feedModeOptions"
            :show-check-mark="false"
            @update:value="(v: string[]) => setFeedMode(d, v)"
          />
          <template v-if="d.fields.mode === '亲喂'">
            <div class="smart-field-label">侧别</div>
            <am-selector
              :value="selValue(d, 'side')"
              :options="sideOptions"
              :columns="3"
              :show-check-mark="false"
              @update:value="(v: string[]) => setField(d, 'side', v)"
            />
            <div class="smart-field-label">分钟</div>
            <am-input-number
              :value="Number(d.fields.minutes) || 0"
              mode="spinner"
              :min="5"
              :max="60"
              :step="5"
              @update:value="(v: number | null) => d.fields.minutes = v ?? 0"
            />
          </template>
          <template v-else>
            <div class="smart-field-label">奶量（ml）</div>
            <am-input-number
              :value="Number(d.fields.ml) || 0"
              mode="spinner"
              :min="10"
              :max="400"
              :step="10"
              @update:value="(v: number | null) => d.fields.ml = v ?? 0"
            />
          </template>
        </template>

        <!-- pump -->
        <template v-else-if="d.type === 'pump'">
          <div class="smart-field-label">侧别</div>
          <am-selector
            :value="selValue(d, 'side')"
            :options="sideOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'side', v)"
          />
          <div class="smart-field-label">奶量（ml）</div>
          <am-input-number
            :value="Number(d.fields.ml) || 0"
            mode="spinner"
            :min="5"
            :max="400"
            :step="5"
            @update:value="(v: number | null) => d.fields.ml = v ?? 0"
          />
        </template>

        <!-- diaper -->
        <template v-else-if="d.type === 'diaper'">
          <div class="smart-field-label">类型</div>
          <am-selector
            :value="selValue(d, 'kind')"
            :options="diaperKindOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'kind', v)"
          />
          <template v-if="d.fields.kind !== '尿'">
            <div class="smart-field-label">大便性状</div>
            <am-selector
              :value="selValue(d, 'texture')"
              :options="textureOptions"
              :show-check-mark="false"
              @update:value="(v: string[]) => setField(d, 'texture', v)"
            />
          </template>
          <div class="smart-switch-row">
            <span>护臀霜</span>
            <am-switch :checked="!!d.fields.cream" @update:checked="(v: boolean) => d.fields.cream = v" />
          </div>
        </template>

        <!-- sleep -->
        <template v-else-if="d.type === 'sleep'">
          <div class="smart-field-label">动作</div>
          <am-selector
            :value="selValue(d, 'action')"
            :options="sleepActionOptions"
            :columns="2"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'action', v)"
          />
          <div class="smart-field-label">场景</div>
          <am-selector
            :value="selValue(d, 'scene')"
            :options="sceneOptions"
            :columns="2"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'scene', v)"
          />
          <div class="smart-field-label">时长（分钟，可选）</div>
          <am-input-number
            :value="Number(d.fields.minutes) || 0"
            mode="spinner"
            :min="0"
            :max="720"
            :step="5"
            @update:value="(v: number | null) => d.fields.minutes = v ?? 0"
          />
        </template>

        <!-- food -->
        <template v-else-if="d.type === 'food'">
          <div class="smart-field-label">食物</div>
          <am-input :value="d.fields.food || ''" placeholder="今天吃了什么？如：南瓜泥" allow-clear @update:value="(v: string) => d.fields.food = v" />
          <am-selector :options="foodQuick" :show-check-mark="false" @update:value="(v: string[]) => { if (v?.[0]) d.fields.food = v[0] }" />
          <div class="smart-field-label">分量（克）</div>
          <am-input-number
            :value="Number(d.fields.grams) || 0"
            mode="spinner"
            :min="10"
            :max="300"
            :step="10"
            @update:value="(v: number | null) => d.fields.grams = v ?? 0"
          />
          <div class="smart-field-label">接受程度</div>
          <am-selector
            :value="selValue(d, 'like')"
            :options="likeOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'like', v)"
          />
          <div class="smart-switch-row">
            <span>疑似过敏反应</span>
            <am-switch :checked="!!d.fields.allergy" @update:checked="(v: boolean) => d.fields.allergy = v" />
          </div>
        </template>

        <!-- poop -->
        <template v-else-if="d.type === 'poop'">
          <div class="smart-field-label">颜色（可选）</div>
          <am-selector
            :value="selValue(d, 'color')"
            :options="poopColorOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'color', v)"
          />
          <am-notice-bar v-if="poopAlert(d)" color="warning" wrap :closeable="false">
            出现红、黑或白便时，建议观察并必要时咨询医生。这不是诊断。
          </am-notice-bar>
          <div class="smart-field-label">性状</div>
          <am-selector
            :value="selValue(d, 'texture')"
            :options="poopTextureOptions"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'texture', v)"
          />
          <div class="smart-field-label">量</div>
          <am-selector
            :value="selValue(d, 'amount')"
            :options="amountOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'amount', v)"
          />
        </template>

        <!-- spit -->
        <template v-else-if="d.type === 'spit'">
          <div class="smart-field-label">量</div>
          <am-selector
            :value="selValue(d, 'amount')"
            :options="amountOptions"
            :columns="3"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'amount', v)"
          />
        </template>

        <!-- temp -->
        <template v-else-if="d.type === 'temp'">
          <div class="smart-field-label">体温（℃）</div>
          <am-input-number
            :value="Number(d.fields.celsius) || 36.5"
            mode="spinner"
            :min="34"
            :max="42"
            :step="0.1"
            @update:value="(v: number | null) => d.fields.celsius = v ?? 36.5"
          />
          <am-notice-bar v-if="tempHigh(d)" color="error" wrap :closeable="false">
            超过 37.5℃，建议留意精神、进食和液体补充。
          </am-notice-bar>
          <div class="smart-field-label">测量部位</div>
          <am-selector
            :value="selValue(d, 'site')"
            :options="siteOptions"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'site', v)"
          />
        </template>

        <!-- medicine -->
        <template v-else-if="d.type === 'medicine'">
          <div class="smart-field-label">药名</div>
          <am-input :value="d.fields.name || ''" placeholder="例如：布洛芬混悬液" allow-clear @update:value="(v: string) => d.fields.name = v" />
          <div class="smart-field-label">剂量</div>
          <am-input :value="d.fields.dose || ''" placeholder="例如：1.5 ml" allow-clear @update:value="(v: string) => d.fields.dose = v" />
        </template>

        <!-- bath -->
        <template v-else-if="d.type === 'bath'">
          <div class="smart-field-label">时长（分钟）</div>
          <am-input-number
            :value="Number(d.fields.minutes) || 0"
            mode="spinner"
            :min="1"
            :max="60"
            :step="1"
            @update:value="(v: number | null) => d.fields.minutes = v ?? 0"
          />
        </template>

        <!-- activity -->
        <template v-else-if="d.type === 'activity'">
          <div class="smart-field-label">类型</div>
          <am-selector
            :value="selValue(d, 'scene')"
            :options="activityOptions"
            :columns="2"
            :show-check-mark="false"
            @update:value="(v: string[]) => setField(d, 'scene', v)"
          />
          <div class="smart-field-label">时长（分钟）</div>
          <am-input-number
            :value="Number(d.fields.minutes) || 0"
            mode="spinner"
            :min="1"
            :max="180"
            :step="5"
            @update:value="(v: number | null) => d.fields.minutes = v ?? 0"
          />
        </template>

        <am-input
          v-if="d.type !== 'medicine'"
          style="margin-top:8px"
          :value="d.note || ''"
          placeholder="备注（可选）"
          allow-clear
          @update:value="(v: string) => d.note = v"
        />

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
.preview-row { padding: 10px 0; }
.smart-dt-row {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 8px;
  align-items: center;
  margin: 8px 0;
}
.smart-field-label {
  margin: 8px 0 4px;
  font-size: 13px;
  color: var(--am-color-text-secondary, #7D8F85);
}
.smart-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 8px 0;
  font-size: 14px;
}
</style>

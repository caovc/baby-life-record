<script setup lang="ts">
import { computed } from 'vue'
import { todayStr } from '../lib/utils'
import { sheet, sheetOpen, closeSheet, saveSheet, openSheet, babyBirth, savingSheet, currentVaccines, currentSleeping } from '../lib/store'
import { catchupOpen, catchupDateLabel } from '../lib/catchup'
import { META, POOP_ALERT_COLORS } from '../lib/types'
import { Modal } from '@antdv-next/mobile'

const title = computed(() => {
  const ed = !!sheet.editId || !!sheet.draftId
  const k = sheet.kind
  const map: Record<string, string> = {
    catchup: '补记',
    feed: (ed ? '编辑 ' : '') + '喂奶',
    diaper: (ed ? '编辑 ' : '') + '换尿布',
    sleep: ed ? '编辑 睡眠' : (currentSleeping() ? '记录醒来' : '开始睡觉'),
    food: (ed ? '编辑 ' : '') + '辅食',
    diary: (ed ? '编辑 ' : '') + '宝宝日记',
    growth: '身高体重',
    vaccine: '接种记录',
    'vaccine-new': '添加疫苗',
    poop: (ed ? '编辑 ' : '') + '便便',
    spit: (ed ? '编辑 ' : '') + '吐奶',
    temp: (ed ? '编辑 ' : '') + '体温',
    medicine: (ed ? '编辑 ' : '') + '用药',
    bath: (ed ? '编辑 ' : '') + '洗澡',
    pump: (ed ? '编辑 ' : '') + '吸奶',
    activity: (ed ? '编辑 ' : '') + '活动',
  }
  const base = map[k || ''] || ((ed ? '编辑 ' : '记录') + (META[k || '']?.n || ''))
  return catchupOpen.value ? ((sheet.draftId ? '编辑暂存 ' : '补填 ') + (META[k || '']?.n || base.replace(/^编辑 /, ''))) : base
})

const catchupOptions = [
  { label: '喂奶', value: 'feed' },
  { label: '睡眠', value: 'sleep' },
  { label: '便便', value: 'poop' },
  { label: '换尿布', value: 'diaper' },
  { label: '辅食', value: 'food' },
  { label: '吐奶', value: 'spit' },
  { label: '体温', value: 'temp' },
  { label: '用药', value: 'medicine' },
  { label: '洗澡', value: 'bath' },
  { label: '吸奶', value: 'pump' },
  { label: '活动', value: 'activity' },
  { label: '日记', value: 'diary' },
]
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
]
const poopAlert = computed(() => POOP_ALERT_COLORS.includes(sheet.st.color))
const tempHigh = computed(() => Number(sheet.st.celsius) > 37.5)

function sel(key: string) {
  return computed({
    get: () => (sheet.st[key] != null && sheet.st[key] !== '' ? [sheet.st[key]] : []),
    set: (v: string[]) => { sheet.st[key] = v?.[0] ?? '' },
  })
}

const catchupKind = sel('catchupKind')
const feedMode = sel('mode')
const feedSide = sel('side')
const diaperKind = sel('kind')
const texture = sel('texture')
const scene = sel('scene')
const like = sel('like')
const poopColor = sel('color')
const poopTexture = sel('texture')
const amountSel = sel('amount')
const siteSel = sel('site')
const activityScene = sel('scene')
const pumpSide = sel('side')

function onOpenUpdate(v: boolean) {
  if (!v) closeSheet()
  else sheetOpen.value = true
}

function pickCatchup(v: string[]) {
  const kind = v?.[0]
  if (!kind) return
  const { date, time } = sheet.st
  openSheet(kind)
  if (date) sheet.st.date = date
  if (time) sheet.st.time = time
}

const minDate = computed(() => babyBirth.value || undefined)
const maxDate = computed(() => todayStr())
const showDateTime = computed(() => sheet.kind && sheet.kind !== 'catchup' && sheet.kind !== 'vaccine' && sheet.kind !== 'vaccine-new')
const showDate = computed(() => showDateTime.value && !catchupOpen.value)
const showTime = computed(() => !!showDateTime.value)

const saveLabel = computed(() => {
  if (catchupOpen.value) return sheet.draftId ? '更新暂存' : '加入暂存'
  if (sheet.editId) return '保存修改'
  const k = sheet.kind
  if (k === 'feed') return '记录喂奶'
  if (k === 'diaper') return '记录换尿布'
  if (k === 'sleep') return currentSleeping() ? '记录醒来' : '开始睡觉'
  if (k === 'food') return '记录辅食'
  if (k === 'diary') return '保存日记'
  if (k === 'growth') return '更新成长档案'
  if (k === 'vaccine' || k === 'vaccine-new') return sheet.st.status === 'done' ? '保存接种记录' : '保存疫苗'
  if (k === 'poop') return '记录便便'
  if (k === 'spit') return '记录吐奶'
  if (k === 'temp') return '记录体温'
  if (k === 'medicine') return '记录用药'
  if (k === 'bath') return '记录洗澡'
  if (k === 'pump') return '记录吸奶'
  if (k === 'activity') return '记录活动'
  return '保存'
})

async function onSave() {
  if (sheet.kind === 'poop' && poopAlert.value) {
    await Modal.alert({
      title: '温馨提示',
      content: '便便颜色为红、黑或白时，建议观察宝宝精神与进食，必要时咨询医生。这不是诊断，仅供参考。',
      okText: '知道了',
    })
  }
  saveSheet()
}

const currentVaccine = computed(() => {
  const list = currentVaccines()
  const i = sheet.st.vi
  return list?.[i] || list?.find(v => v.s === 'due')
})
</script>

<template>
  <am-popup
    :open="sheetOpen"
    placement="bottom"
    round
    closable
    :safe-area="true"
    :destroy-on-hidden="true"
    @update:open="onOpenUpdate"
  >
    <div class="sheet-body">
      <div class="sheet-title">{{ title }}</div>

      <am-form layout="vertical">
        <template v-if="sheet.kind === 'catchup'">
          <am-form-item label="补记类型" required>
            <am-selector :options="catchupOptions" :show-check-mark="false" @update:value="pickCatchup" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'feed'">
          <am-form-item label="喂养方式">
            <am-selector v-model:value="feedMode" :options="feedModeOptions" :show-check-mark="false" />
          </am-form-item>
          <am-form-item v-if="sheet.st.mode === '亲喂'" label="侧别">
            <am-selector v-model:value="feedSide" :options="sideOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item v-if="sheet.st.mode === '亲喂'" label="分钟">
            <am-input-number v-model:value="sheet.st.minutes" mode="spinner" :min="5" :max="60" :step="5" />
          </am-form-item>
          <am-form-item v-if="sheet.st.mode !== '亲喂'" label="奶量（ml）">
            <am-input-number v-model:value="sheet.st.ml" mode="spinner" :min="10" :max="400" :step="10" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'diaper'">
          <am-form-item label="类型">
            <am-selector v-model:value="diaperKind" :options="diaperKindOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item v-if="sheet.st.kind !== '尿'" label="大便性状">
            <am-selector v-model:value="texture" :options="textureOptions" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="护臀霜">
            <am-switch v-model:checked="sheet.st.cream" />
          </am-form-item>
          <am-form-item label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="如：有一点红屁屁" allow-clear />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'sleep'">
          <am-form-item label="场景">
            <am-selector v-model:value="scene" :options="sceneOptions" :columns="2" :show-check-mark="false" />
          </am-form-item>
          <am-form-item v-if="catchupOpen" label="结束时间（可选）">
            <am-date-picker
              v-model:value="sheet.st.endTime"
              picker="time"
              value-format="HH:mm"
              format="HH:mm"
              title="选择醒来时间"
              placeholder="可不填，只记入睡"
            />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'food'">
          <am-form-item label="食物" required>
            <am-input v-model:value="sheet.st.food" placeholder="今天吃了什么？如：南瓜泥" allow-clear />
          </am-form-item>
          <am-form-item>
            <am-selector :options="foodQuick" :show-check-mark="false" @update:value="v => { if (v?.[0]) sheet.st.food = v[0] }" />
          </am-form-item>
          <am-form-item label="分量（克）">
            <am-input-number v-model:value="sheet.st.grams" mode="spinner" :min="10" :max="300" :step="10" />
          </am-form-item>
          <am-form-item label="接受程度">
            <am-selector v-model:value="like" :options="likeOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="疑似过敏反应">
            <am-switch v-model:checked="sheet.st.allergy" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'poop'">
          <am-form-item label="颜色（可选）">
            <am-selector v-model:value="poopColor" :options="poopColorOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-notice-bar v-if="poopAlert" color="warning" wrap :closeable="false">
            出现红、黑或白便时，建议观察并必要时咨询医生。这不是诊断。
          </am-notice-bar>
          <am-form-item label="性状">
            <am-selector v-model:value="poopTexture" :options="poopTextureOptions" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="量">
            <am-selector v-model:value="amountSel" :options="amountOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="同时换尿布">
            <am-switch v-model:checked="sheet.st.alsoDiaper" />
          </am-form-item>
          <am-form-item label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="可选" allow-clear />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'spit'">
          <am-form-item label="量">
            <am-selector v-model:value="amountSel" :options="amountOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="可选" allow-clear />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'temp'">
          <am-form-item label="体温（℃）">
            <am-input-number v-model:value="sheet.st.celsius" mode="spinner" :min="34" :max="42" :step="0.1" />
          </am-form-item>
          <am-notice-bar v-if="tempHigh" color="error" wrap :closeable="false">
            超过 37.5℃，建议留意精神、进食和液体补充。
          </am-notice-bar>
          <am-form-item label="测量部位">
            <am-selector v-model:value="siteSel" :options="siteOptions" :show-check-mark="false" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'medicine'">
          <am-form-item label="药名" required>
            <am-input v-model:value="sheet.st.name" placeholder="例如：布洛芬混悬液" allow-clear />
          </am-form-item>
          <am-form-item label="剂量">
            <am-input v-model:value="sheet.st.dose" placeholder="例如：1.5 ml" allow-clear />
          </am-form-item>
          <am-form-item label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="可选" allow-clear />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'bath'">
          <am-form-item label="时长（分钟）">
            <am-input-number v-model:value="sheet.st.minutes" mode="spinner" :min="1" :max="60" :step="1" />
          </am-form-item>
          <am-form-item label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="可选" allow-clear />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'pump'">
          <am-form-item label="侧别">
            <am-selector v-model:value="pumpSide" :options="sideOptions" :columns="3" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="奶量（ml）">
            <am-input-number v-model:value="sheet.st.ml" mode="spinner" :min="5" :max="400" :step="5" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'activity'">
          <am-form-item label="类型">
            <am-selector v-model:value="activityScene" :options="activityOptions" :columns="2" :show-check-mark="false" />
          </am-form-item>
          <am-form-item label="时长（分钟）">
            <am-input-number v-model:value="sheet.st.minutes" mode="spinner" :min="1" :max="180" :step="5" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'diary'">
          <am-form-item label="日记">
            <am-textarea v-model:value="sheet.st.text" placeholder="今天的心情、趣事、第一次…" :rows="4" :maxlength="500" show-count />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'growth'">
          <am-form-item label="身高（cm）">
            <am-input-number v-model:value="sheet.st.h" mode="spinner" :min="30" :max="130" :step="0.5" />
          </am-form-item>
          <am-form-item label="体重（kg）">
            <am-input-number v-model:value="sheet.st.w" mode="spinner" :min="2" :max="25" :step="0.1" />
          </am-form-item>
          <am-form-item label="头围（cm）">
            <am-input-number v-model:value="sheet.st.hc" mode="spinner" :min="25" :max="60" :step="0.5" />
          </am-form-item>
        </template>

        <template v-else-if="sheet.kind === 'vaccine' || sheet.kind === 'vaccine-new'">
          <am-form-item v-if="sheet.kind === 'vaccine-new' || sheet.st.custom" label="疫苗名称" required>
            <am-input v-model:value="sheet.st.name" placeholder="例如：新冠疫苗、流感疫苗" allow-clear />
          </am-form-item>
          <am-form-item v-else-if="currentVaccine" label="接种疫苗">
            <div>{{ currentVaccine.n }}</div>
            <am-tag v-if="currentVaccine.custom" color="primary" fill="soft">自定义</am-tag>
          </am-form-item>
          <am-form-item v-if="sheet.kind === 'vaccine-new' || sheet.st.custom" label="厂家 / 种类">
            <am-input v-model:value="sheet.st.maker" placeholder="可选" allow-clear />
          </am-form-item>
          <am-form-item v-if="sheet.kind === 'vaccine-new' || sheet.st.custom" label="剂次">
            <am-input v-model:value="sheet.st.dose" placeholder="如：第1剂，可选" allow-clear />
          </am-form-item>
          <am-form-item label="接种状态">
            <am-segmented
              :value="sheet.st.status === 'done' ? 'done' : 'pending'"
              :options="[{ label: '未接种', value: 'pending' }, { label: '已接种', value: 'done' }]"
              block
              @update:value="(v: string | number) => sheet.st.status = String(v)"
            />
          </am-form-item>
          <am-form-item label="计划接种日期">
            <am-date-picker
              v-model:value="sheet.st.planDate"
              picker="date"
              value-format="YYYY-MM-DD"
              format="YYYY年M月D日"
              :min-date="minDate"
              title="计划接种日期"
              placeholder="未接种时用于提醒，可选"
            />
          </am-form-item>
          <am-form-item v-if="sheet.st.status === 'done'" label="实际接种日期" required>
            <am-date-picker
              v-model:value="sheet.st.date"
              picker="date"
              value-format="YYYY-MM-DD"
              format="YYYY年M月D日"
              :min-date="minDate"
              :max-date="maxDate"
              title="实际接种日期"
              placeholder="不能是未来"
            />
          </am-form-item>
          <am-form-item v-if="sheet.kind === 'vaccine-new' || sheet.st.custom" label="备注">
            <am-input v-model:value="sheet.st.note" placeholder="可选" allow-clear />
          </am-form-item>
        </template>

        <am-form-item v-if="catchupOpen && sheet.kind && sheet.kind !== 'catchup'" :label="'记在 ' + catchupDateLabel">
          <div class="muted">这一批都记在同一天，只需选择具体时间。</div>
        </am-form-item>
        <template v-if="showDateTime">
          <am-form-item v-if="showDate" label="日期">
            <am-date-picker
              v-model:value="sheet.st.date"
              picker="date"
              value-format="YYYY-MM-DD"
              format="YYYY年M月D日"
              :min-date="minDate"
              :max-date="maxDate"
              title="选择日期"
              placeholder="选择日期"
            />
          </am-form-item>
          <am-form-item v-if="sheet.kind !== 'growth' && sheet.kind !== 'vaccine' && sheet.kind !== 'diary'" :label="catchupOpen ? '开始时间' : '时间'">
            <am-date-picker
              v-model:value="sheet.st.time"
              picker="time"
              value-format="HH:mm"
              format="HH:mm"
              title="选择时间"
              placeholder="选择时间"
            />
          </am-form-item>
          <am-form-item v-else-if="sheet.kind === 'diary'" label="时间">
            <am-date-picker
              v-model:value="sheet.st.time"
              picker="time"
              value-format="HH:mm"
              format="HH:mm"
              title="选择时间"
              placeholder="选择时间"
            />
          </am-form-item>
        </template>
      </am-form>

      <am-button v-if="sheet.kind && sheet.kind !== 'catchup'" color="primary" block size="large" :loading="savingSheet" :disabled="savingSheet" @click="onSave()">
        {{ saveLabel }}
      </am-button>
    </div>
  </am-popup>
</template>

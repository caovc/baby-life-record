<script setup lang="ts">
import { computed, nextTick, ref, watch, onMounted } from 'vue'
import { CalendarOutlined, LeftOutlined, RightOutlined } from '@antdv-next/icons'
import dayjs, { type Dayjs } from 'dayjs'
import {
  state, recsOf, openEdit, EDITABLE, suspectedPairs, suspectedDupIdSet,
  mergeDuplicatePair, ignoreDuplicatePair,
  babyBirth,
} from '../lib/store'
import { dateLabel, dayOffsetFromToday, offStr, todayStr } from '../lib/utils'
import { openCatchup } from '../lib/catchup'
import { fitListHeight, useRemainingHeight } from '../lib/virtList'
import RecordVirtList from '../components/RecordVirtList.vue'

const filters = [
  { label: '全部', value: '全部' },
  { label: '喂养', value: 'feed' },
  { label: '睡眠', value: 'sleep' },
  { label: '尿布', value: 'diaper' },
  { label: '便便', value: 'poop' },
  { label: '辅食', value: 'food' },
  { label: '其他', value: '其他' },
]

const filterValue = computed({
  get: () => [state.tlFilter],
  set: (v: string[]) => { state.tlFilter = v[0] || '全部' },
})

const dayStr = computed(() => offStr(state.tlDay))
const label = computed(() => dateLabel(dayStr.value) + (dayStr.value === todayStr() ? ' 今天' : ''))
const calOpen = ref(false)
const today = computed(() => todayStr())
const minDate = computed(() => babyBirth.value || undefined)

function disabledDate(d: Dayjs) {
  if (d.isAfter(dayjs(today.value), 'day')) return true
  if (minDate.value && d.isBefore(dayjs(minDate.value), 'day')) return true
  return false
}

function jumpToDate(v: any) {
  const ds = String(Array.isArray(v) ? v[0] : (v || ''))
  if (!ds || ds > todayStr()) return
  state.tlDay = Math.min(0, dayOffsetFromToday(ds))
  calOpen.value = false
}

/** Jump the timeline to the device-local today and close the date picker. */
function jumpToToday() {
  if (state.tlDay === 0) return
  state.tlDay = 0
  calOpen.value = false
}

const isToday = computed(() => dayStr.value === today.value)
const list = computed(() => {
  const rs = recsOf(dayStr.value).slice().sort((a, b) => a.time.localeCompare(b.time))
  if (state.tlFilter === '全部') return rs
  if (state.tlFilter === 'feed') return rs.filter(r => r.type === 'feed' || r.type === 'pump')
  if (state.tlFilter === '其他') {
    const main = new Set(['feed', 'sleep', 'diaper', 'poop', 'food', 'pump'])
    return rs.filter(r => !main.has(r.type))
  }
  return rs.filter(r => r.type === state.tlFilter)
})

const ITEM_H = 72
const itemH = ref(ITEM_H)
const listWrap = ref<HTMLElement | null>(null)
const { height: listRoom, measure: measureList } = useRemainingHeight(listWrap)
const listPx = computed(() => fitListHeight(list.value.length, listRoom.value, itemH.value))

function syncItemHeight() {
  const row = listWrap.value?.querySelector('.am-virtual-list-item') as HTMLElement | null
  if (!row) return
  const h = Math.round(row.getBoundingClientRect().height)
  if (h >= 48 && h !== itemH.value) itemH.value = h
}

onMounted(() => {
  measureList()
  nextTick(() => requestAnimationFrame(syncItemHeight))
})
watch(() => list.value.length, () => nextTick(syncItemHeight))

const pairs = computed(() => suspectedPairs())
const pairSet = computed(() => suspectedDupIdSet())
const dayPairCount = computed(() => {
  const day = dayStr.value
  const dateOf = new Map(state.records.filter(r => !r.deleted).map(r => [r.id, r.date]))
  return pairs.value.filter(p => dateOf.get(p.a) === day).length
})
watch(dayPairCount, () => { nextTick(measureList) })
const handling = ref<{ a: string; b: string } | null>(null)

function prev() { state.tlDay -= 1 }
function next() { if (state.tlDay < 0) state.tlDay += 1 }
function onItem(r: any) {
  if (EDITABLE.includes(r.type) || r.type === 'growth' || r.type === 'vaccine') openEdit(r.id)
}
function openDup(p: { a: string; b: string }) { handling.value = p }

async function doMerge() {
  if (!handling.value) return
  const bRec = state.records.find(r => r.id === handling.value!.b)
  const aRec = state.records.find(r => r.id === handling.value!.a)
  if (!aRec || !bRec) return
  const keep = (aRec.createdAt || '') <= (bRec.createdAt || '') ? aRec.id : bRec.id
  const drop = keep === aRec.id ? bRec.id : aRec.id
  mergeDuplicatePair(keep, drop)
  handling.value = null
}

function doIgnore() {
  if (!handling.value) return
  ignoreDuplicatePair(handling.value.a, handling.value.b)
  handling.value = null
}
</script>

<template>
  <div class="page timeline-page">
    <div class="day-nav">
      <am-button fill="none" shape="circle" aria-label="前一天" @click="prev"><template #icon><LeftOutlined /></template></am-button>
      <button type="button" class="day-title" aria-label="选择日期" @click="calOpen = true">
        <span class="day-title-text">{{ label }}</span>
        <CalendarOutlined class="day-cal-ico" />
      </button>
      <am-button size="small" fill="outline" color="primary" @click="openCatchup(dayStr)">补填</am-button>
      <am-button fill="none" shape="circle" aria-label="后一天" :disabled="state.tlDay >= 0" @click="next"><template #icon><RightOutlined /></template></am-button>
    </div>

    <am-calendar
      :open="calOpen"
      poppable
      value-format="YYYY-MM-DD"
      selection-mode="single"
      :min-date="minDate"
      :max-date="today"
      :disabled-date="disabledDate"
      :show-confirm="true"
      ok-text="查看这一天"
      :week-starts-on="1"
      :value="dayStr"
      @update:open="(v: boolean) => calOpen = v"
      @confirm="jumpToDate"
    >
      <template #title>
        <span>选择日期</span>
      </template>
      <template #footer="{ confirm, disabled }">
        <div class="tl-cal-footer">
          <am-button
            size="large"
            :fill="isToday ? 'solid' : 'outline'"
            color="primary"
            :disabled="isToday"
            aria-label="回到今天"
            @click="jumpToToday"
          >回到今天</am-button>
          <am-button
            size="large"
            color="primary"
            :disabled="disabled"
            @click="confirm()"
          >查看这一天</am-button>
        </div>
      </template>
    </am-calendar>

    <am-selector v-model:value="filterValue" :options="filters" :show-check-mark="false" />

    <am-notice-bar v-if="dayPairCount" color="warning" wrap :closeable="false">
      <strong>{{ dateLabel(dayStr) }}</strong>
      有 {{ dayPairCount }} 组疑似重复，点带「疑似重复」标签的记录可处理
    </am-notice-bar>

    <div ref="listWrap" class="timeline-virt">
      <RecordVirtList
        :data="list"
        :height="listPx"
        :item-height="itemH"
        show-caregiver
        show-dup
        :dup-ids="pairSet"
        empty-text="这一天还没有记录"
        @item-click="pairSet.has($event.id) ? openDup(pairs.find(p => p.a===$event.id || p.b===$event.id)!) : onItem($event)"
      />
    </div>

    <am-popup :open="!!handling" placement="bottom" round closable @update:open="v => !v && (handling=null)">
      <div style="padding:16px 16px 24px">
        <div class="sheet-title">处理疑似重复</div>
        <div class="muted" style="margin-bottom:12px">不同照顾者在 5 分钟内记了内容相同的记录。可合并为一条，或都保留并不再提示。</div>
        <am-space direction="vertical" block :style="{ width: '100%' }">
          <am-button color="primary" block fill="solid" @click="doMerge">合并为一条</am-button>
          <am-button block fill="outline" @click="doIgnore">都保留</am-button>
        </am-space>
      </div>
    </am-popup>
  </div>
</template>

<style scoped>
.tl-cal-footer {
  display: flex;
  align-items: stretch;
  gap: 10px;
  width: 100%;
}
.tl-cal-footer :deep(.am-button) {
  flex: 1;
}
</style>

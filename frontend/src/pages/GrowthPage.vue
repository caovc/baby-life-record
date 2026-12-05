<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import type { SwipeActionItem } from '@antdv-next/mobile'
import { openSheet, pctOf, babyBirth, babyAge, currentVaccines, currentGrowth, aliveRecords, recTitle, markVaccine, unmarkVaccine, openVaccineForm, hideVaccine, deleteCustomVaccine } from '../lib/store'
import { monthFloat, formatDateSlash, joinParts } from '../lib/utils'
import { growthLineOption, growthPointsFrom } from '../lib/chartOptions'
const MintChart = defineAsyncComponent(() => import('../components/MintChart.vue'))
import { visibleVaccines, vaccineKey as vKey, actualDateOf, plannedDateOf } from '../lib/vaccines'
import { Modal } from '@antdv-next/mobile'
import { TypeIcons, iconNode } from '../lib/icons'
import RecordVirtList from '../components/RecordVirtList.vue'
import { registerSwipeReveal, registerSwipeClose } from '../lib/swipeGroup'
import { openRecordEditor } from '../lib/store'
import { virtHeight } from '../lib/virtList'

const growth = computed(() => currentGrowth())
const points = computed(() => growth.value.points || [])
const growthSeries = computed(() => growthPointsFrom(growthRecords.value, babyBirth.value, points.value))
const growKind = ref<'h' | 'w' | 'hc'>('w')
const growKindOptions = [
  { label: '体重', value: 'w' },
  { label: '身高', value: 'h' },
  { label: '头围', value: 'hc' },
]
const growOpt = computed(() => growthLineOption(growKind.value, growthSeries.value[growKind.value], growKind.value === 'w'))
const growEmpty = computed(() => !growthSeries.value[growKind.value].length)
const ageM = computed(() => monthFloat(babyBirth.value))
const vaccines = computed(() => currentVaccines())
const dueCount = computed(() => vaccines.value.filter(v => v.s === 'due' && !v.hidden && !v.deleted).length)
const vFilter = ref<'all' | 'pending' | 'done'>('all')
const vFilterOptions = [
  { label: '全部', value: 'all' },
  { label: '未接种', value: 'pending' },
  { label: '已接种', value: 'done' },
]
const vaccineRows = computed(() => visibleVaccines(vaccines.value, vFilter.value))
const vaccineListH = computed(() => virtHeight(Math.max(vaccineRows.value.length, 1), 96, 480))

const growthRecords = computed(() =>
  aliveRecords().filter(r => r.type === 'growth').slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
)
const hasGrowth = computed(() => points.value.length > 0 || growth.value.h || growth.value.w || growth.value.hc || growthRecords.value.length > 0)
const growthListH = computed(() => virtHeight(growthRecords.value.length, 72, 360))
function vaccineKey(v: { n: string; m?: string; d?: string }, i: number) {
  return `${v.n}|${v.m || ''}|${v.d || ''}|${i}`
}

const STATUS: Record<string, { text: string; color: string }> = {
  done: { text: '已完成', color: 'success' },
  due: { text: '待接种', color: 'warning' },
  future: { text: '未到时间', color: 'default' },
}
const MILESTONES = [
  { ageM: 3, t: '能稳定抬头' }, { ageM: 4, t: '开始翻身' }, { ageM: 6, t: '能坐稳' },
  { ageM: 8, t: '会爬' }, { ageM: 10, t: '扶站' }, { ageM: 12, t: '扶走或独走' },
]
function msStatus(age: number) {
  if (ageM.value >= age) return { text: '已到参考月龄', color: 'success' }
  if (ageM.value + 1 >= age) return { text: '即将到月龄', color: 'warning' }
  return { text: '尚未到月龄', color: 'default' }
}

const vSwipeRefs = ref<Record<number, any>>({})
function setVRef(i: number, el: any) {
  if (el) vSwipeRefs.value[i] = el
  else delete vSwipeRefs.value[i]
}

function vaccineLeft(): SwipeActionItem[] {
  return [{ key: 'edit-date', text: '编辑', color: 'primary' }]
}
function vaccineRight(item: { s: string; custom?: boolean }): SwipeActionItem[] {
  const acts: SwipeActionItem[] = []
  if (item.s === 'done') acts.push({ key: 'unmark', text: '撤销接种', color: 'warning' })
  else acts.push({ key: 'mark', text: '标记已接种', color: 'primary' })
  if (item.custom) acts.push({ key: 'delete', text: '删除', color: 'danger' })
  else acts.push({ key: 'hide', text: '忽略', color: 'default' })
  return acts
}

function onVReveal(i: number) {
  registerSwipeReveal(vSwipeRefs.value[i])
}
function onVClose(i: number) {
  registerSwipeClose(vSwipeRefs.value[i])
}
async function onVAction(action: SwipeActionItem, item: any) {
  const key = vKey(item)
  if (action.key === 'edit-date') openVaccineForm(key)
  else if (action.key === 'mark') markVaccine(key)
  else if (action.key === 'unmark') unmarkVaccine(key)
  else if (action.key === 'hide') hideVaccine(key)
  else if (action.key === 'delete') {
    const ok = await Modal.confirmAsync({
      title: '删除这剂自定义疫苗？',
      content: item.n,
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
    })
    if (ok) deleteCustomVaccine(key)
  }
}
function onVaccineClick(item: any) {
  openVaccineForm(vKey(item))
}
function vaccineDesc(item: any) {
  const plan = plannedDateOf(item)
  const actual = actualDateOf(item)
  const bits: string[] = []
  if (item.s === 'done' && actual) bits.push('实际\u00A0' + formatDateSlash(actual))
  if (plan) bits.push('计划\u00A0' + formatDateSlash(plan))
  else if (item.m) bits.push(item.m)
  if (item.maker) bits.push(item.maker)
  return joinParts(...bits)
}

</script>

<template>
  <div class="page">
    <am-card title="身体数据">
      <template #extra>
        <am-button size="small" color="primary" fill="none" @click="openSheet('growth')">记一笔</am-button>
      </template>
      <template v-if="hasGrowth">
        <am-list>
          <am-list-item title="身高" :extra="growth.h ? growth.h + ' cm' : '暂未录入'" :description="growth.h ? ('约高于 ' + pctOf(growth.h) + '% 同月龄参考') : ''" />
          <am-list-item title="体重" :extra="growth.w ? growth.w + ' kg' : '暂未录入'" :description="growth.w ? ('约高于 ' + pctOf(growth.w) + '% 同月龄参考') : ''" />
          <am-list-item title="头围" :extra="growth.hc ? growth.hc + ' cm' : '暂未录入'" />
        </am-list>
        <am-segmented v-model:value="growKind" :options="growKindOptions" block style="margin: 8px 0" />
        <MintChart :option="growOpt" :empty="growEmpty" :empty-text="(growKind === 'w' ? '体重' : growKind === 'h' ? '身高' : '头围') + '还没有曲线数据'" height="220px" />
        <div class="muted">当前月龄 {{ babyAge }}。体重图中的浅色带为同月龄参考范围（P3–P97），仅供参考。</div>
      </template>
      <am-empty v-else description="还没有身高体重记录" />
    </am-card>

    <am-card v-if="growthRecords.length" title="成长记录">
      <RecordVirtList
        :data="growthRecords"
        :height="growthListH"
        :item-height="72"
        empty-text="还没有成长记录"
        @item-click="openRecordEditor($event.id)"
      />
    </am-card>

    <am-notice-bar v-if="dueCount" color="warning" wrap :closeable="false">
      有 {{ dueCount }} 剂疫苗已到或接近接种时间，可按计划接种后在此标记
    </am-notice-bar>

    <am-card title="疫苗计划">
      <template #extra>
        <am-button size="small" color="primary" fill="none" @click="openVaccineForm(null, true)">添加疫苗</am-button>
      </template>
      <am-segmented v-model:value="vFilter" :options="vFilterOptions" block style="margin-bottom:8px" />
      <am-empty v-if="!vaccineRows.length" :description="vaccines.length ? '这一组暂时没有疫苗' : '建档并填写出生日期后，会按国家免疫规划生成疫苗计划'" />
      <am-list
        v-else
        class="record-virt-list"
        :data-source="vaccineRows"
        virtual
        :height="vaccineListH"
        :item-height="96"
        :row-key="(v: any) => vKey(v)"
      >
        <template #renderItem="{ item, index }">
          <am-swipe-action
            :key="vKey(item)"
            :ref="(el: any) => setVRef(index, el)"
            :left-actions="vaccineLeft()"
            :right-actions="vaccineRight(item)"
            :close-on-action="true"
            :close-on-touch-outside="true"
            @action="(a: SwipeActionItem) => onVAction(a, item)"
            @actions-reveal="onVReveal(index)"
            @close="onVClose(index)"
          >
            <am-list-item
              :title="item.n"
              :description="vaccineDesc(item)" class="vax-item"
              clickable
              arrow
              @click="onVaccineClick(item)"
            >
              <template #extra>
                <div style="display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end">
                  <am-tag v-if="item.custom" color="primary" fill="soft">自定义</am-tag>
                  <am-tag :color="(STATUS[item.s] || STATUS.future).color" fill="soft">{{ item.s === 'done' ? '已接种' : (item.s === 'due' ? '未接种' : '未到时间') }}</am-tag>
                </div>
              </template>
            </am-list-item>
          </am-swipe-action>
        </template>
      </am-list>
    </am-card>

    <am-card title="发育参考">
      <div class="muted" style="margin-bottom:8px">仅作月龄参考，不代替发育评估。</div>
      <am-list>
        <am-list-item v-for="m in MILESTONES" :key="m.t" :title="m.t" :description="'约 ' + m.ageM + ' 个月'">
          <template #extra>
            <am-tag :color="msStatus(m.ageM).color" fill="soft">{{ msStatus(m.ageM).text }}</am-tag>
          </template>
        </am-list-item>
      </am-list>
    </am-card>
  </div>
</template>

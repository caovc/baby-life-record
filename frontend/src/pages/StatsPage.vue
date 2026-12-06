<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { LeftOutlined, RightOutlined } from '@antdv-next/icons'
import { state, lastOf } from '../lib/store'
import { durHM, todayStr } from '../lib/utils'
import { agoFrom } from '../lib/utils'
import {
  daysForRange, formatAgo, normalizeStatView, rangeLabels, summarizeRange,
} from '../lib/summary'
import { sleepBlocks } from '../lib/charts'
import { sleepBarSVG } from '../lib/charts'
import { hasSeriesData, feedTrendOption, sleepTrendOption, diaperPoopTrendOption } from '../lib/chartOptions'
import { dayFromChartIndex, gotoTimelineDay } from '../lib/nav'
const MintChart = defineAsyncComponent(() => import('../components/MintChart.vue'))

const views = [
  { label: '今天', value: 'today' },
  { label: '近7天', value: 'week' },
  { label: '近30天', value: 'month' },
  { label: '按月', value: 'cal' },
]

const viewValue = computed({
  get: () => normalizeStatView(state.statView),
  set: (v: string | number) => { state.statView = normalizeStatView(String(v)) },
})

const calMonth = ref(todayStr().slice(0, 7))
watch(viewValue, (v) => { if (v === 'cal' && !calMonth.value) calMonth.value = todayStr().slice(0, 7) })

function shiftMonth(delta: number) {
  const [y, m] = calMonth.value.split('-').map(Number)
  const dt = new Date(y, m - 1 + delta, 1)
  const next = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`
  const todayM = todayStr().slice(0, 7)
  if (next > todayM) return
  calMonth.value = next
}

const days = computed(() => daysForRange(viewValue.value, calMonth.value))
const labels = computed(() => rangeLabels(days.value, viewValue.value))
const sum = computed(() => summarizeRange(days.value, labels.value))
const isToday = computed(() => viewValue.value === 'today')
const showTrends = computed(() => viewValue.value !== 'today' && sum.value.hasAny)

const feedOpt = computed(() => feedTrendOption(sum.value.labels, sum.value.feedMlSeries, sum.value.feedCountSeries))
const sleepOpt = computed(() => sleepTrendOption(sum.value.labels, sum.value.sleepHSeries))
const nappyOpt = computed(() => diaperPoopTrendOption(sum.value.labels, sum.value.diaperSeries, sum.value.poopSeries))
const feedEmpty = computed(() => !hasSeriesData(sum.value.feedMlSeries, sum.value.feedCountSeries))
const sleepEmpty = computed(() => !hasSeriesData(sum.value.sleepHSeries))
const nappyEmpty = computed(() => !hasSeriesData(sum.value.diaperSeries, sum.value.poopSeries))

const todaySleepSvg = computed(() => sleepBarSVG(sleepBlocks(todayStr())))
const todaySleepHas = computed(() => sleepBlocks(todayStr()).length > 0)

const lastTemp = computed(() => sum.value.lastTemp || lastOf('temp'))
const rangeTitle = computed(() => {
  if (viewValue.value === 'today') return '今天'
  if (viewValue.value === 'week') return '近 7 天'
  if (viewValue.value === 'month') return '近 30 天'
  const [y, m] = calMonth.value.split('-')
  return `${y}年${Number(m)}月`
})

function na(ok: boolean, text: string) {
  return ok ? text : '暂无'
}

function onDayClick(dataIndex: number) {
  const ds = dayFromChartIndex(days.value, dataIndex)
  if (!ds) return
  gotoTimelineDay(ds, (off) => { state.tlDay = off })
}
</script>

<template>
  <div class="page">
    <am-segmented v-model:value="viewValue" :options="views" block />

    <div v-if="viewValue === 'cal'" class="day-nav" style="margin-top:4px">
      <am-button fill="none" shape="circle" @click="shiftMonth(-1)">
        <template #icon><LeftOutlined /></template>
      </am-button>
      <div class="day-title">{{ rangeTitle }}</div>
      <am-button fill="none" shape="circle" :disabled="calMonth >= todayStr().slice(0, 7)" @click="shiftMonth(1)">
        <template #icon><RightOutlined /></template>
      </am-button>
    </div>

    <am-empty v-if="!sum.hasAny" description="这个时间范围还没有记录，先去记几笔吧" />

    <template v-else>
      <am-card v-if="showTrends" title="每日喂养量 / 次数">
        <MintChart :option="feedOpt" :empty="feedEmpty" empty-text="这段时间没有喂养记录" height="220px" @day-click="onDayClick" />
        <div class="muted">合计 {{ na(!!sum.feedMl, sum.feedMl + ' ml') }} {{ na(!!sum.feedCount, sum.feedCount + ' 次') }}{{ sum.feedQin ? ' 亲喂 ' + durHM(sum.feedQin) : '' }} · 点柱或折线可查看当天记录</div>
      </am-card>

      <am-card v-if="showTrends" title="每日睡眠时长">
        <MintChart :option="sleepOpt" :empty="sleepEmpty" empty-text="这段时间没有完整睡眠记录" height="200px" @day-click="onDayClick" />
        <div class="muted">合计 {{ na(!!sum.sleepMin, durHM(sum.sleepMin)) }} · 点柱可查看当天记录</div>
      </am-card>

      <am-card v-if="showTrends" title="每日尿布 + 便便次数">
        <MintChart :option="nappyOpt" :empty="nappyEmpty" empty-text="这段时间没有尿布或便便记录" height="200px" @day-click="onDayClick" />
        <div class="muted">点柱可查看当天记录</div>
      </am-card>

      <am-card v-if="isToday" title="今日睡眠时段">
        <div v-if="todaySleepHas" class="chart-svg" v-html="todaySleepSvg" />
        <am-empty v-else description="今天还没有完整的睡眠时段" />
      </am-card>

      <am-card :title="rangeTitle + '汇总'">
        <am-list>
          <am-list-item
            title="喂养"
            :extra="na(!!(sum.feedCount || sum.feedMl || sum.feedQin), [sum.feedCount ? sum.feedCount + ' 次' : '', sum.feedMl ? sum.feedMl + ' ml' : '', sum.feedQin ? '亲喂 ' + durHM(sum.feedQin) : ''].filter(Boolean).join(' '))"
            :description="(sum.feedAvgIntervalMin != null ? '平均间隔 ' + durHM(sum.feedAvgIntervalMin) : '间隔不足两次') + ' 最近 ' + formatAgo(sum.lastFeed)"
          />
          <am-list-item
            title="睡眠"
            :extra="na(!!sum.sleepMin, durHM(sum.sleepMin) + (sum.sleepCount ? ' ' + sum.sleepCount + ' 段' : '') + (sum.sleepOngoing ? ' 含进行中' : ''))"
            :description="sum.sleepLongestMin ? ('最长一段 ' + durHM(sum.sleepLongestMin)) : '暂无完整睡眠时段'"
          />
          <am-list-item
            title="尿布"
            :extra="na(!!sum.diaperCount, sum.diaperCount + ' 次')"
            :description="sum.diaperCount ? ('湿 ' + sum.diaperWet + ' 脏 ' + sum.diaperDirty + ' 混合 ' + sum.diaperMixed) : '暂无'"
          />
          <am-list-item
            title="便便"
            :extra="na(!!sum.poopCount, sum.poopCount + ' 次')"
            :description="sum.lastPoop ? ('距上次 ' + agoFrom(sum.lastPoop.date, sum.lastPoop.time)) : '还没有便便记录'"
          />
          <am-list-item
            v-if="sum.poopColors.length || sum.poopTextures.length"
            title="便便分布"
            :description="[sum.poopColors.map(x => x.k + ' ' + x.n).join(' '), sum.poopTextures.map(x => x.k + ' ' + x.n).join(' ')].filter(Boolean).join('  /  ')"
          />
          <am-list-item
            title="体温"
            :extra="lastTemp ? (lastTemp.celsius + '℃' + (lastTemp.site ? ' ' + lastTemp.site : '')) : '暂无'"
            :description="lastTemp ? (lastTemp.date + ' ' + lastTemp.time + (Number(lastTemp.celsius) >= 37.5 ? ' 偏高' : '')) : ''"
          />
          <am-list-item title="辅食" :extra="na(!!sum.foodCount, sum.foodCount + ' 次' + (sum.foodGrams ? ' ' + sum.foodGrams + ' g' : ''))" />
          <am-list-item title="吸奶" :extra="na(!!sum.pumpCount, sum.pumpCount + ' 次' + (sum.pumpMl ? ' ' + sum.pumpMl + ' ml' : ''))" />
          <am-list-item title="吐奶" :extra="na(!!sum.spitCount, sum.spitCount + ' 次')" />
          <am-list-item title="用药" :extra="na(!!sum.medicineCount, sum.medicineCount + ' 次')" />
          <am-list-item title="洗澡" :extra="na(!!sum.bathCount, sum.bathCount + ' 次' + (sum.bathMin ? ' ' + durHM(sum.bathMin) : ''))" />
          <am-list-item title="户外 / 趴卧" :extra="na(!!sum.activityCount, sum.activityCount + ' 次' + (sum.activityMin ? ' ' + durHM(sum.activityMin) : ''))" />
        </am-list>
        <am-notice-bar v-if="sum.highTemps.length" color="warning" wrap :closeable="false">
          这段时间有 {{ sum.highTemps.length }} 次体温 ≥ 37.5℃，请结合精神与进食观察，必要时咨询医生。
        </am-notice-bar>
      </am-card>
    </template>
  </div>
</template>

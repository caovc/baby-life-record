<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import {
  state, todayStats, recTitle, openSheet, openEdit, homeSinceText, dueVaccine,
  babyName, babyAge, babyInitial, babyColor, recsOf, currentSleeping, currentBaby,
  activeBabies, switchBaby, suspectedDupDates, currentVaccines,
  babyAvatarSrc, ensureAvatarURL,
} from '../lib/store'
import { openCatchup } from '../lib/catchup'
import { displayName, displayInitial } from '../lib/types'
import { EDITABLE, QUICK_ACTIONS, MORE_ACTIONS } from '../lib/types'
import { dateLabel, dayOffsetFromToday, durHM, todayStr } from '../lib/utils'
import RecordVirtList from '../components/RecordVirtList.vue'
import ActionGrid from '../components/ActionGrid.vue'

const emit = defineEmits<{ goto: [page: string] }>()
const switchOpen = ref(false)

const stats = computed(() => todayStats())
const recent = computed(() => recsOf(todayStr()).slice().sort((a, b) => b.time.localeCompare(a.time)).slice(0, 30))
const hasToday = computed(() => recsOf(todayStr()).length > 0)
const sleeping = computed(() => currentSleeping())
const due = computed(() => dueVaccine.value)
const dupDates = computed(() => suspectedDupDates())
function goDup(ds: string) {
  state.tlDay = Math.min(0, dayOffsetFromToday(ds))
  emit('goto', 'timeline')
}
const sinceText = computed(() => homeSinceText())
const babies = computed(() => activeBabies())

const moreOpen = ref(false)
const actions = QUICK_ACTIONS
const moreActions = MORE_ACTIONS

function onAction(kind: string) {
  if (kind === 'more') { moreOpen.value = true; return }
  moreOpen.value = false
  if (kind === 'catchup') { openCatchup(); return }
  openSheet(kind)
}

function milkText() {
  const s = stats.value
  if (!s.feeds.length && !s.qin) return '今日暂无喂养'
  const parts: string[] = []
  if (s.ml) parts.push(`${s.ml} ml`)
  if (s.qin) parts.push(`亲喂 ${s.qin} 分钟`)
  return parts.join(' ')
}

function onRecentClick(r: { id: string; type: string }) {
  if (EDITABLE.includes(r.type as any) || r.type === 'growth' || r.type === 'vaccine') openEdit(r.id)
}

function onSwitch(id: string) {
  switchBaby(id)
  switchOpen.value = false
}

onMounted(() => {
  void ensureAvatarURL(currentBaby()?.avatarHash)
  for (const b of activeBabies()) void ensureAvatarURL(b.avatarHash)
})
watch(babies, (list) => { for (const b of list) void ensureAvatarURL(b.avatarHash) })
</script>

<template>
  <div class="page">
    <am-card @click="switchOpen = true" style="cursor:pointer">
      <div class="home-head">
        <am-avatar :size="48" :src="babyAvatarSrc(currentBaby()) || undefined" :style="{ background: babyColor, color: '#fff', fontWeight: 700 }">{{ babyInitial }}</am-avatar>
        <div class="home-head-text">
          <div class="home-name">{{ babyName }} <span class="muted" style="font-size:12px;font-weight:400">切换 ›</span></div>
          <am-tag color="success" fill="soft">{{ babyAge }}</am-tag>
        </div>
      </div>
    </am-card>

    <am-notice-bar
      v-if="dupDates.length === 1"
      class="dup-notice"
      color="warning"
      wrap
      :closeable="false"
      @click="goDup(dupDates[0].date)"
    >
      <strong>{{ dupDates[0].date === todayStr() ? '今天' : dateLabel(dupDates[0].date) }}</strong>
      有 {{ dupDates[0].count }} 组疑似重复，点此查看
    </am-notice-bar>
    <am-notice-bar v-else-if="dupDates.length" color="warning" wrap :closeable="false">
      疑似重复：
      <button
        v-for="d in dupDates"
        :key="d.date"
        type="button"
        class="dup-date-link"
        @click="goDup(d.date)"
      >{{ d.date === todayStr() ? '今天' : dateLabel(d.date) }}（{{ d.count }}组）</button>
    </am-notice-bar>

    <am-notice-bar v-if="sleeping" color="info" wrap :closeable="false" @click="openSheet('sleep')">
      宝宝正在睡觉 从 {{ sleeping.start }} 开始
    </am-notice-bar>

    <am-notice-bar
      v-if="due"
      color="warning"
      wrap
      :closeable="false"
      @click="openSheet('vaccine', Math.max(0, currentVaccines().findIndex(v => v.s === 'due')))"
    >
      疫苗提醒：{{ due.n }} 建议在 {{ due.d }} 接种
    </am-notice-bar>

    <div class="muted">{{ sinceText }}</div>

    <ActionGrid :items="actions" @pick="onAction" />

    <am-card title="今日概览">
      <template #extra>
        <am-button size="small" fill="none" color="primary" @click="state.statView = 'today'; emit('goto', 'stats')">详情</am-button>
      </template>
      <template v-if="hasToday">
        <am-list>
          <am-list-item title="喂养" :extra="milkText()" />
          <am-list-item title="睡眠" :extra="stats.sleepMin ? durHM(stats.sleepMin) : '暂无'" />
          <am-list-item title="尿布" :extra="stats.diapers.length ? (stats.diapers.length + ' 次') : '暂无'" />
          <am-list-item title="便便" :extra="stats.poops.length ? (stats.poops.length + ' 次') : '暂无'" />
          <am-list-item title="辅食" :extra="stats.foods ? (stats.foods + ' 次') : '暂无'" />
        </am-list>
      </template>
      <am-empty v-else description="今天还没有记录，点上方按钮记一笔" />
    </am-card>

    <am-card title="今日记录">
      <template #extra>
        <am-button size="small" fill="none" color="primary" @click="emit('goto', 'timeline')">全部</am-button>
      </template>
            <RecordVirtList
        :data="recent"
        :item-height="72"
        :max-height="320"
        show-caregiver
        empty-text="暂无记录"
        @item-click="onRecentClick"
      />
    </am-card>

    <am-popup :open="moreOpen" placement="bottom" round closable @update:open="v => moreOpen = v">
      <div style="padding:16px 16px 24px">
        <div class="sheet-title">更多记录</div>
        <ActionGrid :items="moreActions" @pick="onAction" />
      </div>
    </am-popup>

    <am-popup :open="switchOpen" placement="bottom" round closable @update:open="v => switchOpen = v">
      <div style="padding:16px">
        <div class="sheet-title">切换宝宝</div>
        <am-list>
          <am-list-item
            v-for="b in babies"
            :key="b.id"
            :title="displayName(b)"
            :description="(b.nickname ? '姓名 ' + b.name + ' ' : '') + b.birth + ' ' + b.gender"
            :clickable="true"
            @click="onSwitch(b.id)"
          >
            <template #prefix>
              <am-avatar :size="36" :src="babyAvatarSrc(b) || undefined" :style="{ background: b.avatarColor || '#4CAF7D', color: '#fff' }">{{ displayInitial(b) }}</am-avatar>
            </template>
            <template #extra>
              <am-tag v-if="b.id === currentBaby()?.id" color="success" fill="soft">当前</am-tag>
            </template>
          </am-list-item>
        </am-list>
        <am-button block color="primary" fill="outline" style="margin-top:12px" @click="emit('goto', 'me'); switchOpen=false">管理宝宝</am-button>
      </div>
    </am-popup>
  </div>
</template>

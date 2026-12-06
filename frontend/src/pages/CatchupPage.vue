<script setup lang="ts">
import { computed, ref } from 'vue'
import dayjs, { type Dayjs } from 'dayjs'
import { LeftOutlined } from '@antdv-next/icons'
import { Modal } from '@antdv-next/mobile'
import type { SwipeActionItem } from '@antdv-next/mobile'
import {
  babyBirth, currentBaby, openSheet, openCatchupDraft, removeCatchupDraft,
  clearCatchupDrafts, submitCatchupDrafts,
} from '../lib/store'
import {
  catchupDate, catchupDateLabel, catchupDrafts, catchupHasIntraDup, catchupPicking,
  catchupSubmitting, changeCatchupDate, closeCatchup, confirmCatchupDate,
  draftCountFor, yesterdayStr,
} from '../lib/catchup'
import { todayStr } from '../lib/utils'
import { META } from '../lib/types'
import { TypeIcons, iconNode } from '../lib/icons'
import ActionGrid from '../components/ActionGrid.vue'
import { virtHeight } from '../lib/virtList'
import { registerSwipeReveal, registerSwipeClose, closeOpenSwipe } from '../lib/swipeGroup'

const GRID_ACTIONS = [
  { kind: 'feed', label: '喂奶' },
  { kind: 'poop', label: '便便' },
  { kind: 'diaper', label: '换尿布' },
  { kind: 'sleep', label: '睡眠' },
  { kind: 'food', label: '辅食' },
  { kind: 'temp', label: '体温' },
  { kind: 'medicine', label: '用药' },
  { kind: 'spit', label: '吐奶' },
  { kind: 'bath', label: '洗澡' },
  { kind: 'pump', label: '吸奶' },
  { kind: 'activity', label: '活动' },
  { kind: 'diary', label: '日记' },
]

const picked = ref(catchupDate.value || yesterdayStr())
const dateOpen = ref(false)
const babyId = computed(() => currentBaby()?.id || '')
const today = computed(() => todayStr())
const minDate = computed(() => babyBirth.value || undefined)
const isToday = computed(() => catchupDate.value === today.value)
const pending = computed(() =>
  [...catchupDrafts.value].sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id))
)
const listH = computed(() => virtHeight(pending.value.length, 72, 360))

function fmtDay(day: { date: Dayjs; isToday: boolean; topInfo?: string; bottomInfo?: string }) {
  if (day.isToday) day.topInfo = '今天'
  else if (day.date.format('YYYY-MM-DD') === yesterdayStr()) day.topInfo = '昨天'
  const id = babyId.value
  if (id) {
    const n = draftCountFor(id, day.date.format('YYYY-MM-DD'))
    if (n) day.bottomInfo = `${n}条`
  }
  return day
}

function disabledDate(d: Dayjs) {
  if (d.isAfter(dayjs(today.value), 'day')) return true
  if (minDate.value && d.isBefore(dayjs(minDate.value), 'day')) return true
  return false
}

function startCatchup() {
  const id = babyId.value
  if (!id) return
  const d = String(picked.value || yesterdayStr())
  if (d > today.value) { return }
  confirmCatchupDate(id, d)
}

function onChangeDate(v: string | null) {
  const id = babyId.value
  if (!id || !v) return
  changeCatchupDate(id, String(v))
  dateOpen.value = false
}

function addKind(kind: string) {
  closeOpenSwipe()
  openSheet(kind)
}

const draftSwipe = ref<Record<string, { close: () => void } | null>>({})
function setDraftRef(id: string, el: any) {
  if (el) draftSwipe.value[id] = el
  else delete draftSwipe.value[id]
}
function onDraftReveal(id: string) {
  registerSwipeReveal(draftSwipe.value[id])
}
function onDraftClose(id: string) {
  registerSwipeClose(draftSwipe.value[id])
}

const draftLeft: SwipeActionItem[] = []
const draftRight: SwipeActionItem[] = [
  { key: 'edit', text: '编辑', color: 'primary' },
  { key: 'delete', text: '删除', color: 'danger' },
]

async function onDraftAction(action: SwipeActionItem, id: string) {
  if (action.key === 'edit') openCatchupDraft(id)
  if (action.key === 'delete') {
    const ok = await Modal.confirmAsync({
      title: '从暂存里删掉？',
      content: '这条还没有写入记录，删除后可以重新添加。',
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
    })
    if (ok) removeCatchupDraft(id)
  }
}

async function onClear() {
  if (!pending.value.length) return
  const ok = await Modal.confirmAsync({
    title: '清空这一天的草稿？',
    content: `将删除 ${pending.value.length} 条未提交的暂存，不会影响已保存的记录。`,
    okText: '清空草稿',
    cancelText: '取消',
    okType: 'danger',
  })
  if (ok) clearCatchupDrafts()
}

async function onSubmit() {
  if (!pending.value.length || catchupSubmitting.value) return
  if (catchupHasIntraDup.value) {
    const ok = await Modal.confirmAsync({
      title: '有完全相同的暂存',
      content: '列表里标了「内容相同」的条目，时间和内容都一样。可以先删掉或改掉再保存，也可以仍全部保存。',
      okText: '仍全部保存',
      cancelText: '先去处理',
    })
    if (!ok) return
  }
  await submitCatchupDrafts()
}

function onBack() {
  closeCatchup()
}

function jumpPickToday() {
  picked.value = today.value
}

function jumpWorkToday() {
  const id = babyId.value
  if (!id) return
  changeCatchupDate(id, today.value)
  dateOpen.value = false
}
</script>

<template>
  <div class="catchup-page">
    <header class="catchup-bar">
      <am-button fill="none" shape="circle" aria-label="返回" @click="onBack">
        <template #icon><LeftOutlined /></template>
      </am-button>
      <div class="catchup-bar-title">补填</div>
      <span class="catchup-bar-spacer" />
    </header>

    <div v-if="catchupPicking" class="catchup-pick">
      <p class="catchup-lead">先选要补填的一天，之后添加的记录都先记在这一天，确认后再一并保存。</p>
      <div class="catchup-today-row">
        <am-button
          size="small"
          :fill="picked === today ? 'solid' : 'outline'"
          color="primary"
          :disabled="picked === today"
          @click="jumpPickToday"
        >回到今天</am-button>
        <span class="muted">今天 {{ today }}</span>
      </div>
      <am-calendar
        v-model:value="picked"
        value-format="YYYY-MM-DD"
        selection-mode="single"
        :poppable="false"
        :min-date="minDate"
        :max-date="today"
        :disabled-date="disabledDate"
        :show-confirm="true"
        ok-text="开始补填"
        :week-starts-on="1"
        title="选择要补填的日期"
        :formatter="fmtDay"
        @confirm="startCatchup"
      />
    </div>

    <div v-else class="catchup-work">
      <div class="catchup-date-row">
        <div class="catchup-date-label">正在补填</div>
        <div class="catchup-date-main">
          <div class="catchup-date-value">{{ catchupDateLabel }}</div>
          <div class="catchup-date-actions">
            <am-button class="catchup-date-btn" size="small" fill="outline" color="primary" @click="dateOpen = true">更换日期</am-button>
            <am-button
              v-if="!isToday"
              class="catchup-date-btn"
              size="small"
              fill="solid"
              color="primary"
              @click="jumpWorkToday"
            >回到今天</am-button>
          </div>
        </div>
      </div>

      <am-notice-bar v-if="isToday" color="info" wrap :closeable="false">
        正在补填今天。和首页「现在记」不同：这里会先暂存，点全部保存后才写入记录。
      </am-notice-bar>
      <am-notice-bar v-else color="info" wrap :closeable="false">
        新加的记录都会记在{{ catchupDateLabel }}，只需选择具体时间。
      </am-notice-bar>

      <div class="catchup-section-title">添加记录</div>
      <ActionGrid :items="GRID_ACTIONS" @pick="addKind" />
      <button type="button" class="action-cell action-cell-wide" @click="addKind('growth')">
        <span class="action-ico" style="color:#3E9E6F">
          <component :is="iconNode(TypeIcons.growth, 22)" />
        </span>
        <span class="action-label">身高体重</span>
      </button>

      <div class="catchup-section-title">待提交（{{ pending.length }}）</div>
      <am-notice-bar v-if="catchupHasIntraDup" color="warning" wrap :closeable="false">
        有暂存条目时间和内容完全相同，已在列表中标出，提交前请先处理或确认保留。
      </am-notice-bar>

      <am-list
        v-if="pending.length"
        class="record-virt-list"
        :data-source="pending"
        virtual
        :height="listH"
        :item-height="72"
        row-key="id"
      >
        <template #renderItem="{ item }">
          <am-swipe-action
            :key="item.id"
            :ref="(el: any) => setDraftRef(item.id, el)"
            :left-actions="draftLeft"
            :right-actions="draftRight"
            :close-on-action="true"
            :close-on-touch-outside="true"
            @action="(a: SwipeActionItem) => onDraftAction(a, item.id)"
            @actions-reveal="onDraftReveal(item.id)"
            @close="onDraftClose(item.id)"
          >
            <am-list-item
              :prefix="iconNode(TypeIcons[item.type] || TypeIcons.feed, 18)"
              :title="item.summary"
              :description="item.time + ' ' + (META[item.type]?.n || item.type) + (item.error ? ' ' + item.error : '')"
              clickable
              arrow
              @click="openCatchupDraft(item.id)"
            >
              <template #extra>
                <am-tag v-if="item.intraDup" color="warning" fill="soft">内容相同</am-tag>
                <am-tag v-if="item.error" color="danger" fill="soft">失败</am-tag>
              </template>
            </am-list-item>
          </am-swipe-action>
        </template>
      </am-list>
      <am-empty v-else description="还没有暂存，点上面的类型添加一条" />
    </div>

    <div class="catchup-footer" style="padding-left:12px;padding-right:12px">
      <am-button block fill="outline" :disabled="!pending.length" @click="onClear">清空草稿</am-button>
      <am-button block color="primary" :loading="catchupSubmitting" :disabled="!pending.length || catchupSubmitting" @click="onSubmit">
        全部保存{{ pending.length ? '（' + pending.length + '）' : '' }}
      </am-button>
    </div>

    <am-calendar
      :open="dateOpen"
      poppable
      value-format="YYYY-MM-DD"
      selection-mode="single"
      :min-date="minDate"
      :max-date="today"
      :disabled-date="disabledDate"
      :show-confirm="true"
      ok-text="换到这一天"
      :week-starts-on="1"
      title="更换补填日期"
      :formatter="fmtDay"
      :value="catchupDate"
      @update:open="(v: boolean) => dateOpen = v"
      @confirm="(v: any) => onChangeDate(v ? String(Array.isArray(v) ? v[0] : v) : null)"
    />
  </div>
</template>

<style scoped>
.catchup-today-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 10px;
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { SwipeActionItem } from '@antdv-next/mobile'
import { Modal } from '@antdv-next/mobile'
import type { RecordItem } from '../lib/types'
import { EDITABLE, META } from '../lib/types'
import { TypeIcons, iconNode } from '../lib/icons'
import { recTitle, openRecordEditor, deleteRecordWithUndo, repeatOrPrefill, suspectedPairs } from '../lib/store'
import { registerSwipeReveal, registerSwipeClose } from '../lib/swipeGroup'
import { canQuickRepeat, canPrefillRepeat, canSwipeEdit } from '../lib/swipeActions'

const props = defineProps<{
  record: RecordItem
  clickable?: boolean
  showCaregiver?: boolean
  showDup?: boolean
}>()

const emit = defineEmits<{
  itemClick: [record: RecordItem]
}>()

const swipeRef = ref<{ show: (side?: 'left' | 'right') => void; close: () => void } | null>(null)

watch(() => props.record.id, () => {
  swipeRef.value?.close()
})

const pairSet = computed(() => {
  if (!props.showDup) return new Set<string>()
  const s = new Set<string>()
  for (const p of suspectedPairs()) { s.add(p.a); s.add(p.b) }
  return s
})

const leftActions = computed<SwipeActionItem[]>(() => {
  const r = props.record
  if (canQuickRepeat(r) || canPrefillRepeat(r)) {
    return [{ key: 'repeat', text: '再记一条', color: 'primary' }]
  }
  return []
})

const rightActions = computed<SwipeActionItem[]>(() => {
  const acts: SwipeActionItem[] = []
  if (canSwipeEdit(props.record)) {
    acts.push({ key: 'edit', text: '编辑', color: 'primary' })
  }
  acts.push({ key: 'delete', text: '删除', color: 'danger' })
  return acts
})

function onReveal() {
  registerSwipeReveal(swipeRef.value)
}

function onClose() {
  registerSwipeClose(swipeRef.value)
}

async function onAction(action: SwipeActionItem) {
  const r = props.record
  if (action.key === 'edit') {
    openRecordEditor(r.id)
    return
  }
  if (action.key === 'repeat') {
    repeatOrPrefill(r.id)
    return
  }
  if (action.key === 'delete') {
    const ok = await Modal.confirmAsync({
      title: '删除这条记录？',
      content: recTitle(r),
      okText: '删除',
      cancelText: '取消',
      okType: 'danger',
    })
    if (ok) deleteRecordWithUndo(r.id)
  }
}

function onItemClick() {
  emit('itemClick', props.record)
}
</script>

<template>
  <am-swipe-action
    ref="swipeRef"
    :left-actions="leftActions"
    :right-actions="rightActions"
    :close-on-action="true"
    :close-on-touch-outside="true"
    @action="onAction"
    @actions-reveal="onReveal"
    @close="onClose"
  >
    <am-list-item
      :prefix="iconNode(TypeIcons[record.type] || TypeIcons.feed, 18)"
      :title="recTitle(record)"
      :description="record.time + ' ' + (META[record.type]?.n || record.type) + (showCaregiver && record.caregiverName ? ' ' + record.caregiverName : '')"
      :clickable="clickable !== false"
      :arrow="clickable !== false && (EDITABLE.includes(record.type) || canSwipeEdit(record))"
      @click="onItemClick"
    >
      <template #extra>
        <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;justify-content:flex-end">
          <am-tag v-if="showCaregiver && record.caregiverName" color="primary" fill="soft">{{ record.caregiverName }}</am-tag>
          <am-tag v-if="showDup && pairSet.has(record.id)" color="warning" fill="soft">疑似重复</am-tag>
          <slot name="extra" />
        </div>
      </template>
    </am-list-item>
  </am-swipe-action>
</template>

<script setup lang="ts">
import type { RecordItem } from '../lib/types'
import RecordSwipeItem from './RecordSwipeItem.vue'
import { virtHeight } from '../lib/virtList'

const props = withDefaults(defineProps<{
  data: RecordItem[]
  height?: number | string
  itemHeight?: number
  maxHeight?: number
  clickable?: boolean
  showCaregiver?: boolean
  showDup?: boolean
  dupIds?: Set<string>
  emptyText?: string
}>(), {
  itemHeight: 72,
  maxHeight: 420,
  clickable: true,
  emptyText: '还没有记录',
})

const emit = defineEmits<{ itemClick: [record: RecordItem] }>()

const listHeight = () =>
  props.height ?? virtHeight(props.data.length, props.itemHeight, props.maxHeight)
</script>

<template>
  <am-list
    v-if="data.length"
    class="record-virt-list"
    :data-source="data"
    virtual
    :height="listHeight()"
    :item-height="itemHeight"
    row-key="id"
  >
    <template #renderItem="{ item }">
      <RecordSwipeItem
        :key="item.id"
        :record="item"
        :clickable="clickable"
        :show-caregiver="showCaregiver"
        :show-dup="showDup"
        :dup-ids="dupIds"
        @item-click="emit('itemClick', $event)"
      />
    </template>
  </am-list>
  <am-empty v-else :description="emptyText" />
</template>

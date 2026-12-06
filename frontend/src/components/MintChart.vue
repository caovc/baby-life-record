<script setup lang="ts">
import VChart from 'vue-echarts'
import 'vue-echarts/style.css'
import '../lib/echarts-setup'

defineProps<{
  option: Record<string, any>
  height?: string
  empty?: boolean
  emptyText?: string
}>()

const emit = defineEmits<{
  dayClick: [dataIndex: number]
}>()

function onChartClick(params: any) {
  if (!params || params.componentType !== 'series') return
  if (typeof params.dataIndex !== 'number') return
  // Ignore empty / null points (days with no data).
  if (params.value == null || params.value === '') return
  emit('dayClick', params.dataIndex)
}
</script>

<template>
  <am-empty v-if="empty" :description="emptyText || '暂无数据'" />
  <v-chart
    v-else
    class="mint-chart"
    :style="{ height: height || '220px', width: '100%' }"
    :option="option"
    :autoresize="{ throttle: 80 }"
    @click="onChartClick"
  />
</template>

<style scoped>
.mint-chart { min-width: 0; }
</style>

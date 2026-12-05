<script setup lang="ts">
import { META } from '../lib/types'
import { TypeIcons, iconNode } from '../lib/icons'

defineProps<{
  items: { kind: string; label: string }[]
}>()

const emit = defineEmits<{ pick: [kind: string] }>()
</script>

<template>
  <div class="action-grid">
    <button
      v-for="a in items"
      :key="a.kind"
      type="button"
      class="action-cell"
      @click="emit('pick', a.kind)"
    >
      <span class="action-ico" :style="{ color: META[a.kind]?.c || 'var(--primary)' }">
        <component :is="iconNode(TypeIcons[a.kind] || TypeIcons.more, 22)" />
      </span>
      <span class="action-label">{{ a.label }}</span>
    </button>
  </div>
</template>

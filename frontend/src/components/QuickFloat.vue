<script setup lang="ts">
import { ref, watch } from 'vue'
import { CloseOutlined, PlusOutlined } from '@antdv-next/icons'
import { TypeIcons } from '../lib/icons'
import { openSheet, quickRecordDefault, state } from '../lib/store'
import { openCatchup } from '../lib/catchup'
import { openSmartRecord } from '../lib/smart'
import { offStr } from '../lib/utils'

const props = defineProps<{ visible: boolean }>()

const open = ref(false)
watch(() => props.visible, (v) => { if (!v) open.value = false })

/** High-frequency actions: one-tap defaults vs open a prefilled sheet. */
const actions = [
  { kind: 'feed', label: '喂奶', quick: false },
  { kind: 'poop', label: '便便', quick: true },
  { kind: 'diaper', label: '换尿布', quick: true },
  { kind: 'sleep', label: '睡眠', quick: false },
  { kind: 'food', label: '辅食', quick: false },
  { kind: 'temp', label: '体温', quick: false },
  { kind: 'medicine', label: '用药', quick: false },
  { kind: 'smart', label: '智能', quick: false },
  { kind: 'catchup', label: '补填', quick: false },
] as const

function onPick(a: (typeof actions)[number]) {
  open.value = false
  if (a.kind === 'smart') openSmartRecord()
  else if (a.kind === 'catchup') openCatchup(offStr(state.tlDay))
  else if (a.quick) quickRecordDefault(a.kind)
  else openSheet(a.kind)
}
</script>

<template>
  <div v-if="visible" class="quick-fab-root">
    <div
      v-show="open"
      class="quick-fab-mask"
      aria-hidden="true"
      @click="open = false"
    />
    <am-float-button-group
      v-model:open="open"
      trigger="click"
      type="primary"
      shape="circle"
      placement="top"
      class="quick-fab"
      aria-label="快捷记录"
    >
      <template #icon><PlusOutlined /></template>
      <template #closeIcon><CloseOutlined /></template>
      <am-float-button
        v-for="a in actions"
        :key="a.kind"
        type="default"
        shape="circle"
        :content="a.label"
        :aria-label="a.label"
        @click="onPick(a)"
      >
        <template #icon>
          <component :is="TypeIcons[a.kind]" />
        </template>
      </am-float-button>
    </am-float-button-group>
  </div>
</template>

<style scoped>
.quick-fab-mask {
  position: fixed;
  inset: 0;
  z-index: 98;
  background: rgba(31, 46, 38, 0.32);
}
.quick-fab {
  /* Above in-flow tab bar (~50px) + gap. Antd also adds env(safe-area-inset-bottom);
     fold any extra native --sab on top of env so iOS WKWebView (env=0) still clears Home. */
  --am-float-button-inset-inline-end: 16px;
  --am-float-button-inset-block-end: calc(
    76px + max(0px, var(--sab, 0px) - env(safe-area-inset-bottom, 0px))
  );
  --am-float-button-primary-bg: #4CAF7D;
  --am-float-button-primary-color: #fff;
  --am-float-button-z-index: 99;
  --am-float-button-size: 52px;
  --am-float-button-icon-size: 22px;
}
@media (max-width: 359px) {
  .quick-fab {
    --am-float-button-size: 48px;
    --am-float-button-inset-inline-end: 12px;
  }
}
</style>

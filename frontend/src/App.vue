<script setup lang="ts">
import { KeepAlive, computed, defineAsyncComponent, onMounted, watch } from 'vue'
import { Modal } from '@antdv-next/mobile'
import { TabIcons, iconNode } from './lib/icons'
import HomePage from './pages/HomePage.vue'
import TimelinePage from './pages/TimelinePage.vue'
import MePage from './pages/MePage.vue'
import SetupPage from './pages/SetupPage.vue'
import RecordSheet from './components/RecordSheet.vue'
import QuickFloat from './components/QuickFloat.vue'
import CatchupPage from './pages/CatchupPage.vue'
import SmartRecordPage from './pages/SmartRecordPage.vue'
import {
  initStorage, storageReady, storageError, needsSetup, clearAll, syncNow, state,
  syncHint, syncHintWarn, armQuietSyncPoll, disarmQuietSyncPoll,
} from './lib/store'
import { catchupOpen } from './lib/catchup'
import { smartOpen, openSmartRecord } from './lib/smart'
import { activeTab } from './lib/nav'

const StatsPage = defineAsyncComponent(() => import('./pages/StatsPage.vue'))
const GrowthPage = defineAsyncComponent(() => import('./pages/GrowthPage.vue'))

const tabItems = computed(() => [
  { key: 'home', title: '首页', icon: iconNode(TabIcons.home, 20) },
  { key: 'timeline', title: '时间线', icon: iconNode(TabIcons.timeline, 20) },
  { key: 'stats', title: '统计', icon: iconNode(TabIcons.stats, 20) },
  { key: 'growth', title: '成长', icon: iconNode(TabIcons.growth, 20) },
  { key: 'me', title: '我的', icon: iconNode(TabIcons.me, 20) },
])

function onGoto(page: string) {
  activeTab.value = page
}

watch(activeTab, () => {
  // KeepAlive keeps pages; reset the shared .app-main scroller per tab.
  requestAnimationFrame(() => {
    const el = document.querySelector('.app-main') as HTMLElement | null
    if (el) el.scrollTop = 0
  })
})

async function onClearCorrupt() {
  const ok = await Modal.confirmAsync({
    title: '清空全部数据？',
    content: '损坏的数据库会被清空，然后需要重新填写宝宝信息。此操作不可撤销。',
    okText: '清空并重新建档',
    cancelText: '取消',
    okType: 'danger',
  })
  if (ok) await clearAll()
}

onMounted(() => {
  void initStorage()
  document.addEventListener('visibilitychange', () => {
    const visible = document.visibilityState === 'visible'
    if (visible && state.sync?.autoSync) {
      void syncNow(true, { announce: true })
      armQuietSyncPoll()
    } else {
      disarmQuietSyncPoll()
    }
  })
  window.addEventListener('baby-smart', (ev: Event) => {
    const typ = (ev as CustomEvent).detail?.type
    if (typ === 'share-text' || typ === 'ocr') openSmartRecord()
  })
})

const themeConfig = {
  token: {
    colorPrimary: '#4CAF7D',
    colorSuccess: '#61AB83',
    colorWarning: '#F58323',
    colorBorder: '#E4EEE7',
    colorBgLayout: '#F2F9F4',
    colorText: '#1F2E26',
    colorTextSecondary: '#7D8F85',
    // Radius scale (薄荷庭院): keep soft corners, never mix capsule text buttons with boxy small ones.
    borderRadius: 12,       // controls / buttons / inputs / segmented
    borderRadiusXS: 4,      // code chips, tiny badges
    borderRadiusSM: 10,     // selector chips, tags
    borderRadiusLG: 14,     // cards, sheets, action cells
    borderRadiusXL: 16,     // large panels
  },
}
</script>

<template>
  <am-config-provider :theme="themeConfig">
    <div class="app-shell">
      <am-notice-bar v-if="storageError" color="error" wrap :closeable="false">
        {{ storageError }}
      </am-notice-bar>
      <am-notice-bar v-if="syncHint" :color="syncHintWarn ? 'warning' : 'info'" wrap :closeable="false">
        {{ syncHint }}
      </am-notice-bar>

      <div v-if="!storageReady" class="boot-mask">正在打开本地记录…</div>

      <div v-else-if="storageError && needsSetup === false && !storageError.includes('正在')" class="boot-mask">
        <am-button color="danger" @click="onClearCorrupt">清空全部数据并重新建档</am-button>
      </div>

      <SetupPage v-else-if="needsSetup" />

      <template v-else>
        <main class="app-main" :class="{ 'app-main-fab': activeTab === 'home' || activeTab === 'timeline' }">
          <!-- KeepAlive: avoid destroy/rebuild (and ECharts re-init) on every tab switch after large imports -->
          <KeepAlive :max="5">
            <HomePage v-if="activeTab === 'home'" key="home" @goto="onGoto" />
            <TimelinePage v-else-if="activeTab === 'timeline'" key="timeline" />
            <StatsPage v-else-if="activeTab === 'stats'" key="stats" />
            <GrowthPage v-else-if="activeTab === 'growth'" key="growth" />
            <MePage v-else key="me" />
          </KeepAlive>
        </main>

        <div v-show="!catchupOpen && !smartOpen" class="tabbar-wrap">
          <am-tab-bar
            v-model:active-key="activeTab"
            :items="tabItems"
            :fixed="false"
            :placeholder="false"
            :safe-area="false"
          />
        </div>

        <RecordSheet />
        <QuickFloat :visible="!catchupOpen && !smartOpen && (activeTab === 'home' || activeTab === 'timeline')" />
        <CatchupPage v-if="catchupOpen" />
        <SmartRecordPage v-if="smartOpen" />
      </template>
    </div>
  </am-config-provider>
</template>

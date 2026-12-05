<script setup lang="ts">
import BabyForm from '../components/BabyForm.vue'
import { saveBaby } from '../lib/store'
import type { BabyProfile } from '../lib/types'
import { SmileOutlined } from '@antdv-next/icons'

function onSubmit(profile: BabyProfile) {
  saveBaby(profile)
}
</script>

<template>
  <div class="setup-page">
    <am-nav-bar :back-arrow="false" :bordered="false">首次建档</am-nav-bar>
    <div class="setup-hero">
      <am-avatar :size="64" style="background:#4CAF7D;color:#fff">
        <SmileOutlined />
      </am-avatar>
      <h1 class="setup-title">欢迎使用宝宝生活记录</h1>
      <p class="setup-desc">第一次打开需要先填写宝宝信息。记录将保存在本机，不会预装演示数据。</p>
    </div>
    <am-card>
      <BabyForm submit-text="完成建档，开始记录" @submit="onSubmit" />
    </am-card>
  </div>
</template>

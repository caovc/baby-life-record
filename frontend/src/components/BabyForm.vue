<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { CameraOutlined, PictureOutlined, UserOutlined } from '@antdv-next/icons'
import { toast } from '../lib/store'
import { todayStr } from '../lib/utils'
import type { BabyProfile } from '../lib/types'
import { cropSquareJPEG } from '../lib/image'

const props = withDefaults(defineProps<{
  modelValue?: BabyProfile | null
  submitText?: string
  previewSrc?: string
}>(), { submitText: '保存' })

const emit = defineEmits<{
  submit: [profile: BabyProfile]
}>()

const form = reactive({
  name: '',
  nickname: '',
  gender: ['女'] as string[],
  birth: '',
  birthTime: '' as string | null,
  avatarHash: '' as string,
  avatarColor: '' as string | undefined,
})

const localPreview = ref('')
const picking = ref(false)
const galleryInput = ref<HTMLInputElement | null>(null)
const cameraInput = ref<HTMLInputElement | null>(null)

function fill(p?: BabyProfile | null) {
  form.name = p?.name || ''
  form.nickname = p?.nickname || ''
  form.gender = [p?.gender || '女']
  form.birth = p?.birth || ''
  form.birthTime = p?.birthTime || null
  form.avatarHash = p?.avatarHash || ''
  form.avatarColor = p?.avatarColor
  if (!p?.avatarHash) localPreview.value = ''
}

fill(props.modelValue)
watch(() => props.modelValue, fill)
watch(() => props.previewSrc, (v) => {
  if (v && form.avatarHash) localPreview.value = v
})

const genderOptions = [
  { label: '女孩', value: '女' },
  { label: '男孩', value: '男' },
]

const today = todayStr()
const initial = computed(() => (form.nickname.trim() || form.name.trim() || '宝').slice(0, 1))
const showSrc = computed(() => localPreview.value || props.previewSrc || '')

async function onFile(ev: Event) {
  const input = ev.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.type.startsWith('image/')) {
    toast('请选择图片文件')
    return
  }
  picking.value = true
  try {
    const { dataUrl, jpegBase64 } = await cropSquareJPEG(file, 768, 0.82)
    const api = await loadApi()
    if (api?.SaveAvatarJPEGBase64) {
      const res = await api.SaveAvatarJPEGBase64(jpegBase64)
      if (!res?.ok) {
        toast(res?.message || '保存头像失败')
        return
      }
      form.avatarHash = res.hash || res.Hash
      localPreview.value = dataUrl
      toast('头像已更新')
    } else {
      // Browser preview without Go: keep local preview only (not persisted)
      form.avatarHash = ''
      localPreview.value = dataUrl
      toast('预览环境：头像仅本地预览，安装包内会写入私有目录')
    }
  } catch (e: any) {
    const msg = String(e?.message || e)
    if (/permission|权限|denied/i.test(msg)) toast('无法访问相册或相机，请在系统设置中允许权限')
    else toast('处理图片失败：' + msg)
  } finally {
    picking.value = false
  }
}

function clearAvatar() {
  form.avatarHash = ''
  localPreview.value = ''
}

let apiCache: any = null
async function loadApi() {
  if (apiCache) return apiCache
  try {
    const mod = await import('../../bindings/github.com/babylife/record/storageservice.js')
    apiCache = mod
  } catch { apiCache = null }
  return apiCache
}

function onSubmit() {
  const name = form.name.trim()
  if (!name) { toast('请填写宝宝姓名'); return }
  if (!form.gender[0]) { toast('请选择性别'); return }
  if (!form.birth) { toast('请选择出生日期'); return }
  if (form.birth > today) { toast('出生日期不能晚于今天'); return }
  emit('submit', {
    id: props.modelValue?.id || '',
    name,
    nickname: form.nickname.trim() || undefined,
    gender: form.gender[0] as '女' | '男',
    birth: form.birth,
    birthTime: form.birthTime || undefined,
    avatarColor: form.avatarColor || props.modelValue?.avatarColor,
    avatarHash: form.avatarHash || undefined,
  })
}
</script>

<template>
  <am-form layout="vertical">
    <div class="avatar-editor">
      <am-avatar
        :size="88"
        :src="showSrc || undefined"
        :style="{ background: form.avatarColor || '#4CAF7D', color: '#fff', fontWeight: 700, fontSize: '32px' }"
      >
        <template v-if="!showSrc">{{ initial }}</template>
      </am-avatar>
      <div class="avatar-actions">
        <am-button size="small" fill="outline" :loading="picking" @click="galleryInput?.click()">
          <template #icon><PictureOutlined /></template>
          相册
        </am-button>
        <am-button size="small" fill="outline" :loading="picking" @click="cameraInput?.click()">
          <template #icon><CameraOutlined /></template>
          拍照
        </am-button>
        <am-button v-if="showSrc || form.avatarHash" size="small" fill="none" @click="clearAvatar">清除头像</am-button>
      </div>
      <input ref="galleryInput" type="file" accept="image/*" hidden @change="onFile" />
      <input ref="cameraInput" type="file" accept="image/*" capture="environment" hidden @change="onFile" />
    </div>

    <am-form-item label="宝宝姓名" required>
      <am-input v-model:value="form.name" placeholder="正式姓名" :maxlength="20" allow-clear />
    </am-form-item>
    <am-form-item label="小名（选填）">
      <am-input v-model:value="form.nickname" placeholder="界面优先显示小名" :maxlength="20" allow-clear>
        <template #prefix><UserOutlined /></template>
      </am-input>
    </am-form-item>
    <am-form-item label="性别" required>
      <am-selector
        v-model:value="form.gender"
        :options="genderOptions"
        :columns="2"
        :show-check-mark="false"
      />
    </am-form-item>
    <am-form-item label="出生日期" required>
      <am-date-picker
        v-model:value="form.birth"
        picker="date"
        value-format="YYYY-MM-DD"
        format="YYYY年M月D日"
        :max-date="today"
        title="出生日期"
        placeholder="选择出生日期"
      />
    </am-form-item>
    <am-form-item label="出生时间（选填）">
      <am-date-picker
        v-model:value="form.birthTime"
        picker="time"
        value-format="HH:mm"
        format="HH:mm"
        title="出生时间"
        placeholder="选择时间"
        allow-clear
      />
    </am-form-item>
    <am-button color="primary" block size="large" :loading="picking" @click="onSubmit">{{ submitText }}</am-button>
  </am-form>
</template>

<style scoped>
.avatar-editor {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.avatar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: center;
}
</style>

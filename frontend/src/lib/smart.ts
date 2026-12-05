import { ref } from 'vue'

export const smartOpen = ref(false)

export function openSmartRecord() {
  smartOpen.value = true
}

export function closeSmartRecord() {
  smartOpen.value = false
}

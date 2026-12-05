/** baby-smart event -> what 智能记录 should change. Pure, so an empty final can be tested without a WebView. */

export type SmartEventDetail = {
  type?: string
  text?: string
  message?: string
  date?: string
}

export type SmartVoiceEffect = {
  text?: string
  listening?: boolean
  permNote?: string
  toast?: string
  parseText?: string
  parseDate?: string
  ocrBusy?: boolean
  tab?: 'paste'
}

const EMPTY_FINAL = '没有听清，请再试一次或改用粘贴。'

export function applySmartEvent(d: SmartEventDetail | null | undefined): SmartVoiceEffect {
  const detail = d || {}
  const type = detail.type
  const text = (detail.text || '').trim()
  const message = detail.message || ''
  if (type === 'partial') {
    if (!text) return {}
    return { text }
  }
  if (type === 'final') {
    if (text) return { text, listening: false, parseText: text }
    const msg = message || EMPTY_FINAL
    return { listening: false, permNote: msg, toast: msg }
  }
  if (type === 'error') {
    // The notice bar already shows this. A second toast sits on the text field
    // and the placeholder shows through it.
    const msg = message || '语音识别失败'
    return { listening: false, permNote: msg }
  }
  if (type === 'ocr') {
    if (text) return { ocrBusy: false, text, parseText: text, parseDate: detail.date || '' }
    const msg = message || '没有识别到文字，可以改一下或手动粘贴'
    return { ocrBusy: false, permNote: msg, toast: msg }
  }
  if (type === 'share-text') {
    if (!text) return {}
    return { tab: 'paste', text, parseText: text }
  }
  if (type === 'notice') {
    if (!message) return {}
    return { permNote: message }
  }
  if (type === 'denied') {
    return { permNote: message || '权限被拒绝', listening: false, ocrBusy: false }
  }
  return {}
}

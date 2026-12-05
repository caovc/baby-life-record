import { applySmartEvent } from './smartVoiceEvent.ts'

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

const empty = applySmartEvent({ type: 'final', text: '', message: '没有听清，请再试一次或改用粘贴。' })
assert(empty.listening === false, 'empty final stops listening')
assert(empty.text === undefined, 'empty final does not clear or fake the text box')
assert(empty.toast === '没有听清，请再试一次或改用粘贴。', 'empty final toasts the message')
assert(empty.permNote === empty.toast, 'empty final shows the message field')
assert(empty.parseText === undefined, 'empty final is not parsed')

const missingMessage = applySmartEvent({ type: 'final', text: '   ' })
assert(missingMessage.toast === '没有听清，请再试一次或改用粘贴。', 'blank final still toasts Chinese')

const heard = applySmartEvent({ type: 'final', text: '喂了150毫升奶粉', message: '' })
assert(heard.text === '喂了150毫升奶粉' && heard.parseText === heard.text && heard.listening === false, 'final writes the box')
assert(heard.toast === undefined, 'non-empty final does not toast')

const partial = applySmartEvent({ type: 'partial', text: '喂了' })
assert(partial.text === '喂了' && partial.listening === undefined && partial.toast === undefined, 'partial only updates text')

const notice = applySmartEvent({ type: 'notice', message: '即将打开系统语音输入。' })
assert(notice.permNote === '即将打开系统语音输入。', 'fallback notice is visible')
assert(notice.toast === undefined && notice.listening === undefined, 'notice stays a banner')

const denied = applySmartEvent({ type: 'denied', message: '没有麦克风权限。请在系统设置里允许，才能用语音记录。' })
assert(denied.permNote?.includes('没有麦克风权限') && denied.listening === false && denied.toast === undefined, 'denied stays a permission note')

const err = applySmartEvent({ type: 'error', message: '没有听到说话，请再试一次。' })
assert(err.permNote === '没有听到说话，请再试一次。' && err.listening === false && err.toast === undefined, 'engine error stays on the notice bar')

console.log('smartVoiceEvent tests passed')

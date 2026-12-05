/** Local rule/dictionary parser for Chinese caregiving notes. No network, no LLM. */

export interface SmartDraft {
  type: string
  date: string
  time: string
  fields: Record<string, any>
  note: string
  inferred: string[]
  source: string
}

const TYPE_KEYS: { typ: string; keys: string[] }[] = [
  { typ: 'feed', keys: ['喂奶', '喂了奶', '喝奶', '吃奶', '亲喂', '瓶喂', '奶粉', '配方奶', '母乳瓶喂', '母乳和奶粉'] },
  { typ: 'poop', keys: ['便便', '拉粑粑', '拉臭臭', '臭臭', '大便', '拉屎', '排便'] },
  { typ: 'diaper', keys: ['换尿布', '尿布', '换尿不湿', '尿不湿', '尿尿', '湿了'] },
  { typ: 'food', keys: ['辅食', '米糊', '米粉', '泥', '水果泥', '蔬菜泥', '吃了辅食'] },
  { typ: 'temp', keys: ['体温', '发烧', '退烧', '测温'] },
  { typ: 'medicine', keys: ['用药', '吃药', '喂药', '服药', '伊可新', '吃药了'] },
  { typ: 'bath', keys: ['洗澡', '沐浴', '洗了澡'] },
  { typ: 'pump', keys: ['吸奶', '吸乳', '泵奶', '挤奶'] },
  { typ: 'sleep', keys: ['睡觉', '入睡', '睡着', '醒来', '起床', '睡了', '午睡'] },
  { typ: 'spit', keys: ['吐奶', '吐了', '溢奶'] },
  { typ: 'activity', keys: ['户外', '出门', '散步', '晒太阳', '遛弯'] },
]

const CN_DIGIT: Record<string, number> = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }

function cnToInt(s: string): number | null {
  s = s.replace(/两/g, '二')
  if (s === '十') return 10
  const rs = [...s]
  if (rs[0] === '十') return rs.length === 1 ? 10 : (CN_DIGIT[rs[1]] != null ? 10 + CN_DIGIT[rs[1]] : null)
  if (rs[1] === '十') {
    const tens = CN_DIGIT[rs[0]]
    if (tens == null) return null
    if (rs.length === 2) return tens * 10
    const d = CN_DIGIT[rs[2]]
    return d == null ? null : tens * 10 + d
  }
  if (rs.length === 1 && CN_DIGIT[rs[0]] != null) return CN_DIGIT[rs[0]]
  return null
}

function normalizeCNTime(s: string): string {
  return s.replace(/([零〇一二两三四五六七八九十]{1,3})\s*([点时分])/g, (_m, num, unit) => {
    const n = cnToInt(num)
    return n == null ? _m : String(n) + unit
  })
}

function pad(n: number) { return String(n).padStart(2, '0') }
function fmtDate(y: number, m: number, d: number) { return `${y}-${pad(m)}-${pad(d)}` }
function fmtHM(h: number, m: number) { return `${pad(h)}:${pad(m)}` }
function addDays(iso: string, delta: number) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + delta)
  return fmtDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate())
}
function ymd(dt: Date) { return fmtDate(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()) }
function hm(dt: Date) { return fmtHM(dt.getHours(), dt.getMinutes()) }

function detectType(s: string): { typ: string; key: string } | null {
  let best = '', typ = ''
  for (const row of TYPE_KEYS) {
    for (const k of row.keys) {
      if (s.includes(k) && k.length >= best.length) { best = k; typ = row.typ }
    }
  }
  if (!typ && s.includes('母乳') && !s.includes('吐')) return { typ: 'feed', key: '母乳' }
  if (!typ && /(?:体温)?.{0,4}\d{2}\.\d\s*(?:℃|°C|度)/.test(s)) return { typ: 'temp', key: '体温' }
  return typ ? { typ, key: best } : null
}

const PERIOD_WORD = '凌晨|早晨|早上|上午|中午|下午|傍晚|晚上|夜间|夜里'
const CN_NUM = '[零〇一二两三四五六七八九十]{1,3}'
const CLOCK_SRC =
  `(?:(?:${PERIOD_WORD})\\s*)?(?:\\d{1,2}|${CN_NUM})\\s*(?:[:：]\\s*\\d{2}|点(?:\\s*半|\\s*(?:\\d{1,2}|${CN_NUM})\\s*分)?|时(?:\\s*半|\\s*(?:\\d{1,2}|${CN_NUM})\\s*分)?)`

function preprocessSmartText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/[\r\u2028\u2029]/g, '\n')
    .replace(/[\u00a0\u1680\u2000-\u200b\u202f\u205f\u3000\ufeff]/g, ' ')
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFF10 + 48))
    .replace(/\uFF1A/g, ':')
    .replace(/\t/g, '\n')
}

function isDateHint(s: string): boolean {
  return /今天|今日|昨天|昨日|前天|大前天|星期|礼拜|周[一二三四五六日天]|\d{1,2}月\d{1,2}|20\d{2}/.test(s)
}

function periodIn(s: string): string {
  const m = s.match(new RegExp(PERIOD_WORD))
  return m ? m[0] : ''
}

/** "了一点" / "有一点" is an amount, not 1:00. */
function stripAmountYidian(s: string): string {
  return s.replace(/[了有]\s*一\s*点/g, m => m.trim().charAt(0))
}

function isWeakYidian(s: string, index: number, len: number): boolean {
  const raw = s.slice(index, index + len).replace(/\s/g, '')
  if (raw !== '一点' && raw !== '1点') return false
  const prev = s.slice(Math.max(0, index - 4), index)
  return !new RegExp(PERIOD_WORD).test(prev)
}

function findClocks(s: string): { index: number; len: number }[] {
  const re = new RegExp(CLOCK_SRC, 'g')
  const out: { index: number; len: number }[] = []
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    if (!m[0]) { re.lastIndex++; continue }
    if (isWeakYidian(s, m.index, m[0].length)) continue
    out.push({ index: m.index, len: m[0].length })
  }
  return out
}

function hasClock(s: string): boolean {
  return findClocks(s).length > 0
}

function bareHour(seg: string): number | null {
  if (periodIn(seg) || /刚才|刚刚|现在/.test(seg)) return null
  const n = stripAmountYidian(normalizeCNTime(seg))
  const m = n.match(/(?:^|[^\d])(\d{1,2})\s*[:：点时]/)
  if (!m) return null
  const h = Number(m[1])
  return h >= 1 && h <= 11 ? h : null
}

function splitByTypeShift(s: string): string[] {
  const parts: string[] = []
  let start = 0
  const re = /[，、,]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    const right = s.slice(m.index + 1).trim()
    if (!right) continue
    if (detectType(right) && (/\d{1,2}\s*[:：]/.test(right) || /[点时]/.test(right) || detectType(right))) {
      const left = s.slice(start, m.index).trim()
      if (left) parts.push(left)
      start = m.index + 1
    }
  }
  const tail = s.slice(start).trim()
  if (tail) parts.push(tail)
  return parts.length ? parts : [s]
}

/** Cut before a later clock when both sides already name a caregiving event. */
function splitByClockTimes(s: string): string[] {
  const marks = findClocks(s)
  if (!marks.length) return [s]
  const cuts: number[] = []
  for (let i = 0; i < marks.length; i++) {
    const start = marks[i].index
    if (start <= 0) continue
    const end = i + 1 < marks.length ? marks[i + 1].index : s.length
    if (detectType(s.slice(0, start)) && detectType(s.slice(start, end))) cuts.push(start)
  }
  if (!cuts.length) return [s]
  const out: string[] = []
  let prev = 0
  for (const c of cuts) {
    const piece = s.slice(prev, c).trim()
    if (piece) out.push(piece)
    prev = c
  }
  const tail = s.slice(prev).trim()
  if (tail) out.push(tail)
  return out.flatMap(splitByClockTimes)
}

/** WeChat copies often put the clock (and date) on the line above the event. */
function attachContextLines(parts: string[]): string[] {
  const out: string[] = []
  let pending = ''
  for (const raw of parts) {
    const p = raw.trim()
    if (!p) continue
    if (!detectType(p)) {
      if (hasClock(p) || isDateHint(p)) pending = pending ? `${pending} ${p}` : p
      continue
    }
    if (pending && ((hasClock(pending) && !hasClock(p)) || (isDateHint(pending) && !isDateHint(p)))) {
      out.push(`${pending} ${p}`.trim())
    } else out.push(p)
    pending = ''
  }
  if (pending && out.length) {
    const last = out[out.length - 1]
    if ((hasClock(pending) && !hasClock(last)) || (isDateHint(pending) && !isDateHint(last))) {
      out[out.length - 1] = `${last} ${pending}`.trim()
    }
  }
  return out
}

function splitSegments(text: string): string[] {
  let s = text.replace(/[\u2460-\u2473\u2474-\u2487]/g, '\n')
  s = s.replace(/(^|[\s\n，,])[（(]\s*\d{1,2}\s*[)）]/g, '$1\n')
  s = s.replace(/(^|[\s\n，,])(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s*(?:[、)）]|[．.](?!\d))/g, '$1\n')
  s = s.replace(/然后|接着|随后|之后|后来/g, '\n')
  const raw = s.split(/[\n]+|[。；;！!]+/)
  const parts: string[] = []
  for (const p of raw) {
    const t = p.trim()
    if (!t) continue
    for (const bit of splitByTypeShift(t)) {
      for (const timed of splitByClockTimes(bit.trim())) {
        const u = timed.trim()
        if (u) parts.push(u)
      }
    }
  }
  return attachContextLines(parts)
}

function parseDate(s: string, now: Date, defaultDate: string): { date: string; explicit: boolean } | null {
  let m = s.match(/(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?/)
  if (m) return { date: fmtDate(+m[1], +m[2], +m[3]), explicit: true }
  m = s.match(/(\d{1,2})月(\d{1,2})[日号]/)
  if (m) return { date: fmtDate(now.getFullYear(), +m[1], +m[2]), explicit: true }
  if (s.includes('今天') || s.includes('今日')) return { date: defaultDate, explicit: true }
  if (s.includes('昨天') || s.includes('昨日')) return { date: addDays(ymd(now), -1), explicit: true }
  if (s.includes('前天')) return { date: addDays(ymd(now), -2), explicit: true }
  if (s.includes('大前天')) return { date: addDays(ymd(now), -3), explicit: true }
  const w = s.match(/(?:星期|周|礼拜)([一二三四五六日天])/)
  if (w) {
    const map: Record<string, number> = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 }
    const want = map[w[1]]
    for (let i = 0; i < 7; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      if (d.getDay() === want) return { date: ymd(d), explicit: true }
    }
  }
  return null
}

function applyPeriod(h: number, period: string): number {
  if (period === '凌晨' || period === '早上' || period === '早晨' || period === '上午') return h === 12 ? 0 : h
  if (period === '中午') return h < 12 ? 12 : h
  if (period === '下午' || period === '傍晚' || period === '晚上' || period === '夜里' || period === '夜间') return h < 12 ? h + 12 : h
  return h
}

function parseTime(s: string, now: Date): { time: string; explicit: boolean } | null {
  if (s.includes('刚才') || s.includes('刚刚') || s.includes('现在')) return { time: hm(now), explicit: true }
  s = normalizeCNTime(stripAmountYidian(s))
  const m = s.match(/(?:(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜间))?\s*(\d{1,2})\s*[:：点时](\s*半|(\d{1,2})\s*分?)?/)
  if (m && m[2]) {
    let h = +m[2]
    let min = 0
    if (m[0].includes('半')) min = 30
    else if (m[4]) min = +m[4]
    h = applyPeriod(h, m[1] || '')
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { time: fmtHM(h, min), explicit: true }
  }
  const c = s.match(/(\d{1,2})\s*[:：]\s*(\d{2})/)
  if (c) {
    const h = +c[1], min = +c[2]
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) return { time: fmtHM(h, min), explicit: true }
  }
  return null
}

function cnAmount(token: string): number | null {
  token = token.replace(/两/g, '二')
  if (!token.includes('百')) return cnToInt(token)
  const [head, tail] = token.split('百')
  const hundreds = head === '' ? 1 : cnToInt(head)
  if (hundreds == null || hundreds > 9) return null
  if (!tail) return hundreds * 100
  if (tail.startsWith('零')) {
    const rest = cnToInt(tail.slice(1))
    return rest == null ? null : hundreds * 100 + rest
  }
  // 一百五 is 150, not 105. A single trailing digit means tens.
  if (tail.length === 1 && CN_DIGIT[tail] != null) return hundreds * 100 + CN_DIGIT[tail] * 10
  const rest = cnToInt(tail)
  return rest == null ? null : hundreds * 100 + rest
}

/** Dates and clock times are not amounts. "3点10分" is 15:10, not 10 minutes. */
function withoutWhen(s: string): string {
  const arr = s.split('')
  for (const mark of findClocks(s)) {
    for (let i = mark.index; i < mark.index + mark.len && i < arr.length; i++) arr[i] = ' '
  }
  return arr.join('')
    .replace(/(20\d{2})[-/.年]\d{1,2}[-/.月]\d{1,2}日?/g, ' ')
    .replace(/\d{1,2}月\d{1,2}[日号]/g, ' ')
}

type QtyKind = '' | 'ml' | 'min' | 'g' | 'dose' | 'c'

interface QtyHit { n: number; unit: QtyKind; text: string }

function unitKind(unit: string): QtyKind {
  if (/^(?:ml|ML|mL|毫升)$/.test(unit)) return 'ml'
  if (/^(?:分钟|分|小时)$/.test(unit)) return 'min'
  if (/^(?:g|G|克)$/.test(unit)) return 'g'
  if (/^(?:滴|袋|粒|颗|片)$/.test(unit)) return 'dose'
  if (/^(?:℃|°C|度)$/.test(unit)) return 'c'
  return ''
}

function qtyOk(kind: QtyKind, n: number): boolean {
  if (kind === 'ml') return n > 0 && n <= 1000
  if (kind === 'min') return n > 0 && n <= 24 * 60
  if (kind === 'g') return n > 0 && n <= 2000
  if (kind === 'dose') return n > 0 && n <= 100
  if (kind === 'c') return n >= 34 && n <= 43
  return false
}

/** Numbers left after the clock is removed. A missing unit still counts. */
function scanQuantities(seg: string): QtyHit[] {
  const src = withoutWhen(seg)
  const hits: QtyHit[] = []
  const digit = /(\d+(?:\.\d+)?)\s*(ml|ML|mL|毫升|分钟|小时|分|g|G|克|滴|袋|粒|颗|片|℃|°C|度)?/g
  let m: RegExpExecArray | null
  while ((m = digit.exec(src))) {
    const after = src.slice(m.index + m[0].length).trimStart()
    if (!m[2] && /^(?:次|个|下)/.test(after)) continue
    let n = Number(m[1])
    if (m[2] === '小时') n *= 60
    const unit = unitKind(m[2] || '')
    if (unit && !qtyOk(unit, n)) continue
    if (!unit && !(qtyOk('ml', n) || qtyOk('min', n) || qtyOk('g', n) || qtyOk('c', n))) continue
    hits.push({ n, unit, text: m[0].trim() })
  }
  const cn = /([零〇一二两三四五六七八九十百]{1,8})\s*(毫升|分钟|小时|分|克|滴|袋|粒|颗|片)?/g
  let c: RegExpExecArray | null
  while ((c = cn.exec(src))) {
    if (/点/.test(src.slice(c.index, c.index + c[0].length + 1))) continue
    const n0 = cnAmount(c[1])
    if (n0 == null) continue
    let n = n0
    if (c[2] === '小时') n *= 60
    const unit = unitKind(c[2] || '')
    const strong = !!c[2] || c[1].includes('十') || c[1].includes('百')
    if (!strong) continue
    if (unit && !qtyOk(unit, n)) continue
    if (!unit && !qtyOk('ml', n) && !qtyOk('min', n) && !qtyOk('g', n)) continue
    hits.push({ n, unit, text: c[0].trim() })
  }
  return hits
}

function takeQty(hits: QtyHit[], kind: QtyKind): { n: number; inferred: boolean; text: string } | null {
  const exact = hits.find(h => h.unit === kind && qtyOk(kind, h.n))
  if (exact) return { n: exact.n, inferred: false, text: exact.text }
  const bare = hits.find(h => h.unit === '' && qtyOk(kind, h.n))
  if (bare) return { n: bare.n, inferred: true, text: bare.text }
  return null
}

function fill(d: SmartDraft, seg: string) {
  const hits = scanQuantities(seg)
  if (d.type === 'feed') {
    let mode = '瓶喂'
    if (seg.includes('母乳瓶喂')) { mode = '瓶喂'; d.note = [d.note, '母乳瓶喂'].filter(Boolean).join(' ') }
    else if (seg.includes('母乳和奶粉')) { mode = '瓶喂'; d.note = [d.note, '母乳和奶粉'].filter(Boolean).join(' ') }
    else if (seg.includes('亲喂') || (seg.includes('母乳') && !seg.includes('瓶') && !seg.includes('奶粉'))) mode = '亲喂'
    else if (seg.includes('奶粉') || seg.includes('配方奶') || seg.includes('瓶喂')) mode = '瓶喂'
    d.fields.mode = mode
    if (mode === '亲喂') {
      const n = takeQty(hits, 'min')
      if (n) {
        d.fields.minutes = n.n
        if (n.inferred) d.inferred.push('时长')
      }
      if (seg.includes('左侧') || seg.includes('左边')) d.fields.side = '左侧'
      else if (seg.includes('右侧') || seg.includes('右边')) d.fields.side = '右侧'
      else if (seg.includes('双侧') || seg.includes('两边')) d.fields.side = '双侧'
    } else {
      const n = takeQty(hits, 'ml')
      if (n) {
        d.fields.ml = n.n
        if (n.inferred) d.inferred.push('奶量')
      }
    }
  } else if (d.type === 'poop') {
    if (seg.includes('黄绿') || (seg.includes('绿') && !seg.includes('黄绿'))) d.fields.color = seg.includes('黄绿') ? '绿' : (seg.includes('绿') ? '绿' : undefined)
    if (seg.includes('黄绿')) d.fields.color = '绿'
    else if (seg.includes('绿')) d.fields.color = '绿'
    else if (seg.includes('棕') || seg.includes('褐')) d.fields.color = '棕'
    else if (seg.includes('金黄') || seg.includes('黄色') || seg.includes('黄')) d.fields.color = '黄'
    else if (seg.includes('黑')) d.fields.color = '黑'
    else if (seg.includes('红')) d.fields.color = '红'
    else if (seg.includes('白色') || seg.includes('发白') || seg.includes('偏白')) d.fields.color = '白'
    if (seg.includes('稀')) d.fields.texture = '稀水'
    else if (seg.includes('糊')) d.fields.texture = '糊状'
    else if (seg.includes('软')) d.fields.texture = '软'
    else if (seg.includes('硬') || seg.includes('干')) d.fields.texture = '硬'
    if (seg.includes('量少') || seg.includes('一点')) d.fields.amount = '少'
    else if (seg.includes('量多') || seg.includes('拉的多') || seg.includes('拉得多')) d.fields.amount = '多'
    else if (seg.includes('适中')) d.fields.amount = '中'
  } else if (d.type === 'diaper') {
    if (seg.includes('尿+便') || seg.includes('混合') || seg.includes('又尿又便')) d.fields.kind = '尿+便'
    else if (seg.includes('便便') || seg.includes('大便') || seg.includes('脏')) d.fields.kind = '便'
    else {
      d.fields.kind = '尿'
      if (!seg.includes('湿') && !seg.includes('尿')) d.inferred.push('尿布类型')
    }
  } else if (d.type === 'food') {
    const g = takeQty(hits, 'g')
    if (g) {
      d.fields.grams = g.n
      if (g.inferred) d.inferred.push('克数')
    }
    let name = withoutWhen(seg)
      .replace(/辅食|吃了|喂了|了|今天|昨天|前天|上午|下午|晚上|中午|早上|早晨|凌晨/g, '')
      .replace(g?.text || '', '')
      .replace(/[，,。\s]+/g, '')
      .trim()
    if (name && [...name].length <= 16) d.fields.food = name
  } else if (d.type === 'temp') {
    const n = takeQty(hits, 'c')
    if (n) d.fields.celsius = n.n
  } else if (d.type === 'medicine') {
    const names = ['伊可新', '布洛芬', '对乙酰氨基酚', '美林', '泰诺']
    d.fields.name = names.find(n => seg.includes(n))
    const dose = hits.find(h => (h.unit === 'dose' || h.unit === 'ml') && qtyOk('dose', h.n))
      || hits.find(h => h.unit === '' && qtyOk('dose', h.n))
    if (dose) {
      d.fields.dose = dose.unit ? dose.text : String(dose.n)
      if (!dose.unit) d.inferred.push('剂量')
    }
    if (!d.fields.name) {
      const name = seg.replace(/用药|吃药|喂药|服药|了|昨天|今天|晚上|上午|下午|点|给了/g, '')
        .replace(dose?.text || '', '')
        .replace(/\d+(?:\.\d+)?/g, '')
        .trim()
      if (name && [...name].length <= 16) d.fields.name = name
    }
  } else if (d.type === 'bath') {
    const n = takeQty(hits, 'min')
    if (n) {
      d.fields.minutes = n.n
      if (n.inferred) d.inferred.push('时长')
    }
  } else if (d.type === 'pump') {
    if (seg.includes('双侧') || seg.includes('两边')) d.fields.side = '双侧'
    else if (seg.includes('左侧') || seg.includes('左边')) d.fields.side = '左侧'
    else if (seg.includes('右侧') || seg.includes('右边')) d.fields.side = '右侧'
    const mlExact = hits.find(h => h.unit === 'ml' && qtyOk('ml', h.n))
    const minExact = hits.find(h => h.unit === 'min' && qtyOk('min', h.n))
    const bare = hits.find(h => h.unit === '' && qtyOk('ml', h.n))
    if (mlExact) d.fields.ml = mlExact.n
    else if (bare) { d.fields.ml = bare.n; d.inferred.push('奶量') }
    if (minExact) d.fields.minutes = minExact.n
  } else if (d.type === 'sleep') {
    d.fields.action = (seg.includes('醒来') || seg.includes('起床')) ? 'end' : 'start'
    const n = takeQty(hits, 'min')
    if (n) {
      d.fields.minutes = n.n
      if (n.inferred) d.inferred.push('时长')
    }
  } else if (d.type === 'spit') {
    if (seg.includes('很多') || seg.includes('量大')) d.fields.amount = '多'
    else if (seg.includes('一点') || seg.includes('少量')) d.fields.amount = '少'
  } else if (d.type === 'activity') {
    d.fields.scene = seg.includes('散步') ? '散步' : seg.includes('晒太阳') ? '晒太阳' : '户外'
    const n = takeQty(hits, 'min')
    if (n) {
      d.fields.minutes = n.n
      if (n.inferred) d.inferred.push('时长')
    }
  }
}

export function parseSmartText(text: string, now = new Date(), defaultDate = ''): SmartDraft[] {
  text = preprocessSmartText(text).trim()
  if (!text) return []
  const today = ymd(now)
  if (!defaultDate) defaultDate = today
  const out: SmartDraft[] = []
  let carryDate = ''
  let carryInf = true
  let carryPeriod = ''
  for (const seg0 of splitSegments(text)) {
    const seg = seg0.trim()
    if (!seg) continue
    const det = detectType(seg)
    if (!det) continue
    const d: SmartDraft = { type: det.typ, date: '', time: '', fields: {}, note: '', inferred: [], source: seg }
    const pd = parseDate(seg, now, defaultDate)
    if (pd) d.date = pd.date
    else if (carryDate) { d.date = carryDate; if (carryInf) d.inferred.push('日期') }
    else { d.date = defaultDate; d.inferred.push('日期') }
    const ownPeriod = periodIn(seg)
    let segForTime = seg
    if (ownPeriod) carryPeriod = ownPeriod
    else if (carryPeriod && !isDateHint(seg) && bareHour(seg) != null) segForTime = carryPeriod + seg
    const pt = parseTime(segForTime, now)
    if (pt) d.time = pt.time
    else { d.time = hm(now); d.inferred.push('时间') }
    fill(d, seg)
    carryDate = d.date
    carryInf = d.inferred.includes('日期')
    out.push(d)
  }
  return out
}

export const TYPE_LABELS: Record<string, string> = {
  feed: '喂奶', sleep: '睡眠', diaper: '换尿布', food: '辅食', diary: '日记',
  growth: '身高体重', vaccine: '疫苗', poop: '便便', spit: '吐奶', temp: '体温',
  medicine: '用药', bath: '洗澡', pump: '吸奶', activity: '活动',
}

export function draftSummary(d: SmartDraft): string {
  const lab = TYPE_LABELS[d.type] || d.type
  const bits: string[] = [lab]
  const f = d.fields
  if (f.mode) bits.push(f.mode)
  if (f.ml != null) bits.push(f.ml + ' ml')
  if (f.minutes != null) bits.push(f.minutes + ' 分钟')
  if (f.celsius != null) bits.push(f.celsius + '℃')
  if (f.color) bits.push(f.color)
  if (f.texture) bits.push(f.texture)
  if (f.amount) bits.push(String(f.amount))
  if (f.kind) bits.push(f.kind)
  if (f.food) bits.push(String(f.food))
  if (f.grams != null) bits.push(f.grams + ' g')
  if (f.name) bits.push(String(f.name))
  if (f.dose) bits.push(String(f.dose))
  if (f.side) bits.push(String(f.side))
  if (f.scene) bits.push(String(f.scene))
  if (d.note) bits.push(d.note)
  return bits.join(' ')
}

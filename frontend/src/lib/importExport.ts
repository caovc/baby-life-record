import type { RecordItem, RecType } from './types'
import { contentKey } from './duplicates'
import { base64ToBytes, bytesToBase64, readXlsxRows, writeXlsx } from './xlsxMini'

export const NATIVE_HEADERS = [
  '宝宝姓名', '宝宝ID', '类型', '日期', '时间', '照顾者',
  '方式', '侧边', '奶量ml', '时长分钟',
  '尿布类型', '便便颜色', '便便性状', '便便量',
  '食物', '重量g', '过敏',
  '体温℃', '部位', '药品', '剂量',
  '场景', '身高cm', '体重kg', '头围cm',
  '日记', '备注', '记录ID',
]

export const TYPE_LABEL: Record<string, string> = {
  feed: '喂奶', sleep: '睡眠', diaper: '尿布', food: '辅食',
  diary: '日记', growth: '身高体重', vaccine: '疫苗',
  poop: '便便', spit: '吐奶', temp: '体温',
  medicine: '用药', bath: '洗澡', pump: '吸奶', activity: '活动',
}

export const TYPE_FROM_LABEL: Record<string, string> = {
  喂奶: 'feed', 喂养: 'feed', 睡眠: 'sleep', 睡觉: 'sleep',
  尿布: 'diaper', 换尿布: 'diaper', 辅食: 'food',
  日记: 'diary', 身高体重: 'growth', 成长: 'growth',
  疫苗: 'vaccine', 便便: 'poop', 臭臭: 'poop', 拉粑粑: 'poop',
  吐奶: 'spit', 体温: 'temp', 用药: 'medicine', 吃药: 'medicine',
  洗澡: 'bath', 吸奶: 'pump', 活动: 'activity', 户外: 'activity',
}

const TS_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/

export interface ImportPreview {
  format: string
  total: number
  importable: number
  duplicate: number
  unrecognized: number
  dateFrom: string
  dateTo: string
  typeCounts: Record<string, number>
  duplicateNote: string
  issues: string[]
  records: RecordItem[]
}

function cell(row: string[], i: number) { return (row[i] || '').trim() }
function isTs(s: string) { return TS_RE.test(s.trim()) }
function parseNum(s: string): number | null {
  s = s.trim().replace(/(ml|毫升|分钟|g)$/i, '').trim()
  if (!s) return null
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}
function normDate(s: string): string {
  s = s.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})/)
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
  const t = Date.parse(s.replace('T', ' '))
  if (!Number.isNaN(t)) {
    const d = new Date(t)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  return ''
}
function normTime(s: string): string {
  s = s.trim()
  const m = s.match(/(\d{1,2}):(\d{2})(?::\d{2})?/)
  if (m) return `${m[1].padStart(2, '0')}:${m[2]}`
  return ''
}
function stampISO(date: string, tm: string, extra: string): string {
  const src = isTs(extra) ? extra.replace('T', ' ') : `${date} ${tm || '00:00'}`
  const d = new Date(src.replace(/-/g, '/'))
  if (!Number.isNaN(d.getTime())) return d.toISOString()
  return new Date().toISOString()
}

export function dedupKey(babyId: string, rec: RecordItem): string {
  const tm = (rec.time || '').slice(0, 5)
  return `${babyId}|${rec.type}|${rec.date}|${tm}|${contentKey(rec)}`
}

function isNativeHeader(row: string[]) {
  const j = row.join(',')
  return j.includes('宝宝姓名') && j.includes('日期') && j.includes('类型')
}
function isLegacyCsvHeader(row: string[]) {
  const h = row.join(',').toLowerCase()
  return h.includes('babyid') && h.includes('date') && h.includes('type')
}

function mapFeed(rec: RecordItem, mode: string, amount: string) {
  mode = mode.trim()
  if (mode === '母乳') {
    rec.mode = '亲喂'
    const n = parseNum(amount); if (n != null) rec.minutes = n
  } else if (mode === '母乳瓶喂') {
    rec.mode = '瓶喂'
    const n = parseNum(amount); if (n != null) rec.ml = n
    rec.note = '母乳瓶喂'
  } else if (mode === '母乳和奶粉') {
    rec.mode = '瓶喂'
    const n = parseNum(amount); if (n != null) rec.ml = n
    rec.note = '母乳和奶粉'
  } else if (mode === '奶粉' || mode === '配方奶' || mode === '瓶喂') {
    rec.mode = '瓶喂'
    const n = parseNum(amount); if (n != null) rec.ml = n
  } else {
    rec.mode = '瓶喂'
    const n = parseNum(amount); if (n != null) rec.ml = n
    rec.note = mode === '' ? '方式未填写' : mode
  }
}

function poopColor(s: string) {
  if (s.includes('黄绿')) return '绿'
  if (s.includes('绿')) return '绿'
  if (s.includes('棕黄') || s.includes('棕色') || s.includes('褐色')) return '棕'
  if (s.includes('灰黄') || s.includes('金黄') || s.includes('黄色') || s.includes('黄')) return '黄'
  if (s.includes('黑')) return '黑'
  if (s.includes('红')) return '红'
  if (s.includes('白色') || s.includes('发白') || s.includes('偏白')) return '白'
  return ''
}
function poopTexture(s: string) {
  if (s.includes('稀')) return '稀水'
  if (s.includes('糊')) return '糊状'
  if (s.includes('软')) return '软'
  if (s.includes('成形')) return '成形'
  if (s.includes('硬') || s.includes('干')) return '硬'
  return ''
}
function poopAmount(s: string) {
  if (s.includes('量少')) return '少'
  if (s.includes('量适中') || s.includes('适中')) return '中'
  if (s.includes('量多') || s.includes('拉的多') || s.includes('拉得多')) return '多'
  return ''
}

function parseLegacy(rows: string[][], issues: string[]): RecordItem[] {
  const out: RecordItem[] = []
  rows.forEach((row, i) => {
    const line = i + 1
    const kind = cell(row, 0)
    if (!kind) { issues.push(`第${line}行：缺少类型，已跳过`); return }
    const typ = TYPE_FROM_LABEL[kind]
    if (!typ) { issues.push(`第${line}行：无法识别的类型「${kind}」，已跳过`); return }
    const date = normDate(cell(row, 1))
    const tm = normTime(cell(row, 2))
    if (!date || !tm) { issues.push(`第${line}行：日期或时间无效，已跳过`); return }
    let c3 = cell(row, 3), c4 = cell(row, 4), c5 = cell(row, 5), c6 = cell(row, 6)
    if (isTs(c3)) { if (!c5) c5 = c3; c3 = '' }
    if (isTs(c4)) { if (!c5) c5 = c4; c4 = '' }
    const rec: RecordItem = { id: '', babyId: '', date, time: tm, type: typ as RecType }
    if (typ === 'feed') mapFeed(rec, c3, c4)
    else if (typ === 'poop') {
      const raw = `${c4} ${c6}`.trim()
      if (raw) rec.note = raw
      const c = poopColor(raw); if (c) rec.color = c
      const t = poopTexture(raw); if (t) rec.texture = t
      const a = poopAmount(raw); if (a) rec.amount = a
    } else if (typ === 'food') {
      if (c3) rec.food = c3
      const n = parseNum(c4)
      let note = c6
      if (n != null) { rec.grams = n; note = note ? `量 ${c4} ${note}` : `量 ${c4}` }
      else if (c4) note = note ? `${c4} ${note}` : c4
      if (note) rec.note = note
    } else if (typ === 'temp') {
      const n = parseNum(c3)
      if (n != null && n !== 0) rec.celsius = n
    } else if (typ === 'pump') {
      if (c3) rec.side = c3
      const n = parseNum(c4); if (n != null) rec.ml = n
    } else if (typ === 'medicine') {
      if (c3) rec.name = c3
      if (c4 && !isTs(c4)) rec.dose = c4
    } else if (typ === 'diaper') {
      rec.kind = '尿'
    }
    if (c6 && typ !== 'poop' && typ !== 'food') rec.note = rec.note ? `${rec.note} ${c6}` : c6
    rec.createdAt = rec.updatedAt = stampISO(date, tm, c5)
    out.push(rec)
  })
  return out
}

function headerIndex(header: string[]) {
  const m: Record<string, number> = {}
  header.forEach((h, i) => { m[h.trim()] = i })
  return m
}
function pick(idx: Record<string, number>, row: string[], ...names: string[]) {
  for (const n of names) {
    if (idx[n] != null) {
      const v = cell(row, idx[n])
      if (v) return v
    }
  }
  return ''
}

function parseNative(header: string[], rows: string[][], issues: string[]): RecordItem[] {
  const idx = headerIndex(header)
  const out: RecordItem[] = []
  rows.forEach((row, i) => {
    const line = i + 2
    const label = pick(idx, row, '类型')
    let typ = TYPE_FROM_LABEL[label] || (TYPE_LABEL[label] ? label : '')
    if (!typ) { issues.push(`第${line}行：无法识别的类型「${label}」，已跳过`); return }
    const date = normDate(pick(idx, row, '日期'))
    const tm = normTime(pick(idx, row, '时间'))
    if (!date || !tm) { issues.push(`第${line}行：日期或时间无效，已跳过`); return }
    const rec: RecordItem = { id: '', babyId: '', date, time: tm, type: typ as RecType }
    const cg = pick(idx, row, '照顾者'); if (cg) rec.caregiverName = cg
    const note = pick(idx, row, '备注'); if (note) rec.note = note
    if (typ === 'feed') {
      const mode = pick(idx, row, '方式'); if (mode) rec.mode = mode
      const side = pick(idx, row, '侧边'); if (side) rec.side = side
      const ml = parseNum(pick(idx, row, '奶量ml')); if (ml != null) rec.ml = ml
      const min = parseNum(pick(idx, row, '时长分钟')); if (min != null) rec.minutes = min
    } else if (typ === 'sleep' || typ === 'activity' || typ === 'bath' || typ === 'pump') {
      const min = parseNum(pick(idx, row, '时长分钟')); if (min != null) rec.minutes = min
      const scene = pick(idx, row, '场景'); if (scene) rec.scene = scene
      const side = pick(idx, row, '侧边'); if (side) rec.side = side
      const ml = parseNum(pick(idx, row, '奶量ml')); if (ml != null) rec.ml = ml
    } else if (typ === 'diaper') {
      const k = pick(idx, row, '尿布类型'); if (k) rec.kind = k
    } else if (typ === 'poop') {
      const c = pick(idx, row, '便便颜色'); if (c) rec.color = c
      const t = pick(idx, row, '便便性状'); if (t) rec.texture = t
      const a = pick(idx, row, '便便量'); if (a) rec.amount = a
    } else if (typ === 'food') {
      const f = pick(idx, row, '食物'); if (f) rec.food = f
      const g = parseNum(pick(idx, row, '重量g')); if (g != null) rec.grams = g
    } else if (typ === 'temp') {
      const n = parseNum(pick(idx, row, '体温℃')); if (n != null && n !== 0) rec.celsius = n
    } else if (typ === 'medicine') {
      const n = pick(idx, row, '药品'); if (n) rec.name = n
      const d = pick(idx, row, '剂量'); if (d) rec.dose = d
    } else if (typ === 'growth') {
      const h = parseNum(pick(idx, row, '身高cm')); if (h != null) rec.h = h
      const w = parseNum(pick(idx, row, '体重kg')); if (w != null) rec.w = w
      const hc = parseNum(pick(idx, row, '头围cm')); if (hc != null) rec.hc = hc
    } else if (typ === 'diary') {
      const t = pick(idx, row, '日记'); if (t) rec.text = t
    }
    rec.createdAt = rec.updatedAt = stampISO(date, tm, '')
    out.push(rec)
  })
  return out
}

function parseLegacyCsv(rows: string[][], issues: string[]): RecordItem[] {
  const out: RecordItem[] = []
  rows.forEach((row, i) => {
    let typ = cell(row, 5)
    typ = TYPE_LABEL[typ] ? typ : (TYPE_FROM_LABEL[typ] || '')
    if (!typ) { issues.push(`第${i + 2}行：缺少类型，已跳过`); return }
    const date = normDate(cell(row, 3))
    const tm = normTime(cell(row, 4))
    if (!date || !tm) { issues.push(`第${i + 2}行：日期或时间无效，已跳过`); return }
    const rec: RecordItem = { id: '', babyId: '', date, time: tm, type: typ as RecType }
    const cg = cell(row, 6); if (cg) rec.caregiverName = cg
    const d = cell(row, 7); if (d) rec.note = d
    rec.createdAt = rec.updatedAt = stampISO(date, tm, '')
    out.push(rec)
  })
  return out
}

export function parseRows(rows: string[][]): { format: string; records: RecordItem[]; issues: string[] } {
  const issues: string[] = []
  if (!rows.length) return { format: '', records: [], issues: ['文件是空的'] }
  if (isNativeHeader(rows[0])) return { format: 'native', records: parseNative(rows[0], rows.slice(1), issues), issues }
  if (isLegacyCsvHeader(rows[0])) return { format: 'legacy-csv', records: parseLegacyCsv(rows.slice(1), issues), issues }
  return { format: 'legacy', records: parseLegacy(rows, issues), issues }
}

export function parseCsvText(text: string): string[][] {
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1)
  const rows: string[][] = []
  let row: string[] = [], cur = '', inQ = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cur += '"'; i++ }
        else inQ = false
      } else cur += ch
    } else if (ch === '"') inQ = true
    else if (ch === ',') { row.push(cur); cur = '' }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = '' }
    else if (ch !== '\r') cur += ch
  }
  if (cur || row.length) { row.push(cur); rows.push(row) }
  return rows
}

export async function parseImportFile(file: File | { name: string; data: Uint8Array | string }): Promise<{ format: string; records: RecordItem[]; issues: string[] }> {
  const name = file.name.toLowerCase()
  let rows: string[][]
  if ('data' in file) {
    if (typeof file.data === 'string') rows = parseCsvText(file.data)
    else if (name.endsWith('.csv')) rows = parseCsvText(new TextDecoder().decode(file.data))
    else rows = readXlsxRows(file.data)
  } else if (name.endsWith('.csv') || file.type.includes('csv')) {
    rows = parseCsvText(await file.text())
  } else {
    rows = readXlsxRows(new Uint8Array(await file.arrayBuffer()))
  }
  const hint = name.endsWith('.csv') ? 'csv' : 'xlsx'
  // Yield so the busy spinner can paint before a large sync parse.
  await new Promise<void>(r => setTimeout(r, 0))
  const parsed = parseRows(rows)
  parsed.format = `${parsed.format}-${hint}`
  return parsed
}

export function buildPreview(parsed: { format: string; records: RecordItem[]; issues: string[] }, babyId: string, existing: RecordItem[]): ImportPreview {
  const exist = new Set(existing.filter(r => !r.deleted && (!babyId || r.babyId === babyId)).map(r => dedupKey(babyId, r)))
  const seen = new Set<string>()
  const importable: RecordItem[] = []
  let dup = 0
  const typeCounts: Record<string, number> = {}
  let dateFrom = '', dateTo = ''
  for (const rec of parsed.records) {
    typeCounts[rec.type] = (typeCounts[rec.type] || 0) + 1
    if (rec.date && (!dateFrom || rec.date < dateFrom)) dateFrom = rec.date
    if (rec.date && (!dateTo || rec.date > dateTo)) dateTo = rec.date
    const key = dedupKey(babyId, rec)
    if (seen.has(key) || exist.has(key)) { dup++; continue }
    seen.add(key)
    importable.push(rec)
  }
  const unrecognized = parsed.issues.filter(s => s.includes('已跳过')).length
  return {
    format: parsed.format,
    total: parsed.records.length + unrecognized,
    importable: importable.length,
    duplicate: dup,
    unrecognized,
    dateFrom,
    dateTo,
    typeCounts,
    duplicateNote: '相同宝宝、类型、日期、时间和主要内容视为重复，不会覆盖你已有的记录。',
    issues: parsed.issues.slice(0, 30),
    records: importable,
  }
}

function recStr(r: RecordItem, k: keyof RecordItem | string): string {
  const v = (r as any)[k]
  if (v == null || v === '') return ''
  return String(v)
}

function secretKey(k: string) {
  const l = k.toLowerCase()
  return l.includes('password') || l.includes('passphrase') || l.includes('secret') || l.includes('token')
}

export function recordExportRow(r: RecordItem, babyName: string, babyId: string, caregiver: string): string[] {
  const typ = TYPE_LABEL[r.type] || r.type
  return [
    recStr(r, 'babyName') || babyName, recStr(r, 'babyId') || babyId, typ, r.date, r.time,
    recStr(r, 'caregiverName') || caregiver,
    recStr(r, 'mode'), recStr(r, 'side'), recStr(r, 'ml'), recStr(r, 'minutes'),
    recStr(r, 'kind'), recStr(r, 'color'), recStr(r, 'texture'), recStr(r, 'amount'),
    recStr(r, 'food'), recStr(r, 'grams'), recStr(r, 'allergy'),
    recStr(r, 'celsius'), recStr(r, 'site'), recStr(r, 'name'), recStr(r, 'dose'),
    recStr(r, 'scene'), recStr(r, 'h'), recStr(r, 'w'), recStr(r, 'hc'),
    recStr(r, 'text'), recStr(r, 'note'), recStr(r, 'id'),
  ]
}

export function buildNativeXlsx(records: RecordItem[], babyName: string, babyId: string, caregiver: string): Uint8Array {
  const rows = [NATIVE_HEADERS, ...records.map(r => {
    const clean = { ...r }
    for (const k of Object.keys(clean)) if (secretKey(k)) delete (clean as any)[k]
    return recordExportRow(clean, babyName, babyId, caregiver)
  })]
  return writeXlsx(rows)
}

export function buildNativeCsv(records: RecordItem[], babyName: string, babyId: string, caregiver: string): string {
  const lines = [NATIVE_HEADERS.join(',')]
  for (const r of records) {
    const row = recordExportRow(r, babyName, babyId, caregiver).map(v => {
      if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`
      return v
    })
    lines.push(row.join(','))
  }
  return '\ufeff' + lines.join('\n')
}

export { bytesToBase64, base64ToBytes }

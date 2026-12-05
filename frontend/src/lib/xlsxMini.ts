import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate'

function colRow(ref: string): { c: number; r: number } {
  const m = ref.match(/^([A-Z]+)(\d+)$/i)
  if (!m) return { c: 0, r: 0 }
  let c = 0
  for (const ch of m[1].toUpperCase()) c = c * 26 + (ch.charCodeAt(0) - 64)
  return { c: c - 1, r: Number(m[2]) - 1 }
}

function decodeXml(s: string) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = []
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml))) {
    const texts = [...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => decodeXml(x[1]))
    out.push(texts.join(''))
  }
  return out
}

function parseSheet(xml: string, sst: string[]): string[][] {
  const rows: string[][] = []
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g
  let rm: RegExpExecArray | null
  while ((rm = rowRe.exec(xml))) {
    const rowXml = rm[1]
    const cells = [...rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g)]
    let line: string[] = []
    for (const c of cells) {
      const attrs = c[1] || c[3] || ''
      const body = c[2] || ''
      const ref = (attrs.match(/\br="([^"]+)"/) || [])[1] || ''
      const t = (attrs.match(/\bt="([^"]+)"/) || [])[1] || ''
      const { c: ci, r: ri } = ref ? colRow(ref) : { c: line.length, r: rows.length }
      while (rows.length <= ri) rows.push([])
      line = rows[ri]
      while (line.length <= ci) line.push('')
      let val = ''
      if (t === 's') {
        const v = (body.match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1]
        val = sst[Number(v)] || ''
      } else if (t === 'inlineStr' || t === 'str') {
        const texts = [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => decodeXml(x[1]))
        val = texts.join('') || decodeXml((body.match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1] || '')
      } else {
        val = decodeXml((body.match(/<v[^>]*>([\s\S]*?)<\/v>/) || [])[1] || '')
      }
      line[ci] = val.trim()
    }
  }
  return rows
}

export function readXlsxRows(data: Uint8Array): string[][] {
  const files = unzipSync(data)
  const names = Object.keys(files)
  const sstName = names.find(n => /sharedStrings\.xml$/i.test(n))
  const sst = sstName ? parseSharedStrings(strFromU8(files[sstName])) : []
  const sheetName = names.find(n => /xl\/worksheets\/sheet1\.xml$/i.test(n))
    || names.find(n => /xl\/worksheets\/sheet\d+\.xml$/i.test(n))
  if (!sheetName) return []
  return parseSheet(strFromU8(files[sheetName]), sst)
}

function cellName(c: number, r: number) {
  let s = ''
  let n = c + 1
  while (n > 0) {
    const rem = (n - 1) % 26
    s = String.fromCharCode(65 + rem) + s
    n = Math.floor((n - 1) / 26)
  }
  return s + String(r + 1)
}

function esc(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export function writeXlsx(rows: string[][]): Uint8Array {
  const sheetRows = rows.map((row, ri) => {
    const cells = row.map((val, ci) => {
      const ref = cellName(ci, ri)
      return `<c r="${ref}" t="inlineStr"><is><t>${esc(val ?? '')}</t></is></c>`
    }).join('')
    return `<row r="${ri + 1}">${cells}</row>`
  }).join('')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`
  const wb = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="记录" sheetId="1" r:id="rId1"/></sheets></workbook>`
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  return zipSync({
    '[Content_Types].xml': strToU8(types),
    '_rels/.rels': strToU8(rels),
    'xl/workbook.xml': strToU8(wb),
    'xl/_rels/workbook.xml.rels': strToU8(wbRels),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  }, { level: 6 })
}

export function bytesToBase64(u8: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < u8.length; i++) bin += String.fromCharCode(u8[i])
  return btoa(bin)
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, '')
  const bin = atob(clean)
  const u8 = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i)
  return u8
}

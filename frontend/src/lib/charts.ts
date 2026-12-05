import { REF } from './types'
import { nowHM, todayStr } from './utils'
import { state, currentGrowth, currentSleeping, aliveRecords } from './store'

export function sleepBlocks(day = todayStr()): [string, string][] {
  const rs = aliveRecords().filter(r => r.date === day && r.type === 'sleep')
  const ends = rs.filter(r => r.action === 'end')
  const blocks: [string, string][] = ends.map(r => [r.from || '', r.time])
  const sleeping = currentSleeping()
  if (sleeping && day === todayStr()) blocks.push([sleeping.start, nowHM()])
  return blocks.filter(([a, b]) => a && b)
}

export function sleepBarSVG(blocks: [string, string][]) {
  const W = 326, H = 58
  const x = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return 6 + (h * 60 + m) / 1440 * (W - 12)
  }
  let s = `<line x1="6" y1="42" x2="${W - 6}" y2="42" stroke="#DFECE4"/>`
  ;[0, 6, 12, 18, 24].forEach(h => {
    const px = 6 + h / 24 * (W - 12)
    s += `<line x1="${px}" y1="40" x2="${px}" y2="44" stroke="#B0C4B6"/><text x="${px}" y="${H - 2}" text-anchor="middle" font-size="9" fill="#8AA094">${h}时</text>`
  })
  blocks.forEach(([a, b]) => {
    s += `<rect x="${x(a)}" y="16" width="${Math.max(x(b) - x(a), 6)}" height="18" rx="6" fill="#6B8FC2" opacity=".85"/>`
  })
  if (currentSleeping()) s += `<circle cx="${x(nowHM())}" cy="25" r="4" fill="#3E6E9E"/>`
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto;display:block">${s}</svg>`
}

export function barSVG(vals: number[], labels: string[], fmt: (v: number) => string | number) {
  const W = 326, H = 140, pad = 28, gap = 8
  const max = Math.max(...vals, 1)
  const bw = (W - pad * 2 - gap * (vals.length - 1)) / vals.length
  let s = ''
  vals.forEach((v, i) => {
    const h = Math.max(4, (v / max) * (H - 48))
    const x = pad + i * (bw + gap)
    const y = H - 28 - h
    const on = i === vals.length - 1
    s += `<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="6" fill="${on ? '#4CAF7D' : '#A9C6B4'}"/>`
    s += `<text x="${x + bw / 2}" y="${y - 6}" text-anchor="middle" font-size="9" fill="#5F7368">${fmt(v)}</text>`
    s += `<text x="${x + bw / 2}" y="${H - 10}" text-anchor="middle" font-size="10" fill="#8AA094">${labels[i]}</text>`
  })
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto;display:block">${s}</svg>`
}

export function curveSVG() {
  const W = 326, H = 180, L = 28, R = 12, T = 14, B = 28
  const plotW = W - L - R, plotH = H - T - B
  const xOf = (m: number) => L + (m / 12) * plotW
  const yOf = (w: number) => T + plotH - ((w - 2) / 10) * plotH
  const poly = (arr: number[], color: string, fill = false) => {
    const pts = arr.map((w, i) => `${xOf(i)},${yOf(w)}`).join(' ')
    if (fill) {
      const area = `${xOf(0)},${yOf(2)} ${pts} ${xOf(12)},${yOf(2)}`
      return `<polygon points="${area}" fill="${color}" opacity=".35"/>`
    }
    return `<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
  }
  let s = ''
  // band p3-p97
  const band: string[] = []
  REF.p97.forEach((w, i) => band.push(`${xOf(i)},${yOf(w)}`))
  for (let i = 12; i >= 0; i--) band.push(`${xOf(i)},${yOf(REF.p3[i])}`)
  s += `<polygon points="${band.join(' ')}" fill="#DCE9E0"/>`
  s += poly(REF.p50, '#A9C6B4')
  const baby = currentGrowth().points
  if (baby.length) {
    const pts = baby.map(p => `${xOf(p.m)},${yOf(p.w)}`).join(' ')
    s += `<polyline points="${pts}" fill="none" stroke="#4CAF7D" stroke-width="2.5" stroke-linecap="round"/>`
    baby.forEach(p => {
      s += `<circle cx="${xOf(p.m)}" cy="${yOf(p.w)}" r="3.5" fill="#4CAF7D"/>`
    })
  }
  ;[0, 3, 6, 9, 12].forEach(m => {
    s += `<text x="${xOf(m)}" y="${H - 8}" text-anchor="middle" font-size="10" fill="#8AA094">${m}月</text>`
  })
  ;[3, 6, 9].forEach(w => {
    s += `<text x="4" y="${yOf(w) + 3}" font-size="9" fill="#8AA094">${w}</text>`
  })
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:auto;display:block">${s}</svg>`
}

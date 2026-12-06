import type { GrowthPoint } from './types'
import { REF } from './types'
import { MINT, baseAxis, withZoom } from './echarts-setup'
import { monthFloatAt } from './utils'

const JUMP_HINT = '<br/><span style="color:#4CAF7D">点击查看这天记录</span>'

const tooltip = {
  trigger: 'axis' as const,
  backgroundColor: '#fff',
  borderColor: MINT.line,
  textStyle: { color: MINT.text, fontSize: 12 },
  // Keep tooltip on screen long enough to read the jump hint on touch devices.
  confine: true,
}

const grid = { left: 36, right: 14, top: 32, bottom: 36, containLabel: false }

function dayBar(name: string, data: number[], color: string, unit: string) {
  return {
    name,
    type: 'bar',
    data: data.map(v => (v > 0 ? v : null)),
    itemStyle: { color, borderRadius: [4, 4, 0, 0] },
    barMaxWidth: 18,
    // Larger invisible hit area for finger taps.
    emphasis: { focus: 'series' as const },
    tooltip: { valueFormatter: (v: number) => (v == null ? '—' : `${v} ${unit}`) },
  }
}

function axisTooltipWithJump(unitFormatters: ((v: number) => string)[]) {
  return {
    ...tooltip,
    formatter: (params: any) => {
      const list = Array.isArray(params) ? params : [params]
      if (!list.length) return ''
      const axis = list[0]?.axisValueLabel ?? list[0]?.name ?? ''
      const lines = [`<div style="font-weight:600;margin-bottom:4px">${axis}</div>`]
      for (const p of list) {
        if (p == null || p.value == null || p.value === '') continue
        const fmt = unitFormatters[p.seriesIndex || 0]
        const val = fmt ? fmt(Number(p.value)) : String(p.value)
        const marker = p.marker || ''
        lines.push(`${marker}${p.seriesName} ${val}`)
      }
      lines.push(JUMP_HINT)
      return lines.join('<br/>')
    },
  }
}

export function hasSeriesData(...series: number[][]) {
  return series.some(s => s.some(v => Number(v) > 0))
}

export function feedTrendOption(labels: string[], ml: number[], counts: number[]) {
  return {
    color: [MINT.primary, MINT.blue],
    tooltip: axisTooltipWithJump([
      (v) => `${v} ml`,
      (v) => `${v} 次`,
    ]),
    legend: { top: 0, textStyle: { color: MINT.muted, fontSize: 11 }, itemWidth: 10, itemHeight: 8 },
    grid,
    dataZoom: withZoom(labels.length),
    xAxis: { type: 'category', data: labels, ...baseAxis, splitLine: { show: false } },
    yAxis: [
      { type: 'value', name: 'ml', nameTextStyle: { color: MINT.muted, fontSize: 10 }, ...baseAxis, minInterval: 1 },
      { type: 'value', name: '次', nameTextStyle: { color: MINT.muted, fontSize: 10 }, ...baseAxis, minInterval: 1, splitLine: { show: false } },
    ],
    series: [
      { ...dayBar('奶量', ml, MINT.primary, 'ml'), yAxisIndex: 0 },
      {
        name: '次数',
        type: 'line',
        yAxisIndex: 1,
        data: counts.map(v => (v > 0 ? v : null)),
        smooth: true,
        symbol: 'circle',
        symbolSize: 10,
        itemStyle: { color: MINT.blue },
        lineStyle: { width: 2, color: MINT.blue },
        tooltip: { valueFormatter: (v: number) => (v == null ? '—' : `${v} 次`) },
      },
    ],
  }
}

export function sleepTrendOption(labels: string[], hours: number[]) {
  return {
    color: [MINT.blue],
    tooltip: axisTooltipWithJump([(v) => `${v} 小时`]),
    grid,
    dataZoom: withZoom(labels.length),
    xAxis: { type: 'category', data: labels, ...baseAxis, splitLine: { show: false } },
    yAxis: { type: 'value', name: '小时', nameTextStyle: { color: MINT.muted, fontSize: 10 }, ...baseAxis },
    series: [dayBar('睡眠', hours, MINT.blue, '小时')],
  }
}

export function diaperPoopTrendOption(labels: string[], diapers: number[], poops: number[]) {
  return {
    color: [MINT.primarySoft, MINT.accent],
    tooltip: axisTooltipWithJump([
      (v) => `${v} 次`,
      (v) => `${v} 次`,
    ]),
    legend: { top: 0, textStyle: { color: MINT.muted, fontSize: 11 }, itemWidth: 10, itemHeight: 8 },
    grid,
    dataZoom: withZoom(labels.length),
    xAxis: { type: 'category', data: labels, ...baseAxis, splitLine: { show: false } },
    yAxis: { type: 'value', name: '次', nameTextStyle: { color: MINT.muted, fontSize: 10 }, ...baseAxis, minInterval: 1 },
    series: [
      { ...dayBar('尿布', diapers, MINT.primarySoft, '次'), stack: 'nappy', barMaxWidth: 18 },
      { ...dayBar('便便', poops, MINT.accent, '次'), stack: 'nappy', barMaxWidth: 18 },
    ],
  }
}

export function sleepTodayOption(blocks: [string, string][]) {
  const toMin = (t: string) => {
    const [h, m] = (t || '00:00').split(':').map(Number)
    return (h || 0) * 60 + (m || 0)
  }
  const data = blocks.map(([a, b]) => {
    const s = toMin(a)
    let e = toMin(b)
    if (e < s) e += 1440
    return { value: [s, e], itemStyle: { color: MINT.blue } }
  })
  return {
    tooltip: {
      trigger: 'item',
      formatter: (p: any) => {
        const [s, e] = p.value || []
        const fmt = (n: number) => `${String(Math.floor((n % 1440) / 60)).padStart(2, '0')}:${String((n % 1440) % 60).padStart(2, '0')}`
        return `睡眠 ${fmt(s)} – ${fmt(e)}`
      },
    },
    grid: { left: 8, right: 8, top: 16, bottom: 24 },
    xAxis: {
      type: 'value',
      min: 0,
      max: 1440,
      interval: 360,
      axisLabel: { color: MINT.muted, fontSize: 10, formatter: (v: number) => `${v / 60}时` },
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { lineStyle: { color: MINT.line } },
    },
    yAxis: { type: 'category', data: [''], axisLine: { show: false }, axisTick: { show: false }, axisLabel: { show: false } },
    series: [
      {
        type: 'custom',
        renderItem: (params: any, api: any) => {
          const start = api.value(0)
          const end = api.value(1)
          const y = api.coord([0, 0])[1]
          const x1 = api.coord([start, 0])[0]
          const x2 = api.coord([end, 0])[0]
          return {
            type: 'rect',
            shape: { x: x1, y: y - 10, width: Math.max(x2 - x1, 4), height: 20, r: 6 },
            style: { fill: MINT.blue, opacity: 0.85 },
          }
        },
        encode: { x: [0, 1], y: 0 },
        data,
      },
    ],
  }
}

export function growthLineOption(
  kind: 'h' | 'w' | 'hc',
  points: { m: number; v: number }[],
  showWeightBand = false,
) {
  const names = { h: '身高 cm', w: '体重 kg', hc: '头围 cm' }
  const series: any[] = []
  if (showWeightBand && kind === 'w') {
    const months = REF.p50.map((_, i) => i)
    series.push(
      {
        name: 'P3',
        type: 'line',
        data: months.map((m, i) => [m, REF.p3[i]]),
        lineStyle: { width: 0 },
        symbol: 'none',
        areaStyle: { color: 'transparent' },
        tooltip: { show: false },
        silent: true,
        stack: 'band',
      },
      {
        name: '参考范围',
        type: 'line',
        data: months.map((m, i) => [m, REF.p97[i] - REF.p3[i]]),
        lineStyle: { width: 0 },
        symbol: 'none',
        areaStyle: { color: MINT.band },
        tooltip: { show: false },
        silent: true,
        stack: 'band',
      },
      {
        name: 'P50',
        type: 'line',
        data: months.map((m, i) => [m, REF.p50[i]]),
        symbol: 'none',
        lineStyle: { color: MINT.primarySoft, width: 1.5 },
        itemStyle: { color: MINT.primarySoft },
      },
    )
  }
  series.push({
    name: names[kind],
    type: 'line',
    data: points.map(p => [p.m, p.v]),
    smooth: true,
    symbol: 'circle',
    symbolSize: 8,
    itemStyle: { color: MINT.primary },
    lineStyle: { color: MINT.primary, width: 2.5 },
  })
  return {
    color: [MINT.primary],
    tooltip: { ...tooltip, trigger: 'item' as const, formatter: (p: any) => {
      if (!p?.value) return ''
      const [m, v] = p.value
      return `${p.seriesName}<br/>${m} 月龄 ${v}`
    } },
    legend: { show: showWeightBand && kind === 'w', top: 0, textStyle: { color: MINT.muted, fontSize: 11 } },
    grid: { left: 40, right: 14, top: showWeightBand && kind === 'w' ? 32 : 16, bottom: 28 },
    xAxis: { type: 'value', name: '月龄', min: 0, max: 12, ...baseAxis, splitLine: { show: false } },
    yAxis: { type: 'value', scale: true, ...baseAxis },
    series,
  }
}

export function growthPointsFrom(
  recs: { date: string; h?: number; w?: number; hc?: number }[],
  birth?: string,
  runtimePts?: GrowthPoint[],
) {
  const byKind = { h: [] as { m: number; v: number }[], w: [] as { m: number; v: number }[], hc: [] as { m: number; v: number }[] }
  for (const r of recs) {
    const m = monthFloatAt(r.date, birth)
    if (r.h) byKind.h.push({ m, v: r.h })
    if (r.w) byKind.w.push({ m, v: r.w })
    if (r.hc) byKind.hc.push({ m, v: r.hc })
  }
  if (!byKind.w.length && runtimePts?.length) {
    byKind.w = runtimePts.map(p => ({ m: p.m, v: p.w }))
  }
  for (const k of ['h', 'w', 'hc'] as const) {
    byKind[k].sort((a, b) => a.m - b.m)
  }
  return byKind
}

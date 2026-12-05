import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  TooltipComponent,
} from 'echarts/components'

/** Tree-shaken ECharts: only bar/line + the components we actually use. */
use([
  CanvasRenderer,
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
])

export const MINT = {
  primary: '#4CAF7D',
  primarySoft: '#A9C6B4',
  accent: '#E3A94F',
  blue: '#6B8FC2',
  text: '#1F2E26',
  muted: '#8AA094',
  line: '#DFECE4',
  band: '#DCE9E0',
  bg: '#F2F9F4',
}

export const baseAxis = {
  axisLine: { lineStyle: { color: MINT.line } },
  axisTick: { show: false },
  axisLabel: { color: MINT.muted, fontSize: 10 },
  splitLine: { lineStyle: { color: MINT.line, type: 'dashed' as const } },
}

export function withZoom(categoryCount: number) {
  if (categoryCount < 14) return []
  return [
    { type: 'inside', zoomOnMouseWheel: false, moveOnMouseMove: true, preventDefaultMouseMove: false },
    { type: 'slider', height: 16, bottom: 4, borderColor: MINT.line, fillerColor: 'rgba(76,175,125,0.18)', handleSize: 12 },
  ]
}

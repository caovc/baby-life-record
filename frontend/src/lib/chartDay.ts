/** Resolve an ECharts series click dataIndex to a day string. */
export function dayFromChartIndex(days: string[], dataIndex: unknown): string | null {
  if (typeof dataIndex !== 'number' || !Number.isInteger(dataIndex)) return null
  if (dataIndex < 0 || dataIndex >= days.length) return null
  return days[dataIndex] || null
}

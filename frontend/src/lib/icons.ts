import { h, type Component } from 'vue'
import {
  HomeOutlined,
  FieldTimeOutlined,
  BarChartOutlined,
  StarOutlined,
  UserOutlined,
  CoffeeOutlined,
  SkinOutlined,
  MoonOutlined,
  ExperimentOutlined,
  FormOutlined,
  ColumnHeightOutlined,
  MedicineBoxOutlined,
  SafetyCertificateOutlined,
  UserSwitchOutlined,
  TeamOutlined,
  BellOutlined,
  DownloadOutlined,
  CloudOutlined,
  AlertOutlined,
  ToTopOutlined,
  EditOutlined,
  InboxOutlined,
  FireOutlined,
  InsuranceOutlined,
  SmileOutlined,
  SwapOutlined,
  EnvironmentOutlined,
  AppstoreOutlined,
  AudioOutlined,
  PictureOutlined,
  SnippetsOutlined,
} from '@antdv-next/icons'

/** Monochrome Ant Design icons — tint via CSS color / currentColor */
export const TabIcons = {
  home: HomeOutlined,
  timeline: FieldTimeOutlined,
  stats: BarChartOutlined,
  growth: StarOutlined,
  me: UserOutlined,
} as const

export const TypeIcons: Record<string, Component> = {
  feed: CoffeeOutlined,
  diaper: SkinOutlined,
  sleep: MoonOutlined,
  food: ExperimentOutlined,
  diary: FormOutlined,
  growth: ColumnHeightOutlined,
  vaccine: MedicineBoxOutlined,
  catchup: EditOutlined,
  smart: AudioOutlined,
  poop: InboxOutlined,
  spit: ToTopOutlined,
  temp: FireOutlined,
  medicine: InsuranceOutlined,
  bath: SmileOutlined,
  pump: SwapOutlined,
  activity: EnvironmentOutlined,
  more: AppstoreOutlined,
}

export const UiIcons = {
  smart: AudioOutlined,
  ocr: PictureOutlined,
  paste: SnippetsOutlined,
  vaccineBanner: SafetyCertificateOutlined,
  switchBaby: UserSwitchOutlined,
  caregivers: TeamOutlined,
  feedRemind: CoffeeOutlined,
  vaccineRemind: SafetyCertificateOutlined,
  sleepRemind: MoonOutlined,
  exportCsv: DownloadOutlined,
  cloudSync: CloudOutlined,
  alert: AlertOutlined,
  edit: EditOutlined,
  bell: BellOutlined,
} as const

export function iconNode(Comp: Component, size = 18, color?: string) {
  return () =>
    h(Comp as any, {
      style: {
        fontSize: `${size}px`,
        color: color || 'currentColor',
      },
    })
}

# 宝宝生活记录 0.3.18

- versionName: **0.3.18**
- versionCode: **22**
- 包名: `com.babylife.record`
- 基线: `origin/main` @ `7846f35`（Release 0.3.17）
- 本环境**未**本地编译 APK / tipa；安装包统一等 GitHub Actions。
- 未打 tag、未建 GitHub Release。

## 用户需求落地

### 1. 智能记录预览：类型对应表单组件

`SmartRecordPage` 预览卡片不再用纯文本框充当日期/时间/方式/奶量等字段。

- 日期、时间：`am-date-picker`（与补填/手动记录一致）
- 喂奶：方式 `am-selector`、亲喂侧别 + 分钟步进 / 瓶喂奶量步进
- 吸奶、尿布、睡眠、辅食、便便、吐奶、体温、用药、洗澡、活动：各自换成与 `RecordSheet` 同套的 selector / stepper / switch / 文本（药名剂量等）
- 日期旁有明显「今天」按钮，一键回到设备当地今天

### 2. 补填默认日期 = 当前查看日，并可回今天

- 快捷 FAB「补填」改为 `openCatchup(offStr(state.tlDay))`：时间线正在看哪天，补填日历就默认哪天（此前无参时总是昨天）
- 时间线标题旁「补填」原本已传 `dayStr`，保持不变
- 选日页与作业页都有「回到今天」；今天 = `todayStr()`（设备本地，Asia/Shanghai）

### 3. 汇总图表 → 时间线对应日

- ECharts 日聚合图（喂养 / 睡眠 / 尿布+便便）tooltip 增加「点击查看这天记录」
- 点击柱/折线点：`MintChart` 发 `dayClick` → `gotoTimelineDay` 切到时间线并设 `tlDay`
- 卡片下方补充「点柱可查看当天记录」提示，触摸设备可直接点柱跳转

## 版本入口

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **22**，versionName **0.3.18** |
| `build/config.yml` | 0.3.18 |
| `build/ios/Info.plist` / `Info.dev.plist` | 0.3.18 |
| `frontend/package.json` (+ lock) | 0.3.18 |
| `MePage` 页脚 | 0.3.18 |
| `README.md` | 当前版本 0.3.18 |

## 测试

已跑（`node --experimental-strip-types`）：

- `frontend/src/lib/chartDay.test.ts`
- `frontend/src/lib/duplicates.test.ts`
- `frontend/src/lib/smartParse.test.ts`
- `frontend/src/lib/smartVoiceEvent.test.ts`
- `frontend/src/lib/virtList.test.ts`
- `npx vue-tsc --noEmit` 通过

说明：`recordListRefresh.test.ts` 因 Node 无法加载 `@antdv-next/mobile` 的 `.css` 失败，属既有环境限制，非本版引入。

## 不回退

安全区、语音/国内厂商回退、坚果云增量同步、同日疑似重复、时间线铺到 tab 栏等 0.3.5–0.3.17 能力保持。

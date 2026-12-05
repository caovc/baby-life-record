# 宝宝生活记录 0.3.4

- 安装包: `dist-packages/baby-life-record-0.3.4.apk`（34,399,925 字节，约 32.8MB）
- versionName: 0.3.4
- versionCode: 8
- 包名: `com.babylife.record`
- ABI: arm64-v8a、x86_64
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.3
- 源码包: `dist-packages/baby-life-record-0.3.4-src.zip`（9,562,747 字节，约 9.1MB，241 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/` 和预览图目录）
- 预览: `previews-0.3.4/`（360×800、dpr 2）
- 构建时间: 2026-12-05 14:26（Asia/Shanghai）

本版在 0.3.3 功能之上，只做全 App 圆角与按钮形状统一，不改业务逻辑。

## 圆角规范（薄荷庭院）

| Token | 值 | 用于 |
| --- | --- | --- |
| `--radius-xs` / `borderRadiusXS` | 4px | code 微标 |
| `--radius-sm` / `borderRadiusSM` | 10px | Selector 芯片、Tag |
| `--radius-md` / `borderRadius` | 12px | **所有矩形按钮**（含 small/large）、输入框、TextArea、Segmented |
| `--radius-lg` / `borderRadiusLG` | 14px | Card、action-cell 网格、弹层顶圆角 |
| `--radius-xl` / `borderRadiusXL` | 16px | 大面板预留 |
| `shape="circle"` | 50% | 返回/翻日/翻月等图标钮，以及悬浮 FAB（有意圆形，不与文字按钮混用） |

根因：ConfigProvider 只设了 `borderRadius: 14`，antd small 按钮仍走默认 `--am-border-radius-sm ≈ 4px`，于是智能记录里「解析」偏圆、「删除」偏方。现已在 `App.vue` 补齐 SM/LG/XS/XL，并在 `theme.css` 强制矩形按钮统一 `--radius-md`。

实测（智能记录预览页）：`解析` 与 `删除` 的 computed `border-radius` 均为 **12px**。

## 改动页面 / 组件

- `frontend/src/App.vue`：主题半径档位
- `frontend/src/styles/theme.css`：CSS token + 按钮/输入/卡片/芯片/弹层统一
- `SmartRecordPage` / `CatchupPage` / `TimelinePage` / `StatsPage`：图标导航钮 `shape="rounded"` → `shape="circle"`
- `MePage`、`package.json`、`build/config.yml`、`build/android/app/build.gradle`：版本 0.3.4 / versionCode 8
- README：版本与圆角说明；`.gitignore` 增加 `_review/`

未改业务逻辑；未动 `.github/workflows`。

## 预览图

| 文件 | 内容 |
| --- | --- |
| 01-home.png | 首页（网格圆角） |
| 02-more-actions.png | 更多记录弹层 |
| 03-timeline.png | 时间线 + 圆形翻日钮 |
| 04-stats.png | 统计 |
| 05-growth-vaccine.png | 成长 / 疫苗 |
| 06-me-import-export.png | 我的 |
| 07-export-sheet.png | 导出 sheet |
| 08-smart-entry-paste.png | 智能记录粘贴入口 |
| 09-smart-paste-preview.png | **解析/删除圆角已对齐** |
| 10-smart-voice.png | 语音页 |
| 11-smart-screenshot.png | 截图页 |
| 12-catchup-pick-date.png | 补填选日期 |
| 13-catchup-header-align.png | 补填工作台 |

## 限制

- tipa / IPA 由 GitHub Actions（macOS）构建；本环境不能出可安装 tipa。CI YAML 由父代理单独修，本版提交不含 workflow 改动。
- APK 仍为 debug 签名；体积因离线中文 OCR 约 33MB。
- 浏览器预览不能验证真机语音 / OCR / 系统分享。

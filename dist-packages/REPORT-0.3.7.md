# 宝宝生活记录 0.3.7

- 安装包: `dist-packages/baby-life-record-0.3.7.apk`（38,202,743 字节，约 36.4MB）
- versionName: 0.3.7
- versionCode: 11
- 包名: `com.babylife.record`
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.6
- 源码包: `dist-packages/baby-life-record-0.3.7-src.zip`（9,637,698 字节，约 9.2MB；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、预览目录）
- 预览: `previews-0.3.7/`（多视口 + 滚动条容器核对；`metrics.json`）
- 构建时间: 2026-12-05 14:51（Asia/Shanghai）

本版只修 **滚动容器**：让主界面滚动条停在底栏上方，**不回退** 0.3.5 安全区 / tab 贴物理底，**不回退** 0.3.6 iOS Speech / Vision；不改业务逻辑，不改 `.github/workflows`。

## 根因

用户 iPhone 真机截图里，右侧滚动条画到了固定底栏右边并延伸到 Home 条。根因是 **滚动发生在文档（`html`/`body`）上**，不是内容区：

- `html, body, #app` 只有 `min-height: 100%` + `overflow-x: hidden`，`overflow-y` 仍可滚
- `.app-shell` 只有 `min-height: 100dvh`，不是铺满视口的 flex 列
- `.app-main` 只用 `padding-bottom` 躲开底栏，自己不滚动
- `.tabbar-wrap` 曾是 `position: fixed; bottom: 0`

因此 iOS 把滚动条轨道画成整屏，穿过 tab 栏。对比：`.catchup-page` 已是正确模式（外壳 `overflow: hidden` + 内部 `flex:1; min-height:0; overflow-y:auto`）。

## 正确行为（本版）

- **只有** `.app-main` 纵向滚动；滚动条轨道底边 = tab 栏顶边
- tab 栏仍贴屏幕物理底：背景经 `padding-bottom: var(--safe-bottom)` 铺进 Home/手势条；图标在安全区之上（0.3.5 约定）
- FAB 仍浮在内容上、在 tab 上方，不挡「今日记录」
- 文档 `html/body` 锁定，避免与 main 双滚动 / 橡皮筋

## 滚动结构改动

| 节点 | 改法 |
| --- | --- |
| `html, body, #app` | `height: 100%; overflow: hidden; overscroll-behavior: none`（用 `%` 便于 IME 缩窗，不用整页 `dvh` 锁死） |
| `#app > *` | 透传高度给 ConfigProvider → `.app-shell` |
| `.app-shell` | `height:100%; display:flex; flex-direction:column; overflow:hidden` |
| `.app-main` | **唯一**纵向滚动容器：`flex:1; min-height:0; overflow-y:auto; -webkit-overflow-scrolling:touch; overscroll-behavior-y:contain` |
| `.tabbar-wrap` | 由 `position:fixed` 改为 **文档流** `flex-shrink:0` + `padding-bottom: var(--safe-bottom)`，仍贴壳底、背景进安全区 |
| `.app-main-fab` / `--fab-clearance` | 改为约 72px（只躲 FAB；tab 已在流里占位） |
| `.setup-page` / `.boot-mask` | 在锁定壳内可滚 / 可撑满 |
| `useRemainingHeight` | 用 `.app-main` 的 `getBoundingClientRect().bottom` 算剩余高度，不再按 `window.innerHeight` 假装穿过底栏 |

补填页 / 智能记录页仍是 `position:fixed; inset:0; overflow:hidden` + 内部滚动（与 catchup 一致），不会整屏再滚一次。Sheet 继续用自身 `max-height` + `overflow-y:auto`。

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **11**，versionName **0.3.7** |
| `frontend/package.json` / `MePage` / `build/config.yml` / iOS Info*.plist | 0.3.7 |

## 预览验证（`previews-0.3.7/`）

红半透明带 = 模拟安全区（示意）。自动化 checks（各视口均为 true）：`tabFlushBottom`、`iconsAboveSafe`、`fabAboveTab`、`mainEndsAboveTab`、`documentLocked`、`mainIsScroller`。

关键证据（iPhone 13 Pro）：`.app-main` bottom = **759**，`.tabbar-wrap` top = **759**；`document.scrollingElement.scrollTop = 0`；`html/body overflow = hidden`。

| 文件 | 内容 |
| --- | --- |
| 01…se-375x667 | iPhone SE，sab=0 |
| 02…13pro-390x844 | iPhone 13 Pro，tab 贴底，main 止于 tab 顶 |
| 03…15pro-393x852 | Island |
| 04…360x800 / 05…412x915 | 安卓手势 |
| 06…landscape | 横屏 |
| 07…scroll-check | 滚到「今日记录」不压 FAB |
| 08…scrollbar | 故意撑高内容；滚动容器示意条止于 tab 顶（caption：底=759 / tab顶=759） |

## 限制

- 本环境不能产出可安装 tipa；iOS tipa 仍由 GitHub Actions macOS 构建。
- APK 仍为 debug 签名；体积含 Android 离线中文 OCR。
- 浏览器预览用注入的 `--sab` 模拟真机 inset；真机 WKWebView 滚动条为系统叠加样式，以「滚动容器高度止于 tab 顶」为准。
- 未打 tag / 未建 GitHub Release（留给父代理）。

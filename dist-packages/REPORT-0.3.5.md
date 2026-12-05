# 宝宝生活记录 0.3.5

- 安装包: `dist-packages/baby-life-record-0.3.5.apk`（38,201,923 字节，约 36.4MB）
- versionName: 0.3.5
- versionCode: 9
- 包名: `com.babylife.record`
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.4
- 源码包: `dist-packages/baby-life-record-0.3.5-src.zip`（9,613,694 字节，约 9.2MB，264 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、预览目录）
- 预览: `previews-0.3.5/`（多视口 + 安全区红带示意；`metrics.json`）
- 构建时间: 2026-12-05 14:38（Asia/Shanghai）

本版只修全面屏安全区 / 底栏 / FAB 遮挡，不改业务逻辑；保留 0.3.4 圆角规范与 0.3.3 功能。

## 根因

1. **iOS（Wails v3.1）**：`WailsViewController viewDidLayoutSubviews` 默认把 `WKWebView` 按 `safeAreaInsets` **内缩**。WebView 内 `env(safe-area-inset-*)` 常为 0。HTML tab 栏 `bottom:0` 只贴到 WebView 底，**背景到不了屏幕物理底**；若再注入窗口级 inset 又会双重留白。
2. **前端 tab 栏**：`am-tab-bar` 使用了 `fixed`，其 `.am-tab-bar-content` 再次 `position:fixed; bottom:0`，**逃出** `.tabbar-wrap` 的 `padding-bottom`，图标贴死屏幕底，Home 条压在文字上。`.tabbar-wrap` 的安全区 padding 形同虚设。
3. **FAB**：antd FloatButton 只叠加 `env(safe-area-inset-bottom)`；iOS 上 env=0 时，FAB 与「今日记录」行重叠。
4. **Android**：已是 edge-to-edge + `WindowInsets` → `--sab`；但曾把 **IME** 折进 `--sab`，键盘弹出时会撑高 tab 栏。刘海/挖孔需 `windowLayoutInDisplayCutoutMode=shortEdges`。

## 正确布局（用户明确要求）

- tab 栏 **贴屏幕物理底**（`position:fixed; bottom:0`）
- **背景**铺进 Home Indicator / 手势条区域，**不要**整栏抬高、底下留空
- 仅 **图标和文字** 用 `--safe-bottom` padding 上移
- 内容区与 FAB 留白避开 tab + inset；Sheet/页脚同理（chrome 可进 inset，可点区域在其上）

## 两端 inset 方案（避免重复叠加）

| 端 | 做法 |
| --- | --- |
| **iOS** | `build/ios/safe_area_edge.m`：构造时 swizzle `WailsViewController`，`viewDidLayoutSubviews` / `viewSafeAreaInsetsDidChange` / `didFinishNavigation` 后把 WebView **拉满 bounds（edge-to-edge）**，再把 `view.safeAreaInsets`（pt）写入 `--sat/--sab/--sal/--sar` 并派发 `baby-safe-area`。原生 UITabBar 路径不动（本 App 不用）。`Taskfile.yml` `compile:ios:link` 与 `project.pbxproj` 已链入该 `.m`。 |
| **Android** | 保持 `WindowCompat.setDecorFitsSystemWindows(false)` + 透明系统栏；`OnApplyWindowInsetsListener` 只取 `systemBars \| displayCutout`（**不含 IME**），密度换算后写入同一套 CSS 变量；`onPageFinished` 再注一次。`values-v28/v29` 增加 `shortEdges` 挖孔模式。 |
| **前端** | CSS：`--safe-*: max(env(safe-area-inset-*), var(--sa*))`，**取 max 不取和**，env 与原生同值时不会双倍。`am-tab-bar` 改为 `:fixed="false"`，图标留在 `.tabbar-wrap` 文档流里吃 padding。FAB：`--am-float-button-inset-block-end` 补 `max(0, var(--sab) - env(...))`，避免与 antd 已加的 env 重复。`frontend/src/lib/safeArea.ts` 听 `baby-safe-area`，仅在尚未被原生标记时用 CSS env 探测兜底。 |

## 改动文件

- `build/ios/safe_area_edge.m`（新）、`build/ios/Taskfile.yml`、`build/ios/project.pbxproj`、`Info.plist` / `Info.dev.plist`（版本）
- `build/android/.../MainActivity.java`、`res/values-v28/themes.xml`（新）、`values-v29/themes.xml`、`app/build.gradle`
- `frontend/src/App.vue`、`styles/theme.css`、`components/QuickFloat.vue`、`components/RecordSheet.vue`、`lib/safeArea.ts`（新）、`main.ts`、`pages/MePage.vue`
- `build/config.yml`、`frontend/package.json`、`README.md`
- 未改 `.github/workflows`；未改业务逻辑

## 预览验证（`previews-0.3.5/`）

红半透明带 = 模拟安全区（示意），不是底栏空隙。指标见 `metrics.json`：

| 文件 | 视口 | 核对 |
| --- | --- | --- |
| 01…se-375x667 | iPhone SE | sab=0，tab 贴底，图标贴底（无 Home 条） |
| 02…13pro-390x844 | iPhone 13 Pro | tab 底=844，图标底=810（=844-34），FAB 在 tab 内容之上 |
| 03…15pro-393x852 | Island | 同上，sat=59 |
| 04…360x800 | 安卓窄屏手势 | sab=24 |
| 05…412x915 | 安卓常见 | sab=20 |
| 06…landscape | 横屏 | 左右 sal/sar=47 |
| 07…scroll-check | 13 Pro 滚动 | 「今日记录」底 < FAB 顶，不再压住 |

自动化 checks（各视口）：`tabFlushBottom`、`iconsAboveSafe`、`fabAboveTab`、`fabNotOverTitle` 均为 true。

## 限制

- 本环境不能产出可安装 tipa；iOS tipa 仍由 GitHub Actions macOS 构建。`safe_area_edge.m` 已进入 `ios:package` 链接命令，CI tipa 会带上 edge-to-edge 修复。
- APK 仍为 debug 签名；体积含离线中文 OCR。
- 浏览器预览用注入的 `--sab` 模拟真机 inset；真机 WKWebView / 各安卓 OEM 手势条高度以原生注入为准。
- 未打 tag / 未建 GitHub Release（留给父代理）。

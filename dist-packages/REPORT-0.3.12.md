# 宝宝生活记录 0.3.12

- 安装包: `dist-packages/baby-life-record-0.3.12.apk`（38,214,129 字节，约 36.4MB）
- versionName: 0.3.12
- versionCode: 16
- 包名: `com.babylife.record`
- minSdk: 21，targetSdk: 36
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.11
- 源码包: `dist-packages/baby-life-record-0.3.12-src.zip`（9,616,213 字节，约 9.2MB，249 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、`_bench/`、`previews/`、`previews-*`、`_proto_extract/`、`local.properties`）
- 预览: `previews-0.3.12/01-me-sync-fail.png`（我的 · 同步失败，居中 toast，中文长文换行）、`previews-0.3.12/02-me-sync-ok.png`（我的 · 同步成功）
- 构建时间: 2026-12-05 15:28（Asia/Shanghai）

本版修 **iOS 配置坚果云后点「立即同步」出现 `no app state stored`，以及 toast 黑底胶囊压住「导入记录」**。**不回退** 0.3.5–0.3.11。不改 `.github/workflows`。未打 tag、未建 GitHub Release。本环境不能产出可安装 tipa。

## 根因（已验证，未被推翻）

用户截图：toast「读取本地失败：no app state stored」，叠在「导入记录」一行；「上次同步」与截图时间同为 15:22。

1. **`StorageService.SyncNow` 先 `LoadState()`**：空库时 `babystore.ErrEmpty` 原文是 `no app state stored`，被拼进「读取本地失败：」。坚果云设置在 `dataDir` 的独立 json，所以设置能保存、SQLite 却可以没有 `app_state`。**已在代码中确认。**

2. **前端 `initStorage` 硬开关错误**：`frontend/src/lib/store.ts` 用 `window.wails?.invoke || window.babyRemind` 判断是否走原生后端。`babyRemind` 只在安卓注入；Wails v3 运行时是 `window._wails.invoke`，iOS WKWebView 走 `webkit.messageHandlers.external`，**不一定有** `window.wails.invoke`。条件失败 → `usingBackend=false` → **跳过 Bootstrap** → `save()` 不写 SQLite；但「我的」页仍可通过 bindings 调 `SaveCloudSettings` / `SyncNow`。于是同步读到空库。这与「iPhone 每次安装都要重新建档、安卓不会」是同一根因（安卓有 `window.wails`，能 Bootstrap）。**已验证。**

3. **`syncNow()` 失败也写 `lastSyncAt`**：`res.ok === false` 时仍 `state.sync.lastSyncAt = new Date().toISOString()` 再 `save()`，所以失败也会显示「上次 今天 …」。**已验证。**

4. **toast `position: 'bottom'`**：被底栏/安全区顶到「导入记录」上；长英文不换行。**已验证。**

另：`ensure()` 在 `Open` 失败时 `return nil` 会吞掉错误——已顺手改为 `return err`（仍保留 `s.store = st`，因 `Open` 在 corrupt 路径可能返回可用 Store）。

## 修法

### 1. 存储检测（所有平台）

- 只要 bindings 的 `Bootstrap` 可用就走后端；**去掉**安卓专用 `window.wails` / `babyRemind` 硬开关。
- Bootstrap Call 失败且确实没有原生桥（浏览器预览）时才回退内存预览。
- `hasNativeBridge()` 识别 `_wails` / `wails` / `webkit.messageHandlers.external` / `babyRemind` / `babySmart`，仅用于 Call 失败时的回退判断。

### 2. SyncNow 空库 + 内存底稿

- 签名改为 `SyncNow(localStateJSON string)`；前端每次把当前内存 state 一并交给后端。
- `LoadState` 为 `ErrEmpty` 且坚果云配置完整：**不报失败**，用内存底稿或空文档，从云端分片 / 旧版 `backup.blr.enc` 拉取并合并（重装恢复正路）。
- 本地与云端都空：中文提示「本地和云端都没有可同步的档案，请先建档或检查坚果云目录与口令」。
- 同步前若 `usingBackend`，先尝试 `SaveState`，避免只存在内存里的档案丢失。

### 3. 中文错误 / 上次同步 / toast

- `internal/syncflow.UserFacingErr`：对用户只出中文，不拼 Go 英文串（含 `no app state stored`）。
- 仅 `res.ok` 时更新 `lastSyncAt`；失败只写 `lastSyncResult`。
- toast 改为 `position: 'center'`，限制宽度、允许换行；CSS 兼顾安全区。不再压住底部列表和 tab。

### 4. 测试

- `internal/syncflow`：空本地 + seed / 空文档、优先 SQLite、corrupt 传播、空本地合并云端分片、中文错误不泄漏英文。
- `internal/cloudbackup.TestEmptyLocalRecoversFromCloudShard`：空本地从 WebDAV 分片恢复宝宝与记录；失败路径不预先写成功 `lastSyncAt`。

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **16**，versionName **0.3.12** |
| `frontend/package.json` / package-lock / `MePage` / `build/config.yml` / iOS Info.plist / Info.dev.plist / README | 0.3.12 |

## aapt2 / 签名核对

```
package: name='com.babylife.record' versionCode='16' versionName='0.3.12'
minSdkVersion:'21' targetSdkVersion:'36'
native-code: 'arm64-v8a' 'x86_64'
Signer: C=US, O=Android, CN=Android Debug
```

构建命令：`wails3 task android:package:fat`（release 变体 + debug 签名）。

## 安装与验证建议

1. iPhone：TrollStore **覆盖安装**（不要先卸载），打开「我的」确认档案还在；配好坚果云后点「立即同步」——空库时应拉云端或合并，不应再出现 `no app state stored`。
2. 故意失败（错口令等）时，「上次同步」时间不应被刷新；toast 应在屏幕中央、长文可换行。
3. 安卓：`adb install -r dist-packages/baby-life-record-0.3.12.apk`，确认建档 / 同步仍正常。

## 已知限制

- APK 仍为 debug 签名；体积含 Android 离线中文 OCR。
- 本环境未产出 tipa；iOS 需 Mac CI / 本机 tipa 脚本。
- 若云端也无分片且本机未建档，会明确提示先建档或检查目录口令（这是预期，不是 bug）。

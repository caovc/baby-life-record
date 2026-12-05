# 宝宝生活记录 0.3.11

- 安装包: `dist-packages/baby-life-record-0.3.11.apk`（38,208,870 字节，约 36.4MB）
- versionName: 0.3.11
- versionCode: 15
- 包名: `com.babylife.record`
- minSdk: 21，targetSdk: 36
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.10
- 源码包: `dist-packages/baby-life-record-0.3.11-src.zip`（9,610,981 字节，约 9.2MB，246 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、`_bench/`、预览目录、`local.properties`）
- 预览: `previews-0.3.11/10-smart-voice.png`（智能记录 · 语音；文案「即将打开系统语音输入」，不再用「没有语音识别服务」当主句）
- 构建时间: 2026-12-05 15:18（Asia/Shanghai）

本版修 **安卓智能记录在 iQOO / 国内 ROM 上仍提示「没有语音识别服务」**，并扩展为适配国内厂商系统语音路径。**不回退** 0.3.5–0.3.10（安全区 / tab 贴底、内容区滚动、iOS Speech/Vision、tipa `-fobjc-arc`、性能优化、0.3.9 系统界面回退基础）。不改解析逻辑，不改 `.github/workflows`。未打 tag、未建 GitHub Release。本环境不能产出可安装 tipa。

## 根因（0.3.10 上仍失败）

用户确认已装 **0.3.10**。0.3.9/0.3.10 虽增加了 `ACTION_RECOGNIZE_SPEECH` 回退，但仍把：

1. `SpeechRecognizer.isRecognitionAvailable()`
2. `queryIntentActivities(ACTION_RECOGNIZE_SPEECH)`

当 **硬开关**：两者都空就直接 error「未检测到可用的系统语音识别…」。vivo / iQOO 等国内 ROM 常不登记标准 `RecognitionService`，且 Jovi / 讯飞也不一定暴露可查询的 `RECOGNIZE_SPEECH` Activity（再叠加 Android 11+ 包可见性），于是查询为空 → 硬拒绝。

即便走到 `speechMode=system_ui`，前端文案是「这台手机**没有应用内语音识别服务**，将打开系统语音输入界面」——用户会理解成失败。

## 修法

### 1. 检测与尝试顺序（`BabySmartBridge`）

**不再**因查询为空而拒绝 `startSpeech()`。顺序：

1. **应用内 `SpeechRecognizer`**
   - `Settings.Secure.voice_recognition_service`（跳过华为常见不可绑定的 `FakeRecognitionService`）
   - `PackageManager.queryIntentServices(RecognitionService)` 得到的组件
   - 已安装时的已核实组件：`com.xiaomi.mibrain.speech/.asr.AsrService`、`com.google.android.googlequicksearchbox/...GoogleRecognitionService`
   - 默认 `createSpeechRecognizer(activity)`（**即使** `isRecognitionAvailable()==false`）
2. **系统语音输入 UI**：`startActivityForResult(ACTION_RECOGNIZE_SPEECH)`；`query` 为空也照样 try/catch `ActivityNotFoundException`；必要时对已安装 OEM 包 `setPackage` 再 resolve。
3. **只有两步都失败** 才提示：本机没有可用的系统语音接口 → 去设置启用语音识别/输入，或改用粘贴、截图。

`capabilities()`：安卓侧 `speech` 恒为可尝试（`true`）；`speechMode` 为 `inapp` / `system_ui` / `try_direct`；增加 `tryDirect`、`oemSpeechHint`。前端不再因空查询先 toast 拦截。

主动 `stopSpeech` 时设置 `suppressUiFallback`，避免 `ERROR_CLIENT` 误再开系统界面。

### 2. 文案

- 回退 / 尝试系统界面：**「即将打开系统语音输入。」**（不再用「没有语音识别服务」当主句）
- `SmartRecordPage.vue`：`system_ui` / `try_direct` 同上；真失败才引导设置 / 粘贴 / 截图

### 3. Manifest `<queries>`（仅核实过的包名）

Intent：`RecognitionService`、`RECOGNIZE_SPEECH`（保留）

Package：

| 包名 | 用途 / 来源 |
| --- | --- |
| `com.google.android.googlequicksearchbox` | Google 语音（有 GMS 时） |
| `com.iflytek.speechsuite` | 讯飞语音引擎（vivo / OPPO 常见） |
| `com.iflytek.speechcloud` | 讯飞云引擎（公开 issue / 崩溃栈） |
| `com.vivo.agent` | Jovi 语音（iQOO / vivo） |
| `com.vivo.assistant` | Jovi 助手 |
| `com.xiaomi.mibrain.speech` | 小米语音识别 |
| `com.miui.voiceassist` | 小爱 / MIUI 语音助手 |
| `com.coloros.speechassist` | OPPO Breeno（旧） |
| `com.coloros.speechassist.engine` | ColorOS 语音引擎 |
| `com.heytap.speechassist` | OPPO / 一加 / 真我 Breeno（新） |
| `com.huawei.vassistant` | 华为小艺（可见性）；其 `FakeRecognitionService` **不绑定** |

未接入华为 HMS ML Kit ASR SDK（需 AGC / 大体积依赖）；未编造厂商私有 Intent。

### 4. 各 OEM 实际接线情况

| 厂商 | 已接线 | 未能核实 / 限制 |
| --- | --- | --- |
| vivo / iQOO | 包可见性 + 尝试 create / RECOGNIZE_SPEECH；Jovi 包名 | Jovi 未必暴露可 bind 的 RecognitionService；仍可能只走到系统 UI 或最终失败 |
| 小米 / HyperOS | `voice_recognition_service` + 文档化 `AsrService` ComponentName | 部分机型 bind 失败需 UI 回退 |
| OPPO / 一加 / 真我 | Breeno / 讯飞包可见性 + 标准路径 | 无公开稳定的第三方可 bind ASR 组件名 |
| 华为 / 荣耀 | 包可见性；跳过 `FakeRecognitionService`；标准 Intent 尝试 | 第三方常无法 bind 小艺 Fake 服务；HMS ASR 需单独 SDK，本版未集成 |
| 通用 | `Settings.Secure.voice_recognition_service` 泛化路径 | 企业管控 / 卸掉语音引擎时仍会失败 |

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **15**，versionName **0.3.11** |
| `frontend/package.json` / package-lock / `MePage` / `build/config.yml` / iOS Info.plist / Info.dev.plist / README | 0.3.11 |

## aapt2 / 签名核对

```
package: name='com.babylife.record' versionCode='15' versionName='0.3.11'
minSdkVersion:'21' targetSdkVersion:'36'
uses-permission: RECORD_AUDIO …
queries: RecognitionService, RECOGNIZE_SPEECH, 上述 OEM packages
Signer: C=US, O=Android, CN=Android Debug
```

构建命令：`wails3 task android:package:fat`（release 变体 + debug 签名）。

## 预览（`previews-0.3.11/`）

| 文件 | 说明 |
| --- | --- |
| `10-smart-voice.png` | 智能记录 · 语音；示意「即将打开系统语音输入」（标注非安装包内 UI） |

## 限制 / iQOO 上仍可能失败的情况

- 机型 **既不能** bind 任何 RecognitionService，**也没有** 能处理 `ACTION_RECOGNIZE_SPEECH` 的 Activity（精简 ROM、关掉语音引擎、或厂商只给系统应用用）时，两步尝试后仍会失败；需用户在系统设置启用语音识别 / 语音输入，或改用粘贴、截图。
- 华为小艺 `FakeRecognitionService` 对第三方不可 bind；未集成 HMS ASR。
- 系统 UI 路径一般无 partial；部分 OEM 语音界面可能要求联网；解析仍在本地。
- 本环境是 Linux，不能出 tipa；未虚构 tipa。未打 tag / 未建 GitHub Release。

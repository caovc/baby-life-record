# 宝宝生活记录 0.3.9

- 安装包: `dist-packages/baby-life-record-0.3.9.apk`（38,204,594 字节，约 36.4MB）
- versionName: 0.3.9
- versionCode: 13
- 包名: `com.babylife.record`
- minSdk: 21，targetSdk: 36
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.8
- 源码包: `dist-packages/baby-life-record-0.3.9-src.zip`（9,607,201 字节，约 9.2MB，247 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、预览目录、`local.properties`）
- 预览: `previews-0.3.9/10-smart-voice.png`（智能记录 · 语音；示意 `speechMode=system_ui` 提示）
- 构建时间: 2026-12-05 14:59（Asia/Shanghai）

本版只修 **安卓智能记录语音误报「没有系统语音识别」**，**不回退** 0.3.5 安全区 / tab 贴物理底、**不回退** 0.3.6 iOS Speech / Vision、**不回退** 0.3.7 内容区滚动、**不回退** 0.3.8 tipa `-fobjc-arc` 单独编译；不改解析逻辑，不改 `.github/workflows`。未打 tag、未建 GitHub Release。本环境不能产出可安装 tipa。

## 根因

`BabySmartBridge.capabilities()` / `startSpeech()` 把 `SpeechRecognizer.isRecognitionAvailable()` 当硬开关。该 API **只认** 登记了 `android.speech.RecognitionService` 的服务。国内手机（华为等无 GMS、或部分小米 / OPPO / vivo）键盘能语音输入，却常返回 `false`，于是直接拒绝并 emit error。

Manifest 原先只有 RecognitionService 的 `<queries>`，缺少 `RecognizerIntent.ACTION_RECOGNIZE_SPEECH`，Android 11+ 包可见性下查询系统语音输入界面也会偏严。

前端 `SmartRecordPage.vue` 在 `speech===false` 时文案是「请在已安装的 iPhone 或 Android App 里使用」——用户已经在安装包内时会误导。

## 修法

### 1. 能力检测（`capabilities()`）

不再只看 `isRecognitionAvailable()`：

- `hasRecognitionService()` → 原 API（应用内 `SpeechRecognizer`）
- `canHandleRecognizeSpeechIntent()` → `PackageManager.queryIntentActivities(ACTION_RECOGNIZE_SPEECH)`（API 33+ 用 `ResolveInfoFlags`）
- `speech = service || intentUi`

额外字段（与 iOS 桥兼容；iOS 仍返回自己的 `platform`/`speechOnDevice`）：

```json
{
  "speech": true|false,
  "ocr": true,
  "offlineParse": true,
  "speechOnDevice": false,
  "platform": "android",
  "speechMode": "inapp"|"system_ui"|"none"
}
```

### 2. 启动与回退（`startSpeech()`）

- 有 RecognitionService → 应用内 `SpeechRecognizer`（原路径，含 partial）
- 无服务、但能处理 `ACTION_RECOGNIZE_SPEECH` → `startActivityForResult` 打开 **系统语音输入界面**（requestCode `SPEECH_UI_REQUEST=7102`），结果经现有 `baby-smart` 事件以 `type=final` 回前端
- 两者都没有 → 真实原因提示（未检测到服务 / 无可处理界面；请到系统设置启用，或改用粘贴、截图）
- 应用内路径 `createSpeechRecognizer` 失败，或少数硬错误（`ERROR_AUDIO` / `ERROR_SERVER`）且系统 UI 可用时，再回退一次系统界面（并发 `notice`）

`MainActivity.onActivityResult` 转发 `SPEECH_UI_REQUEST` → `babySmart.onSpeechUiResult`。

### 3. Manifest `<queries>`

增加：

```xml
<intent>
    <action android:name="android.speech.action.RECOGNIZE_SPEECH" />
</intent>
```

保留原有 `RecognitionService` 查询。

### 4. 前端文案（`SmartRecordPage.vue`）

- 已有 `window.babySmart` 且 `speech===false`：提示「未检测到可用的系统语音识别。请到系统设置里启用「语音识别 / 语音输入」，或改用粘贴、截图。」——**不再**说「请到安装包里用」
- 无桥（浏览器预览）才保留「请在已安装的 … App 里使用」
- `platform===android` 且 `speechMode===system_ui`：启动前说明将打开系统语音输入界面
- 截图 OCR 在有桥但 `ocr===false` 时同样改为设备侧原因，不推安装包

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **13**，versionName **0.3.9** |
| `frontend/package.json` / package-lock / `MePage` / `build/config.yml` / iOS Info.plist / README | 0.3.9 |

## aapt2 / 签名核对

```
package: name='com.babylife.record' versionCode='13' versionName='0.3.9'
minSdkVersion:'21' targetSdkVersion:'36'
native-code: 'arm64-v8a' 'x86_64'
uses-permission: RECORD_AUDIO …
Signer: C=US, O=Android, CN=Android Debug
```

构建命令：`wails3 task android:package:fat`（release 变体 + debug 签名）。

## 预览（`previews-0.3.9/`）

| 文件 | 说明 |
| --- | --- |
| `10-smart-voice.png` | 智能记录 · 语音；示意 `speechMode=system_ui` 时的系统界面回退提示（标注非安装包内 UI） |

## 限制 / 已知仍可能无语音的机型

- 若设备 **既没有** RecognitionService **也没有** 能处理 `ACTION_RECOGNIZE_SPEECH` 的 Activity（极精简 ROM、企业管控关掉语音、或未装任何语音引擎），`speech` 仍为 false；需用户在系统设置启用语音识别 / 语音输入，或改用粘贴、截图。
- 系统 UI 回退路径一般 **没有** partial 结果，需说完并确认后才一次返回。
- 部分 OEM 的系统语音界面仍可能要求联网；解析本身仍在本地，不会把记录送到我们的云端。
- 本环境是 Linux，不能出 tipa；未虚构 tipa。未打 tag / 未建 GitHub Release。

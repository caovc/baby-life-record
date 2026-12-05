# 宝宝生活记录 0.3.6

- 安装包: `dist-packages/baby-life-record-0.3.6.apk`（38,202,894 字节，约 36.4MB）
- versionName: 0.3.6
- versionCode: 10
- 包名: `com.babylife.record`
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.5
- 源码包: `dist-packages/baby-life-record-0.3.6-src.zip`（9,633,674 字节，约 9.2MB，266 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、预览目录）
- 预览: `previews-0.3.6/`（智能记录：粘贴 / 语音 / 截图）
- 构建时间: 2026-12-05 14:43（Asia/Shanghai）

本版把智能记录的 **语音** 与 **截图 OCR** 接到 **iOS 系统能力**（Speech + Vision），接口与安卓 `BabySmartBridge` 对齐；**不回退** 0.3.5 安全区 / tab 贴底，不改业务解析逻辑，不改 `.github/workflows`。

## iOS 桥：实现与注入

### 文件

- 新：`build/ios/baby_smart_bridge.m`
- 链接：`build/ios/Taskfile.yml` 的 `compile:ios:link` 增加 `SMART_M=build/ios/baby_smart_bridge.m`，并链入 `-framework Speech -framework Vision`（保留原有 `safe_area_edge.m` 与 AVFoundation 等）
- Xcode：`build/ios/project.pbxproj` 同步加入 `baby_smart_bridge.m` 与 Speech / Vision / AVFoundation

### 注入方式

1. `__attribute__((constructor))` 在加载时 swizzle `WailsViewController` 的 `webView:didFinishNavigation:` 与 `viewDidAppear:`（与 `safe_area_edge.m` 链式共存，不互相覆盖业务）。
2. 取到 `WKWebView` 后：
   - 向 `configuration.userContentController` 注册 `WKScriptMessageHandler`，名 **`babySmart`**（弱引用代理，避免循环引用）
   - `evaluateJavaScript` 注入 `window.babySmart`，方法签名与安卓一致：
     - `capabilities()` → JSON 字符串
     - `requestMic()` / `startSpeech()` / `stopSpeech()` / `ocrBase64(b64)`
   - 同步返回形状对齐安卓；实际工作通过 `webkit.messageHandlers.babySmart.postMessage(...)` 进原生
3. 结果仍用 `window.dispatchEvent(new CustomEvent('baby-smart',{detail:{type,text,message}}))`，`type` 含 `partial` / `final` / `error` / `ocr` / `denied`，以及 iOS 联网回退时的 `notice`。

### capabilities

```json
{"speech":true|false,"ocr":true,"offlineParse":true,"speechOnDevice":true|false,"platform":"ios"}
```

前端据此在 iOS 且非离线语音时提示联网回退；安卓不带 `platform`/`speechOnDevice`，行为不变。

## 语音（SFSpeechRecognizer）

- Locale：`zh-CN`（失败再试 `zh_CN`）
- **优先离线**：若 `supportsOnDeviceRecognition`，设 `requiresOnDeviceRecognition = YES`
- **否则联网回退**：不静默失败；`notice` 事件 + 前端文案说明「解析仍在本地、不上传到我们的云」
- 麦克风：`AVAudioSession` record 权限；拒绝 → `denied`，提示去系统设置
- 语音识别授权：`SFSpeechRecognizer requestAuthorization`；拒绝同样 `denied`
- 音频：`AVAudioEngine` input tap → `SFSpeechAudioBufferRecognitionRequest`，支持 partial；停止时若有 partial 再发 `final`

### 离线中文语音限制（真机）

- `supportsOnDeviceRecognition` 取决于 **系统版本 + 机型 + 是否已下载中文语音识别资源**
- 公开资料与实测经验：简体中文稳定离线多见于 **较新的 iOS（常见为 iOS 17+）且设备已装对应语言包**；更早系统或未下载资源时会走联网识别
- App 最低版本仍为 **iOS 15.0**；不支持离线时自动回退联网，并在界面说明

## OCR（Vision）

- `VNRecognizeTextRequest`，`recognitionLevel = accurate`，`usesLanguageCorrection = YES`
- `recognitionLanguages = [zh-Hans, en-US]`，设备端识别，不走应用云
- `ocrBase64` 解码后异步识别，结果经 `baby-smart` 的 `ocr` 事件回前端（与安卓 ML Kit 路径一致）

## 权限文案（Info.plist / Info.dev.plist）

已写入中文用途说明（去掉 Wails「录视频」模板句）：

| Key | 用途 |
| --- | --- |
| `NSSpeechRecognitionUsageDescription` | 智能记录语音转文字，优先本地 |
| `NSMicrophoneUsageDescription` | 智能记录语音输入，不上传录音到我们的服务器 |
| `NSPhotoLibraryUsageDescription` | 从相册选截图，设备上识字后本地解析 |
| `NSCameraUsageDescription` | 拍摄宝宝头像等本机照片 |

`CFBundleShortVersionString` / `CFBundleVersion` → **0.3.6**。TrollStore entitlements **未**加额外条目（Speech/Vision 不需要额外 entitlement）。

## 前端

- `SmartRecordPage.vue`：无原生能力时不再写「仅真机 / ML Kit」安卓口吻；改为 iPhone/Android 系统能力说明
- 语音/截图 lead 文案标明 iOS Speech/Vision 与 Android 系统语音/ML Kit
- 处理 `notice`；iOS 非离线语音时提示联网回退
- 解析逻辑 `parseSmartText` **未改**

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **10**，versionName **0.3.6** |
| `frontend/package.json` / `MePage` / `build/config.yml` / iOS Info*.plist | 0.3.6 |

## 验证建议

1. **Android**：`adb install -r dist-packages/baby-life-record-0.3.6.apk` → 智能记录粘贴/语音/截图仍可用；tab 仍贴物理底。
2. **iOS（真机 tipa / 开发包）**：首次点语音应弹出麦克风 + 语音识别权限；允许后说话出现 partial/final → 预览 → 确认写入。
3. 拒绝权限应出现去系统设置的说明，不崩溃。
4. 选相册截图应本地 OCR；无字/失败可改字或粘贴。
5. 不支持离线中文语音的设备应看到联网回退说明，解析仍本地。
6. 回归：0.3.5 安全区、0.3.4 圆角、导入导出。

## 预览（`previews-0.3.6/`）

| 文件 | 内容 |
| --- | --- |
| 08-smart-entry-paste.png | 粘贴 + 解析预览 |
| 09-smart-paste-preview.png | 同上 |
| 10-smart-voice.png | 语音 tab（浏览器无系统 Speech，提示装包使用） |
| 11-smart-screenshot.png | 截图 tab（文案含 Vision / ML Kit） |

## 限制

- 本环境不能产出可安装 tipa；iOS tipa 仍由 GitHub Actions macOS + `scripts/build-tipa-on-mac.sh` 构建。`baby_smart_bridge.m` 已进入 `ios:package` 链接命令。
- 浏览器预览没有 `window.babySmart`，语音/OCR 不可用；粘贴解析可用。
- 离线中文语音依赖系统是否提供 on-device 模型，不能保证所有 iOS 15+ 设备离线。
- APK 仍为 debug 签名；体积含 Android 离线中文 OCR。
- 未打 tag / 未建 GitHub Release（留给父代理）。

# 宝宝生活记录 0.3.8

- 安装包: `dist-packages/baby-life-record-0.3.8.apk`（38,202,730 字节，约 36.4MB）
- versionName: 0.3.8
- versionCode: 12
- 包名: `com.babylife.record`
- minSdk: 21，targetSdk: 36
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.7
- 源码包: `dist-packages/baby-life-record-0.3.8-src.zip`（9,642,850 字节，约 9.2MB，268 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、预览目录、`local.properties`）
- 构建时间: 2026-12-05 14:55（Asia/Shanghai）

本版只修 **iOS tipa CI 的 `compile:ios:link` MRC/weak 编译失败**，**不回退** 0.3.5 安全区 / tab 贴物理底、**不回退** 0.3.6 iOS Speech / Vision、**不回退** 0.3.7 内容区滚动；不改业务逻辑，不改 `.github/workflows` 权限。未打 tag、未建 GitHub Release。本环境不能产出可安装 tipa。

## 根因

0.3.6 增加的 `build/ios/baby_smart_bridge.m` 使用了 ARC 才合法的写法：

- `@property (nonatomic, weak) id<WKScriptMessageHandler> target;`
- `@property (nonatomic, weak) WKWebView *webView;`
- `__weak typeof(self) weakSelf = self;`（约 264、372 行）

`build/ios/Taskfile.yml` 的 `compile:ios:link` 原先用一次 `clang` 把 `main.m`、`safe_area_edge.m`、`baby_smart_bridge.m` 和 Go c-archive 一起编译并链接。clang 默认是 MRC（Manual Reference Counting），于是报：

```
error: cannot synthesize weak property in file using manual reference counting
```

`scripts/build-tipa-on-mac.sh` 本身不直接调 clang，而是走 `wails3 task ios:package`，因此会命中同一条 Taskfile 命令。0.3.6 / 0.3.7 的 tipa CI（例如 Actions run 47490510817）因此失败；Android APK 不受影响。

核对过 `main.m`（只用 `@autoreleasepool` + `UIApplicationMain`）和 `safe_area_edge.m`（`strong` 属性与 method swizzle，无 `retain`/`release`）后，**没有**给整个工程开 ARC，避免改到未按 ARC 审查过的默认编译路径。

## 修法

在 `compile:ios:link` 里拆成两步：

1. **单独编译** `baby_smart_bridge.m` 为 `.o`，加上 `-c -fobjc-arc`（其余标志仍是 `-target` / `-isysroot`）：
   ```
   xcrun -sdk {{.IOS_SDK}} clang -c -fobjc-arc -target {{.IOS_TARGET}} -isysroot {{.SDK_PATH}} \
     -o "{{.BIN_DIR}}/baby_smart_bridge.o" build/ios/baby_smart_bridge.m
   ```
2. **再链接** `main.m`、`safe_area_edge.m`（不加 `-fobjc-arc`，保持默认 MRC）和上述 `.o`，以及原来的系统 frameworks 与 `-Wl,-force_load` Go 归档。

这样 weak 属性与 `__weak` 在 ARC 编译单元里合成/插入 retain/release，链接时与 MRC 目标文件可以共存，macOS CI 上不会再出现该错误。

额外：`build/ios/project.pbxproj` 为 `baby_smart_bridge.m` 加了文件级 `COMPILER_FLAGS = "-fobjc-arc"`，以免走 `task ios:xcode` 生成工程时同样按 MRC 编译。tipa CI 实际走的是 Taskfile 的 clang，不依赖这份 pbxproj。`scripts/build-tipa-on-mac.sh` 无需改命令，因为它不直接编译 `.m`。

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **12**，versionName **0.3.8** |
| `frontend/package.json` / package-lock / `MePage` / `build/config.yml` / iOS Info*.plist / README | 0.3.8 |

## 限制

- 本环境是 Linux，不能真正用 `xcrun` 出 tipa；链接命令已按 macOS CI 可过的方式改好，需等 GitHub Actions macOS 跑 `scripts/build-tipa-on-mac.sh` 验证。未虚构 tipa。
- APK 仍为 debug 签名；体积含 Android 离线中文 OCR。
- 未打 tag / 未建 GitHub Release。

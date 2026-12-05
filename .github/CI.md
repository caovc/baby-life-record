# 自动构建

推送到 `main`、打开 Pull Request、打 `v*` 标签，或手动 Run workflow 时会启动：

- **Build APK**：在 Ubuntu 上执行 `wails3 task android:package:fat`，产物作为 Artifact 上传；打标签时附加到 GitHub Release。
- **Build TIPA**：在 GitHub 托管的 macOS 运行器上执行 `scripts/build-tipa-on-mac.sh`（Xcode + `ldid` 做 TrollStore 用的 ad-hoc 签名，不需要 Apple 开发者账号）。这是在 Mac 上打的真实 tipa，不是在 Linux 上伪造的安装包。若 Xcode/`ldid`/Wails iOS 构建失败，该任务会失败，不会上传空包或假包。

本机安装：`adb install -r` 安装 APK；tipa 用 TrollStore 在受支持的 iOS 版本上打开安装。

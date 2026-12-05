# 自动构建

仓库：[caovc/baby-life-record](https://github.com/caovc/baby-life-record)（默认私有）。

只有推送 `v*` 标签时才会启动 APK 和 TIPA 编译。推送到 `main`、其他分支上的提交、Pull Request、以及手动 Run workflow 都不会启动这两项：

- **Build APK**：在 Ubuntu 上执行 `wails3 task android:package:fat`，产物作为 Artifact 上传；打标签时附加到 GitHub Release。未设置 `ANDROID_KEYSTORE_FILE` 时，用仓库里的 `build/android/dev.keystore` 做开发签名（口令 `android`，别名 `androiddebugkey`），每次构建证书相同，可以覆盖安装。这不是上架用的上传密钥。已经装过旧证书包的手机，换到这把签名后要先卸载一次。
- **Build TIPA**：在 GitHub 托管的 macOS 运行器上执行 `scripts/build-tipa-on-mac.sh`（Xcode + `ldid` 做 TrollStore 用的 ad-hoc 签名，不需要 Apple 开发者证书）。TrollStore 按包名 `com.babylife.record` 覆盖安装，不校验一套会随构建机器变化的开发证书，所以没有 APK 那种签名冲突。这是在 Mac 上打的真实 tipa，不是在 Linux 上伪造的安装包。若 Xcode/`ldid`/Wails iOS 构建失败，该任务会失败，不会上传空包或假包。

装 tipa：用 TrollStore 在受支持的 iOS 版本上打开安装（公开资料大致为 iOS 14.0b2–16.6.1、16.7 RC、17.0；16.7.x 除该 RC 以及 17.0.1 以上一般不行）。

用 Apple Development 证书打可直接安装的 **Build IPA** 仍保留，但仅手动触发，需要仓库 Secrets（`IOS_CERTIFICATE_P12`、`IOS_CERTIFICATE_PASSWORD`、`IOS_PROVISIONING_PROFILE`）。默认不跑。

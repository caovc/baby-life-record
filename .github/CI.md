# 自动构建

仓库：[caovc/baby-life-record](https://github.com/caovc/baby-life-record)（默认私有）。

推送到 `main`、打开 Pull Request、打 `v*` 标签，或手动 Run workflow 时会启动：

- **Build APK**：在 Ubuntu 上执行 `wails3 task android:package:fat`，产物作为 Artifact 上传；打标签时附加到 GitHub Release。
- **Build IPA**：在 macOS 运行器上用 **Apple Development（测试/开发）证书** 执行 `scripts/build-ipa-dev-on-mac.sh`，打出可在已注册 iPhone 上安装的 `.ipa`。缺少签名 Secrets 时任务会失败，不会上传空包或假包。

TrollStore 用的 **Build TIPA**（`ldid` ad-hoc）改为仅手动触发，不再随每次推送运行。

## iOS 签名 Secrets

在仓库 Settings → Secrets and variables → Actions 中添加：

- `IOS_CERTIFICATE_P12`：Apple Development 证书导出的 `.p12` 的 base64
- `IOS_CERTIFICATE_PASSWORD`：该 `.p12` 的密码
- `IOS_PROVISIONING_PROFILE`：开发用 `.mobileprovision` 的 base64（必须包含要安装那台 iPhone 的 UDID）
- 可选 `IOS_CODESIGN_IDENTITY`：例如 `Apple Development: Your Name (TEAMID)`；不填则自动挑选钥匙串里的 Apple Development 身份

导出示例（在 Mac 上）：

```bash
base64 -i dev.p12 | pbcopy          # 贴到 IOS_CERTIFICATE_P12
base64 -i app.mobileprovision | pbcopy
```

或使用 GitHub CLI：

```bash
base64 -i dev.p12 | gh secret set IOS_CERTIFICATE_P12
gh secret set IOS_CERTIFICATE_PASSWORD
base64 -i app.mobileprovision | gh secret set IOS_PROVISIONING_PROFILE
```

安装：用 Finder、Apple Configurator、Xcode 或 Sideloadly / `ideviceinstaller` 装到手机；第一次到「设置 → 通用 → VPN 与设备管理」里信任该开发者。免费 Apple ID 的开发证书一般约 7 天有效，付费开发者账号一般为 1 年。

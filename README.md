# 宝宝生活记录

Wails v3 + Vue 3 + Ant Design Mobile（`@antdv-next/mobile`）实现的「薄荷庭院」风格宝宝生活记录 App。

演示宝宝：小满（女，2026-04-03 出生）。数据存在 `localStorage` key `bb_tracker_demo_v1`。

## 本地运行（前端）

```bash
cd frontend
npm install
npm run dev          # Vite 开发服，默认 http://127.0.0.1:9245
# 或
npm run build && npm run preview
```

## Wails 桌面 / 移动端

```bash
# 需安装 wails3、Go 1.26+
wails3 doctor
wails3 generate bindings
wails3 dev           # 桌面开发
wails3 task android:package:fat   # Linux/macOS/Windows → APK
# iOS / TrollStore tipa（仅 macOS + Xcode + ldid，无需开发者账号）：
./scripts/build-tipa-on-mac.sh
```

## 安装包

- APK（已构建）：`dist-packages/baby-life-record-0.1.0.apk`
  - package: `com.babylife.record`
  - 含 `arm64-v8a` + `x86_64`
  - 使用 Android **debug keystore** 签名（可测装，不可上架 Play）
  - 安装：`adb install -r dist-packages/baby-life-record-0.1.0.apk`
- TrollStore `.tipa`（**不需要**苹果付费开发者账号）
  - **本机（Linux）无法产出真实 tipa**：Wails iOS 需要 macOS + 完整 Xcode 的 `xcrun`/`iphoneos` SDK 才能编出 ARM64 设备二进制；本环境已验证 `xcrun` 不存在。
  - 在 Mac 上打包：`./scripts/build-tipa-on-mac.sh`
  - 产物路径约定：`dist-packages/baby-life-record-0.1.0.tipa`
  - 签名：`ldid -Sentitlements-trollstore.plist`（ad-hoc / fake sign），再 zip 成 `Payload/*.app` → `.tipa`
  - 安装：把 tipa 传到已装 TrollStore 的设备，用 TrollStore 打开安装
  - TrollStore 公开支持范围（请以官方 README 为准）：约 iOS 14.0b2–16.6.1、16.7 RC (20H18)、17.0；**不支持** 16.7.x（除该 RC）与 17.0.1+

## 存储与云备份
- 主数据：Go + SQLite（应用私有目录），不再用 localStorage 作为主存储
- 云备份：坚果云 WebDAV，本地加密后上传（「我的」页配置）

## 功能

已实现：首页汇总/疫苗横幅/快捷记录/睡眠进行中；时间线翻日与筛选、编辑与撤销；统计日/周/月与 SVG 图；成长指标/曲线/里程碑/疫苗打卡；我的提醒开关、重置演示数据、**真实导出 CSV**。

占位（与原型一致 toast）：切换/添加宝宝、照顾者共享、云同步开关（仅本地开关）、日记照片上传。

## 原型参考

`prototype-reference.html`（勿改原附件；本仓库内为副本）。

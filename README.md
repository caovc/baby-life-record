# 宝宝生活记录

家庭用的宝宝生活记录 App，界面是「薄荷庭院」风格（主色 `#4CAF7D`）。技术栈为 [Wails](https://wails.io) v3.1 + Vue 3 + [Ant Design Mobile](https://antdv-next.github.io/mobile/)（`@antdv-next/mobile`）。

当前版本 **0.3.20**（`versionCode` 24），包名 `com.babylife.record`。仓库默认私有：[caovc/baby-life-record](https://github.com/caovc/baby-life-record)。

## 功能

- 多宝宝档案：昵称、头像；记录按宝宝隔离
- 记录类型：喂奶、睡眠、尿布、便便、辅食、吐奶、体温、用药、洗澡、吸奶、活动、日记、身高体重、疫苗等
- 首页汇总与快捷入口、悬浮按钮、补填某一天（先草稿再批量保存）
- 时间线：左右翻日、日历跳转、滑动编辑/删除、虚拟列表
- 统计与成长：按日/周/月汇总，图表使用 ECharts
- 疫苗：计划与实际接种日、自定义疫苗、到期提醒
- 照顾者共享：坚果云 WebDAV，记录先在本地用 scrypt + AES-GCM 加密再上传，按 UUID 合并；邀请文案不含应用密码和备份口令
- 导入：旧版 App 导出的无表头 xlsx，以及本应用导出的 xlsx / CSV。先预览条数、日期范围、类型和重复，确认后写入当前宝宝，重复不会再写一遍
- 导出：Excel 或 CSV，真机先存到系统「下载」再打开分享菜单；不含密码和备份口令，导出的表可以再导回来
- 智能记录：语音（系统语音识别）、截图（端侧中文 OCR）或粘贴，本地解析日期/时间/类型/用量，预览修改后再保存。不会把记录送到云端大模型
- 界面圆角统一：按钮 / 输入框 / 卡片 / 标签使用同一套半径档位，避免「胶囊主按钮 + 方框小按钮」混用
- 全面屏适配：刘海 / Dynamic Island / Home 条 / 安卓手势与三键导航；tab 栏背景铺到屏幕底，图标与 FAB 让开安全区；主界面只在内容区滚动，滚动条不穿过底栏
- 本地通知（喂奶/睡眠等）；部分国产系统可能还需允许自启动并关闭电池优化

数据存在本机 SQLite，不再用 `localStorage` 做主存储。

## 安装包

安装包和源码包在 [Releases](https://github.com/caovc/baby-life-record/releases) 下载，不会放进 Git 仓库。

- **APK**：fat 包（`arm64-v8a` + `x86_64`），开发签名固定为仓库里的 `build/android/dev.keystore`，可测装，不可上架商店。GitHub 每次打出来的证书相同，可以 `adb install -r` 覆盖。从更早的、每次签名都不同的包换过来时，需要先卸载一次。安装：`adb install -r baby-life-record-0.3.20.apk`。0.3.20：荣耀等不支持 color-mix() 的 WebView 上，弹层、对话框和选择器恢复实色底，不再透出页面。0.3.19：时间线选日期可一键回到今天。0.3.18：智能记录预览用类型表单、补填默认跟当前查看日并可回今天、统计图点击跳时间线。0.3.17：疑似重复只认同一天，时间线写明日期；列表铺到标签栏，加号盖在清单上。0.3.16：删除记录后清单马上更新；智能识别没写单位也会提取数量。0.3.15：GitHub 构建改用固定开发签名，之后的包可以覆盖安装。保留 0.3.5–0.3.14 的安全区、滚动、iOS Speech/Vision、tipa ARC、性能优化、国内厂商语音、增量同步、连续录入和时间线收起。Android 仍用系统语音 + ML Kit；因内置离线中文 OCR，体积约 33MB+。
- **TrollStore tipa**：不需要苹果开发者证书。用 TrollStore 在支持的系统上打开安装。公开资料大致为 iOS 14.0b2–16.6.1、16.7 RC、17.0；16.7.x 除该 RC 以及 17.0.1 以上一般不行。请以 [TrollStore](https://github.com/opa334/TrollStore) 说明为准。

## GitHub Actions

只有推送 `v*` 标签时才会自动构建 APK 和 TIPA。推送到 `main` 或其他分支不会编译：

- **Build APK**：Ubuntu 上执行 `wails3 task android:package:fat`，产物作为 Artifact；打标签时挂到 Release
- **Build TIPA**：macOS 运行器执行 `scripts/build-tipa-on-mac.sh`（Xcode + `ldid`）。这是在 Mac 上打的真实 tipa；失败时不会上传空包或假包

开发证书打可直接安装的 IPA 工作流仍保留，仅手动触发，需要仓库 Secrets。说明见 [`.github/CI.md`](.github/CI.md)。构建记录：[Actions](https://github.com/caovc/baby-life-record/actions)。

## 本地运行

前端预览：

```bash
cd frontend
npm install
npm run dev          # 默认 http://127.0.0.1:9245
```

桌面开发与出包（需 Go 1.26+、Node、[Wails v3](https://wails.io)）：

```bash
wails3 doctor
wails3 dev
wails3 task android:package:fat    # APK，Linux / macOS / Windows 均可
```

TrollStore tipa 只能在 macOS + 完整 Xcode + `ldid`（`brew install ldid`）上打：

```bash
./scripts/build-tipa-on-mac.sh
# 产物：dist-packages/baby-life-record-<版本>.tipa
```

用户导出的原始表放在 `_fixtures/`，该目录已加入 `.gitignore`，请勿提交。

## 限制

- APK 仍是 debug 签名；也仍带有 Wails 模板里的部分权限（相机、定位、生物识别等）
- 浏览器预览里，头像不落盘，导出不会写入系统「下载」；语音和截图识别需要 iPhone / Android 安装包里的系统能力
- 系统通知、下载目录和分享菜单需要在手机上再确认一次

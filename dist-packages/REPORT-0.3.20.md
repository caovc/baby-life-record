# 宝宝生活记录 0.3.20

- versionName: **0.3.20**
- versionCode: **24**
- 包名: `com.babylife.record`
- 基线: `origin/main` @ `e794946`（v0.3.19）
- 本环境**未**本地编译 APK / tipa；安装包由标签 `v0.3.20` 触发 GitHub Actions。

## 改动

荣耀、华为系统 WebView（`com.hihonor.webview`，常见 Chromium 111 以下）不计算 `color-mix()`。组件库用它绘制弹层、对话框和选择器底色，计算失败时背景被丢掉，页面从浮层透出来。

启动时用和库相同的浅色公式探一次。只有结果不是不透明白，才给 `html` 加上 `am-no-color-mix`，改用实色。当前 Chrome / Safari 探测为白，仍走库里的 `color-mix()`。

## 版本入口

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **24**，versionName **0.3.20** |
| `build/config.yml` | 0.3.20 |
| `build/ios/Info.plist` / `Info.dev.plist` | 0.3.20 |
| `frontend/package.json` (+ lock) | 0.3.20 |
| `MePage` 页脚 | 0.3.20 |
| `README.md` | 当前版本 0.3.20 |

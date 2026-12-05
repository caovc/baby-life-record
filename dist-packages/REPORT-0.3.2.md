# 宝宝生活记录 0.3.2

- APK: `dist-packages/baby-life-record-0.3.2.apk`（20,487,878 字节，约 19.5MB；debug 签名；`versionCode` 6，`versionName` 0.3.2；`com.babylife.record`；ABI：arm64-v8a + x86_64；标签「宝宝生活记录」）
- 源码包: `dist-packages/baby-life-record-0.3.2-src.zip`（9,550,706 字节，约 9.1MB，234 个文件；已排除 `node_modules`、`frontend/dist`、`jniLibs`、Android/Gradle 构建产物、`bin`、APK、预览图、`.task`）
- 预览: `previews-0.3.2/`（约 360px 宽、设备像素比 2，贴近窄屏真机）
- aapt2 已核对 versionCode / versionName / ABI。本版保留 0.3.1 全部能力（滑动操作、新记录类型、FloatButton、补填、虚拟列表、ECharts 统计、自定义疫苗等）。

## 改了什么

1. **全局自适应**：在约 360px 宽屏幕上检查并收紧首页、更多记录弹层、补填、时间线、统计、成长、疫苗、我的。文字换行而不是溢出格子或顶满；快捷入口固定 3 列，避免 4 列时最后一行只剩一格。长文案「身高体重」在更多记录弹层里可完整落在格子中；补填页把它单独做成通栏按钮，不再孤单掉在最后一行左侧。疫苗「计划/实际」日期改为 `2026/04/04` 并不再从中间折断。底部导航、FloatButton、弹层继续避开安全区。
2. **「吐奶」图标**：由警笛 `AlertOutlined` 改为向上箭头 `ToTopOutlined`，更接近吐奶/溢奶，不再像报警。
3. **去掉图标后的实心色块**：快捷入口、更多记录弹层、补填添加记录网格改为线图标 + 白底细描边圆角卡片，用很轻的图标颜色区分类型，不再在图标身后铺一块饱和色板。
4. **时间线日历选日**：点中间日期标题（带日历图标）打开官方 `am-calendar`，可一次跳到任意一天；左右翻天仍保留。不能选未来日期，也不能早于宝宝出生日期。
5. **去掉全文「·」分隔符**：时间线标题、记录摘要、统计、疫苗、首页提示、Toast、通知标题、分享邀请文案等，间隔号都改成空格。未改代码里的小数点或乘号。
6. **CSV 导出 + 系统分享**：先写入系统「下载」目录，再弹出系统分享菜单。

## 自适应策略

- 内容栏仍最大 480px，`viewport-fit=cover`，尊重安全区。
- 类型入口用公共组件 `ActionGrid.vue`：三列等宽网格，格子 `minmax(0, 1fr)`，标签可换行；窄屏（≤359px）略缩小字号和内边距。
- 补填 12 个常用类型走 3×4 网格，身高体重用通栏按钮，避免 13 项在 3 或 4 列下都剩一格的尴尬布局。
- 列表描述使用 `word-break: keep-all`，日期用斜杠并带不换行空格，虚拟列表疫苗行高改为 96px，避免「计划 2026-」折到下一行或被裁切。
- 时间线日期标题允许换行，右侧保留「补填」和翻天按钮。

## 图标色块

- 不再给 `.qi` 铺 `META.cl` 实心底。卡片为白底 + `#E4EEE7` 细边 + 14px 圆角；图标使用 Outlined 单色（喂奶绿、睡眠蓝、便便琥珀等），饱和度比原来的色板低。
- FloatButton 仍是薄荷主色圆钮，本身不是格子里的色块，未改成第二套图标库。

## CSV 落盘路径与分享实现

- 文件名：`baby-records-YYYY-MM-DD.csv`（日期为本地当天）。
- Android 10+：经 `MediaStore.Downloads` 写入公共「下载」目录（`RELATIVE_PATH=Download`），不需要存储权限。
- Android 9 及以下：写入 `Environment.DIRECTORY_DOWNLOADS`，用已有 FileProvider（新增 `external-path`：`Download/`）分享；`WRITE_EXTERNAL_STORAGE` 仅 `maxSdkVersion=28`。
- 写好后立刻 `ACTION_SEND` + `createChooser`，可发到微信、邮箱、网盘等。Toast：`已保存到「下载/文件名」，并打开系统分享菜单`。
- 桥：`window.babyShare.saveAndShareCsv(fileName, csv)`（`BabyShareBridge.java`）。
- 浏览器预览没有该桥时：优先 Web Share API；否则触发下载，并说明浏览器无法写入系统「下载」，真机才会保存并分享。
- CSV 内容仍是记录列表（id、宝宝、时间、类型、照顾者、摘要/详情）。应用密码和备份口令不在记录状态里，导出时也会丢掉名称含 `password` / `passphrase` / `secret` / `token` 的字段。`TestExportCSVOmitsSecrets` 覆盖这一点。

## 测试

- `go test ./internal/...` 全部通过（含新建的导出脱敏测试）。
- 前端 `vue-tsc` + Vite production 构建通过。
- aapt2：`versionCode=6`，`versionName=0.3.2`，`native-code: arm64-v8a x86_64`。

## 预览清单（`previews-0.3.2/`，窄屏 360×800）

| 文件 | 内容 |
| --- | --- |
| 01-home-grid.png | 首页快捷网格：线图标、无实心色块、3 列对齐 |
| 02-more-actions.png | 更多记录弹层：吐奶改为向上箭头；身高体重完整落在格子里；无色块 |
| 03-timeline-no-dot.png | 时间线标题「12月5日 周六 今天」，摘要如「便便 黄 软 中」「瓶喂 150 ml」，无「·」 |
| 04-timeline-calendar.png | 点日期标题打开日历，未来日期不可选 |
| 05-catchup-pick-date.png | 补填选日期 |
| 06-catchup-grid.png | 补填 3×4 网格 + 通栏「身高体重」，无孤独的最后一格 |
| 07-me-export.png | 「导出并分享 CSV」入口 |
| 08-export-toast.png | 浏览器预览下的下载提示（真机为保存到下载并打开分享） |
| 09-vaccine-dates.png | 已接种列表：实际/计划日期完整显示，自定义标记不被折进日期 |

预览用的是 localStorage 示例记录，界面文案和聚合都由真实逻辑算出。系统分享菜单只能在真机/模拟器上弹出，浏览器里只能截到下载提示。

## 限制

- 不虚构 iOS tipa/IPA；Linux 无法出安装包。Mac 脚本仍在 `scripts/build-tipa-on-mac.sh`。
- 无真机验证：状态栏、系统通知、以及「保存到下载 + 系统分享」需在手机上再点一次确认。国内 ROM 通知可能仍需允许自启动并关闭电池优化。
- 浏览器预览里头像不落盘；CSV 在浏览器里不会进入系统「下载」目录。
- APK 仍带有 Wails 模板里的部分权限（相机、定位、生物识别等）。
- 还是 debug 签名，用 `adb install -r` 覆盖安装即可。

# 宝宝生活记录 0.3.3

- 安装包: `dist-packages/baby-life-record-0.3.3.apk`（34,400,779 字节，约 32.8MB）
- versionName: 0.3.3
- versionCode: 7
- 包名: `com.babylife.record`
- ABI: arm64-v8a、x86_64
- 签名: 未提供自定义 keystore 时，release 使用 debug 签名，可用 `adb install -r` 覆盖 0.3.2
- 源码包: `dist-packages/baby-life-record-0.3.3-src.zip`（9,605,449 字节，约 9.2MB，256 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/` 和用户原始导出表）
- 预览: `previews-0.3.3/`（360×800、dpr 2）
- 构建时间: 2026-12-05 14:16（Asia/Shanghai）

体积比 0.3.2 大约 19.5MB 增加，主要是本地中文 OCR（ML Kit）原生库。安装包超过 25MB 附件上限，建议用网盘或 GitHub Release 发送。

## 本版功能

### 1. 导入旧版 xlsx / 本应用导出表

入口在「我的 → 导入记录」，系统选文件，支持旧版无表头 xlsx，以及本应用导出的 xlsx、csv。导入前先预览条数、日期范围、类型统计、无法识别行、将跳过的重复数，确认后才写入当前宝宝档案。

写入规则：新 UUID、当前宝宝、`createdAt`/`updatedAt` 用记录时间、不走 10 秒防连点、保存后可同步。查重键为「宝宝 + 类型 + 日期 + 时间（HH:MM）+ 主要内容（ContentKey）」。文件内重复只保留一条；与已有记录相同则跳过，不会覆盖手工记录。没有宝宝档案时会先提示建档。

旧表映射：

| 旧类型 | 本应用类型 | 字段处理 |
| --- | --- | --- |
| 喂奶 / 奶粉 | 喂奶 瓶喂 | 数量为 ml |
| 喂奶 / 母乳 | 喂奶 亲喂 | 数量为分钟 |
| 喂奶 / 母乳瓶喂 | 喂奶 瓶喂 | ml，备注「母乳瓶喂」 |
| 喂奶 / 母乳和奶粉 | 喂奶 瓶喂 | ml，备注「母乳和奶粉」 |
| 喂奶 / 方式空 | 喂奶 瓶喂 | 数量为 ml，备注「方式未填写」 |
| 臭臭 | 便便 | 从备注解析颜色、性状、量，原文保留在备注 |
| 辅食 | 辅食 | 名称 + 数量写入克，并在备注记「量 N」，不擅自改单位 |
| 体温 | 体温 | 0 度视为未填，仍导入该行但不写入 0℃ |
| 换尿布 | 尿布 | 旧表无干湿信息，默认「尿」（湿） |
| 吸奶 | 吸奶 | 侧边、ml |
| 吃药 | 用药 | 药名；若剂量列是时间戳则忽略 |
| 洗澡 | 洗澡 | 无额外细节 |

解析库：Go 端 `github.com/xuri/excelize/v2` v2.10.0（真机后端）；浏览器预览用 `fflate` 自写读写，不使用 SheetJS。测试用合成表，可选夹具测试只断言条数和日期范围，不打印私人备注。

### 2. 导出 xlsx

「我的 → 导出并分享」可选当前宝宝或全部宝宝，格式 Excel 或 CSV。文件名 `baby-records-YYYY-MM-DD.xlsx`（或 `.csv`）。真机先存到「下载」再弹出系统分享菜单。导出不含密码、备份口令、token。本应用导出的 xlsx/csv 可再导入。

导出列：宝宝姓名、宝宝ID、类型、日期、时间、照顾者、方式、侧边、奶量ml、时长分钟、尿布类型、便便颜色、便便性状、便便量、食物、重量g、过敏、体温℃、部位、药品、剂量、场景、身高cm、体重kg、头围cm、日记、备注、记录ID。

### 3. 智能记录（并进本版）

入口：首页 FloatButton「智能」，以及「我的 → 智能记录」。三种来源进入同一套解析和预览：

- 语音：Android 系统 `SpeechRecognizer`，转写中文后再解析。部分系统引擎可能需要网络；解析本身不把记录送到应用云或第三方大模型。
- 微信截图：系统选图，或分享图片到 App。用 Google ML Kit 中文文本识别（`com.google.mlkit:text-recognition-chinese:16.0.1`），模型打进安装包，离线识别。失败可改字或改用粘贴。
- 粘贴：读剪贴板或手动输入。

解析为本地规则/词典（Go `internal/smartparse`，前端 `smartParse.ts`），覆盖常见中文育儿说法：今天/昨天/前天/周几/具体日期，下午 3 点、15:26、刚才，150ml / 190 毫升，体温 37.2，奶粉/母乳/瓶喂等。缺日期默认今天（或截图/消息里的日期），缺时间默认现在，预览里标明「推断字段」。一条消息多条记录会拆成多条。预览可改日期、时间、类型、量，可删某条，确认后才写入。写入规则与导入相同。

浏览器预览：语音和 OCR 不可用，至少可粘贴解析，并提示需在真机使用语音和截图识别。麦克风按需申请，拒绝时有说明，不会崩溃。

### 4. 界面对齐

补填页「更换日期」与「12月5日（今天）」同一行垂直对齐，不再相对「正在补填」整块居中而错位。同步检查并调整了「我的」档案标题与「编辑」按钮、列表 extra、卡片标题与右侧操作、时间线日期栏、弹层标题，以及补填/智能记录底栏不再挡住列表。窄屏自适应和薄荷庭院主题保持。

## 测试

- `go test ./internal/importexport`：合成旧表各类型映射、原生 xlsx 往返、去重、导出不含密钥；若存在 `_fixtures/legacy-baby-export.xlsx` 则只核对条数和日期范围。
- `go test ./internal/smartparse`：虚构样例（如「昨天下午三点喂了150毫升奶粉」），不用用户真实导出备注。
- `node --experimental-strip-types frontend/src/lib/smartParse.test.ts`：同一批虚构样例。
- `vue-tsc --noEmit` 与 Vite 生产构建通过。
- aapt2 确认 versionCode 7、versionName 0.3.3，含 `RECORD_AUDIO`。

## 限制

- 没有在真机上验证系统语音、ML Kit OCR、分享到 App、保存到「下载」和系统分享菜单。国内手机的语音引擎可能要联网。
- 浏览器预览不能写系统下载目录，也不能用语音/OCR。
- iOS tipa / 开发证书打包由仓库的 Mac 脚本和 GitHub Action 处理；本环境不能出可安装的假包。
- 安装包因本地中文 OCR 体积约 32.8MB，超过 25MB 附件上限。
- APK 仍带有 Wails 模板里的部分权限（相机、定位、生物识别）。
- 系统通知在部分国产系统上仍可能需要允许自启动并关闭电池优化。

## 预览图

| 文件 | 内容 |
| --- | --- |
| 01-home.png | 首页 |
| 02-more-actions.png | 更多记录 |
| 03-timeline.png | 时间线日期栏 |
| 04-stats.png | 统计 |
| 05-growth-vaccine.png | 成长 / 疫苗 |
| 06-me-import-export.png | 我的：智能记录、导入、导出入口 |
| 06b-import-preview.png | 导入预览（合成样例，无私人备注） |
| 07-export-sheet.png | 导出 Excel / CSV |
| 08-smart-entry-paste.png | 智能记录 粘贴入口 |
| 09-smart-paste-preview.png | 粘贴解析预览（可改、可删） |
| 10-smart-voice.png | 语音流程（浏览器提示真机可用） |
| 11-smart-screenshot.png | 截图流程（浏览器提示真机可用） |
| 12-catchup-pick-date.png | 补填选日期 |
| 13-catchup-header-align.png | 补填顶栏：「更换日期」与日期对齐 |

# 宝宝生活记录 0.3.10

- 安装包: `dist-packages/baby-life-record-0.3.10.apk`（38,206,938 字节，约 36.4MB）
- versionName: 0.3.10
- versionCode: 14
- 包名: `com.babylife.record`
- minSdk: 21，targetSdk: 36
- ABI: arm64-v8a、x86_64（aapt2 `native-code`）
- 签名: debug（Android Debug），可用 `adb install -r` 覆盖 0.3.9
- 源码包: `dist-packages/baby-life-record-0.3.10-src.zip`（9,623,298 字节，约 9.2MB，260 个文件；不含 `node_modules`、`frontend/dist`、`jniLibs`、Gradle 构建产物、APK、`_fixtures/`、`_review/`、`_bench/`、预览目录、`local.properties`）
- 预览: `previews-0.3.10/`（首页 / 时间线 / 统计 / 成长 / 我的 / 导入入口；示意各 tab 仍正常，非本版新截屏）
- 构建时间: 2026-12-05 15:10（Asia/Shanghai）

本版做 **整应用性能优化**（导入卡顿 + 切 tab 卡死 + 列表/查重/统计热点），**不回退** 0.3.5–0.3.9（安全区 / tab 贴底、iOS Speech/Vision、内容区滚动、tipa `-fobjc-arc`、安卓语音系统界面回退）。不改导入去重语义，不改 `.github/workflows`。未打 tag、未建 GitHub Release。本环境不能产出可安装 tipa。

## 用户现象

1. 导入旧记录后，来回切换底部 tab 会卡到动不了。
2. 导入过程本身也会卡顿一会儿。

## 根因（合成数据实测，非用户 `_fixtures/`）

在 Node 里用 2000 / 5000 / 8000 条跨约半年的合成记录打点（`performance.now`）：

| 热点 | N=2000 | N=5000 | N=8000 |
| --- | ---: | ---: | ---: |
| `findSuspectedDuplicates` O(n²) | ~230ms | ~1150ms | ~2800ms+（含在 home-like） |
| 首页式组合：`lastOf`×3（全表 sort）+ `recsOf` + 查重 | ~197ms | ~1131ms | ~2805ms |
| 优化后同组合（分组查重 + 单次扫描 lastOf + 按日索引） | ~4ms | ~12ms | ~12ms |

另外：

- `App.vue` 用 `v-if` 切换五个 tab，每次销毁并重建整页；统计 / 成长还有 ECharts，导入后切 tab 成本叠加。
- `lastOf` 原先 `allSorted().find`：复制 + 排序全表；`homeSinceText` 连调三次。
- `recsOf` / `aliveRecords` 每次全表 filter。
- `suspectedPairs` 无缓存；时间线每条 `RecordSwipeItem` 还可能再算一遍。
- 导入：`applyImportedRecords` 对每条 `state.records.push`（深度响应式逐条触发），再同步 `save()` 整库序列化，主线程长时间占用。

查重组算法与旧算法在合成数据上结果一致（N=2000/5000 各 20 对）。

## 改法

### 1. 疑似重复 O(n log n)（`duplicates.ts`）

按 `(babyId, type, contentKey)` 分组，组内按时间排序，只比较时间窗内相邻项；睡眠 end 仍校验 `from` 窗口。语义不变。

### 2. 记录索引与缓存（`store.ts`）

- `dayIndex`：`babyId|date` → 当日 alive 列表；`recsOf` / `aliveRecords` 走索引。
- `lastOf`：当前宝宝单次扫描取最大 `date+time`，不再全表 sort。
- `suspectedPairs` / `suspectedDupIdSet`：按 `recordsEpoch` + baby + ignores 缓存。
- 写入路径 `pushRecord` / 编辑替换 / tombstone / restore / merge / deleteBaby / 导入 concat 后 `noteRecordsChanged()`。

### 3. Tab KeepAlive（`App.vue`）

五个主 tab 包在 `<KeepAlive :max="5">` 里，避免每次重建；仍只在 `.app-main` 内滚动、tab 栏贴底布局不变。切 tab 时重置 `.app-main.scrollTop`。图表靠 `vue-echarts` `autoresize` 在再次显示时调整。

### 4. 列表不再每行全量查重

`RecordVirtList` / `RecordSwipeItem` 可接收 `dupIds`；时间线算一次 `suspectedDupIdSet` 下传。

### 5. 导入分片 + 进度（`store.ts` + `MePage.vue`）

- `applyImportedRecordsAsync`：dedupe / 写入按 250 条分片，`requestIdleCallback` / `setTimeout` 让出主线程；写入用 `concat` 批量替换，避免 N 次 `push`。
- 小批量（智能记录）仍走同步 `applyImportedRecords`（同样改为一次 concat）。
- 「我的」导入：读取 / 预览 / 确认写入显示进度文案；`parseImportFile` 在重解析前 `await` 一帧以便转圈。
- **去重语义不变**：相同宝宝、类型、日期、时间与主要内容仍跳过，不覆盖已有记录。

### 6. 其它

- 首页 `homeSinceText` 改为 `computed`，避免模板每次渲染重算。
- 版本号全线 0.3.10 / versionCode 14。

## 版本号

| 位置 | 值 |
| --- | --- |
| `build/android/app/build.gradle` | versionCode **14**，versionName **0.3.10** |
| `frontend/package.json` / package-lock / `MePage` / `build/config.yml` / iOS Info.plist + Info.dev.plist / README | 0.3.10 |

## 验证

- `npm run build`（vue-tsc + vite）通过。
- `wails3 task android:package:fat` 产出 APK；aapt2：`com.babylife.record` / versionCode 14 / versionName 0.3.10 / native-code arm64-v8a x86_64。
- 合成数据：首页式热点 8000 条从约 **2.8s → 12ms**；查重 N=5000 约 **1.1s → 8ms**。
- 导入路径：逻辑改为分片 concat + yield；纯 JS 去重/拼接本身毫秒级，卡顿主要来自 Vue 深度代理与整库 save——分片让出后界面可点、有进度。
- 未提交 `_fixtures/`、`_review/`、`_bench/`；未改 workflows；未打 tag / 未 `gh release`。

## 已知限制

- `state.records` 仍在 `reactive` 内，大批量首次代理仍有成本；已用分片缓解，未改为 `shallowRef`（tombstone 等仍就地改字段）。
- 超大 xlsx 的同步 `parseRows` / `JSON.stringify(save)` 仍可能有短阻塞；已在解析前让出一帧、导入分片，但未迁到 Worker。
- 统计页首次进入仍会算 `summarizeRange` 并建图表；KeepAlive 后再次切入不再从零 init。
- 本环境无 tipa。

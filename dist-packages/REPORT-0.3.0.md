# 宝宝生活记录 0.3.0

- APK: `dist-packages/baby-life-record-0.3.0.apk`（约 23MB，debug 签名，versionCode 4，arm64-v8a + x86_64）
- 源码包: `dist-packages/baby-life-record-src.zip`
- 预览: `previews-0.3.0/`（首页小名、时间线疑似重复处理、建档小名+头像、我的）

## 本版能力

### 多宝宝
- 添加 / 切换 / 编辑 / 删除（墓碑）；记录、统计、疫苗、提醒按宝宝隔离。

### 照顾者共享（坚果云）
- 分片 `/sync/<deviceId>.blr.enc` 加密合并；`SyncNow` + 称呼标注；邀请说明不含口令。
- 头像按内容哈希上传到 `/avatars/<hash>.blr.enc`，跨设备去重下载。

### 重复记录
1. **同步幂等**：同一 UUID 合并不产生副本。
2. **同设备防连点**：同宝宝+同类型+规范化内容相同+时间到分钟相同+间隔 ≤10s → Toast「刚刚已记录」；提交按钮 loading/disabled。
3. **跨照顾者疑似重复**：不同 UUID、同宝宝同类型关键内容相同、时间差 ≤5 分钟 → Tag「疑似重复」；可「合并为一条」（保留更早创建，另一条墓碑同步）或「都保留」（忽略标记同步）。睡眠需起止都在 5 分钟内；日记需文字完全相同。统计不自动剔除；NoticeBar 提示组数。

### 小名与头像
- `babies` 表 `nickname` / `avatar_hash`（迁移幂等 ALTER）。
- 显示名优先小名（首页、切换列表、我的、通知、CSV `babyName`）。
- 头像：WebView `<input type=file>` 相册 + `capture` 拍照（MainActivity 已实现 onShowFileChooser；CAMERA 权限已有）。裁成正方形 JPEG（512–1024，质量约 0.82），写入私有目录 `avatars/<sha256>.jpg`，档案只存 hash。可清除回退字母色圆。

## Go 测试（均通过）
- `internal/babystore`：DisplayName 小名优先；Migrate V2 幂等；nickname/avatar_hash 列幂等；ExportCSV 含 babyName
- `internal/avatar`：按哈希幂等存图；CollectHashes 去重/跳过已删
- `internal/cloudbackup`：头像上传去重与跨目录下载；既有分片双设备合并
- `internal/duplicates`：防连点 / 疑似重复边界
- `internal/syncmerge`：同 UUID 幂等、墓碑传播、较新 updatedAt 获胜

## 限制
- tipa 仍需 Mac + Xcode + ldid（脚本在 `scripts/`），Linux 不虚构安装包。
- 头像在浏览器预览仅本地 canvas 预览，不落盘；真机 APK 写私有目录并随同步。
- 国产 ROM 后台通知仍可能需自启动/关电池优化。

# 交付摘要 · v0.2.0

## 项目路径
`/workspace/baby-life-record`

## 本地运行
```bash
cd frontend && npm install && npm run dev
```

## 存储（SQLite）
- Go 服务 `StorageService` → `internal/babystore`
- 库文件：`baby-life-record.db`（WAL）
- **Android 典型路径**：`/data/data/com.babylife.record/files/data/baby-life-record.db`（`Mobile.StoragePath()` = `getFilesDir()`，再拼 `data/`）
- **iOS**：Application Support 下同名
- **桌面**：`os.UserConfigDir()/baby-life-record/`
- 前端不再把主数据写入 `localStorage`；仅启动时若 SQLite 为空则迁移 `bb_tracker_demo_v1`，成功后删除
- 损坏：隔离为 `*.corrupt.<ts>`，不自动覆盖；前端显示错误并可手动重置演示
- CSV：`ExportCSV()` 从 SQLite 读出

## 云备份（坚果云 WebDAV）
- 「我的」页：地址（默认 `https://dav.jianguoyun.com/dav/`）、账号、第三方应用密码、备份加密口令、目录名
- 本地 AES-256-GCM（scrypt 派生）加密后 PUT 到 `/baby-life-record/backup.blr.enc`
- 凭证文件：应用私有目录 `webdav-settings.json`（0600），不进 SQLite、不进 localStorage
- 操作：备份到云端 / 从云端恢复（覆盖本地，需确认）

## 图标
- 全部改为 `@antdv-next/icons` 单色 Outlined；类型用浅底色区分

## APK
- `/workspace/baby-life-record/dist-packages/baby-life-record-0.2.0.apk`（versionCode=2）
- 同内容副本：`baby-life-record-0.1.0.apk`（兼容旧路径）
- debug 签名；`adb install -r …`

## tipa
- 未产出（Linux 无 Xcode）；脚本仍在 `scripts/build-tipa-on-mac.sh`

## 验证
- `go test ./internal/babystore ./internal/cloudbackup` 通过
- 前端 production build 通过；`android:package:fat` 成功

## 源码 zip
`/workspace/baby-life-record/dist-packages/baby-life-record-src.zip`

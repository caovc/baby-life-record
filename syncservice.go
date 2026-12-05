package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncflow"
	"github.com/babylife/record/internal/syncmerge"
)

// SyncNow pulls all device shards, merges into local state, then pushes this device's shard.
// localStateJSON is an optional in-memory draft used when SQLite has no app_state yet (e.g. iOS
// reinstall or a session that never Bootstrap'd). Also keeps writing backup.blr.enc.
func (s *StorageService) SyncNow(localStateJSON string) (CloudResult, error) {
	if err := s.ensure(); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("初始化存储失败：", err)}, nil
	}
	cfg, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("", err)}, nil
	}
	if cfg.Username == "" || cfg.AppPassword == "" {
		return CloudResult{OK: false, Message: "请先填写坚果云账号和第三方应用密码"}, nil
	}
	if cfg.BackupPassword == "" {
		return CloudResult{OK: false, Message: "请先设置备份加密口令"}, nil
	}

	raw, loadErr := s.store.LoadState()
	doc, err := syncflow.ResolveLocalDoc(raw, loadErr, localStateJSON)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("读取本地失败：", err)}, nil
	}

	cli := cloudbackup.NewClient(cfg.URL, cfg.Username, cfg.AppPassword)

	names, err := cloudbackup.ListShards(cli, cfg.RemoteDir)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("", err)}, nil
	}

	var shards []syncmerge.Shard
	if len(names) == 0 {
		// Try one-time import from legacy backup.blr.enc
		if plain, ierr := cloudbackup.ImportLegacyBackupIfNeeded(cli, cfg.RemoteDir, cfg.BackupPassword); ierr == nil {
			if legacyDoc, perr := syncmerge.ParseDoc(string(plain)); perr == nil {
				shards = append(shards, legacyDoc.ToShard())
			}
		}
	} else {
		for _, name := range names {
			blob, gerr := cloudbackup.GetShard(cli, cfg.RemoteDir, name)
			if gerr != nil {
				return CloudResult{OK: false, Message: syncflow.UserFacingErr("下载云端分片失败：", gerr)}, nil
			}
			plain, derr := cloudbackup.DecryptShard(blob, cfg.BackupPassword)
			if derr != nil {
				return CloudResult{OK: false, Message: "解密失败，请确认备份加密口令是否正确"}, nil
			}
			var sh syncmerge.Shard
			if err := json.Unmarshal(plain, &sh); err != nil {
				// maybe full doc
				if d2, e2 := syncmerge.ParseDoc(string(plain)); e2 == nil {
					sh = d2.ToShard()
				} else {
					return CloudResult{OK: false, Message: "云端分片格式无效，请检查备份口令或重新备份"}, nil
				}
			}
			shards = append(shards, sh)
		}
	}

	if !syncflow.DocHasContent(doc) && len(shards) == 0 {
		return CloudResult{OK: false, Message: "本地和云端都没有可同步的档案，请先建档或检查坚果云目录与口令"}, nil
	}

	merged := syncmerge.MergeShards(doc, shards)
	merged.DeviceID = doc.DeviceID
	merged.CaregiverName = doc.CaregiverName
	merged.CurrentBabyID = doc.CurrentBabyID
	merged.TlDay = doc.TlDay
	merged.TlFilter = doc.TlFilter
	merged.StatView = doc.StatView
	merged.Toggles = doc.Toggles
	merged.Notifications = doc.Notifications
	if merged.Sync == nil {
		merged.Sync = map[string]any{}
	}
	merged.Sync["lastSyncAt"] = time.Now().Format(time.RFC3339)
	merged.Sync["lastSyncResult"] = "ok"
	if doc.Sync != nil {
		if v, ok := doc.Sync["autoSync"]; ok {
			merged.Sync["autoSync"] = v
		}
	}

	outJSON, err := merged.ToJSON()
	if err != nil {
		return CloudResult{OK: false, Message: "合并结果无效"}, nil
	}
	if err := s.store.SaveState(outJSON); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("写入合并结果失败：", err)}, nil
	}

	// Push this device shard
	shard := merged.ToShard()
	shard.DeviceID = merged.DeviceID
	shardBytes, _ := json.Marshal(shard)
	enc, err := cloudbackup.EncryptShard(shardBytes, cfg.BackupPassword)
	if err != nil {
		return CloudResult{OK: false, Message: "加密分片失败"}, nil
	}
	if err := cloudbackup.PutShard(cli, cfg.RemoteDir, merged.DeviceID, enc); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("上传本机分片失败：", err), StateJSON: outJSON}, nil
	}
	// Also refresh full backup snapshot
	fullEnc, _ := cloudbackup.Encrypt([]byte(outJSON), cfg.BackupPassword)
	_ = cli.Put(cfg.RemoteDir, cloudbackup.BackupFileName, fullEnc)

	up, down, awarn := s.syncAvatarsWith(cli, cfg.RemoteDir, cfg.BackupPassword, outJSON)
	msg := fmt.Sprintf("同步完成（合并 %d 个分片", len(shards))
	if len(shards) == 0 {
		msg = "同步完成（已上传本机分片"
	}
	if up+down > 0 {
		msg += fmt.Sprintf("，头像↑%d↓%d", up, down)
	}
	msg += "）"
	if awarn != "" {
		msg += "；头像：" + awarn
	}
	return CloudResult{OK: true, Message: msg, StateJSON: outJSON}, nil
}

// InviteInfo returns shareable text without secrets.
func (s *StorageService) InviteInfo() (string, error) {
	if err := s.ensure(); err != nil {
		return "", err
	}
	cfg, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return "", err
	}
	var b strings.Builder
	b.WriteString("宝宝生活记录 照顾者共享邀请\n")
	b.WriteString("1. 安装同一 App\n")
	b.WriteString("2. 打开「我的 → 照顾者共享」，填写 WebDAV 地址与目录：\n")
	b.WriteString("   地址：" + cfg.URL + "\n")
	b.WriteString("   目录：" + cfg.RemoteDir + "\n")
	b.WriteString("3. 使用你自己的坚果云账号与「第三方应用密码」，或加入共享文件夹\n")
	b.WriteString("4. 输入与家人约定的「备份加密口令」（口令不会出现在本邀请里）\n")
	b.WriteString("5. 填写你的称呼（如爸爸），然后点「立即同步」\n")
	return b.String(), nil
}

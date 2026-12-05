package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"

	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncdelta"
	"github.com/babylife/record/internal/syncflow"
	"github.com/babylife/record/internal/syncmerge"
)

// SyncNow pulls other devices' delta logs, merges them, then uploads only this
// device's changes. localStateJSON is an in-memory draft used when SQLite has no
// app_state yet. It does not rewrite sync/{device}.blr.enc or backup.blr.enc.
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
	cur, err := syncdelta.LoadCursor(s.dataDir)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("读取同步进度失败：", err)}, nil
	}

	before := contentFingerprint(doc)
	cli := cloudbackup.NewClient(cfg.URL, cfg.Username, cfg.AppPassword)
	merged, cur, stats, err := syncdelta.Exchange(cli, cfg.RemoteDir, cfg.BackupPassword, doc, cur)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("", err)}, nil
	}

	merged.DeviceID = doc.DeviceID
	merged.CaregiverName = doc.CaregiverName
	merged.TlDay = doc.TlDay
	merged.TlFilter = doc.TlFilter
	merged.StatView = doc.StatView
	merged.Toggles = doc.Toggles
	merged.Notifications = doc.Notifications
	if merged.Sync == nil {
		merged.Sync = map[string]any{}
	}
	if doc.Sync != nil {
		if v, ok := doc.Sync["autoSync"]; ok {
			merged.Sync["autoSync"] = v
		}
	}
	merged.CurrentBabyID = doc.CurrentBabyID
	syncmerge.EnsureCurrentBaby(merged)

	after := contentFingerprint(merged)
	moved := stats.PushedRevs > 0 || stats.PulledRevs > 0
	changed := before != after
	// Tombstones still have to be written. Only a genuinely empty pair of sides
	// keeps the old "nothing to sync" failure.
	if !changed && !moved && !syncflow.DocHasContent(merged) {
		_ = syncdelta.SaveCursor(s.dataDir, cur)
		return CloudResult{OK: false, Message: "本地和云端都没有可同步的档案，请先建档或检查坚果云目录与口令"}, nil
	}

	var outJSON string
	if changed || moved {
		merged.Sync["lastSyncAt"] = time.Now().Format(time.RFC3339)
		merged.Sync["lastSyncResult"] = "ok"
		outJSON, err = merged.ToJSON()
		if err != nil {
			return CloudResult{OK: false, Message: syncflow.UserFacingErr("合并结果无效：", err)}, nil
		}
		if err := s.store.SaveState(outJSON); err != nil {
			return CloudResult{OK: false, Message: syncflow.UserFacingErr("写入合并结果失败：", err)}, nil
		}
	}
	if err := syncdelta.SaveCursor(s.dataDir, cur); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("保存同步进度失败：", err), StateJSON: outJSON}, nil
	}

	avatarJSON := outJSON
	if avatarJSON == "" {
		avatarJSON, _ = merged.ToJSON()
	}
	up, upBytes, down, downBytes, awarn := s.syncAvatarsWith(cli, cfg.RemoteDir, cfg.BackupPassword, avatarJSON)
	msg := syncStatusMessage(stats, up, upBytes, down, downBytes, awarn)
	return CloudResult{OK: true, Message: msg, StateJSON: outJSON}, nil
}

func syncStatusMessage(st syncdelta.Stats, avatarUp, avatarUpBytes, avatarDown, avatarDownBytes int, warn string) string {
	verb := "同步完成"
	if st.PushedRevs == 0 && st.PulledRevs == 0 && avatarUp+avatarDown == 0 {
		verb = "已是最新"
	}
	msg := fmt.Sprintf("%s（上传 %s，下载 %s", verb, syncdelta.FormatBytes(st.Uploaded), syncdelta.FormatBytes(st.Downloaded))
	if avatarUp+avatarDown > 0 {
		msg += fmt.Sprintf("，头像↑%d（%s）↓%d（%s）", avatarUp, syncdelta.FormatBytes(avatarUpBytes), avatarDown, syncdelta.FormatBytes(avatarDownBytes))
	}
	msg += "）"
	if warn != "" {
		msg += "；头像：" + warn
	}
	return msg
}

func contentFingerprint(d *syncmerge.Doc) string {
	if d == nil {
		return ""
	}
	babies := append([]map[string]any(nil), d.Babies...)
	records := append([]map[string]any(nil), d.Records...)
	sort.Slice(babies, func(i, j int) bool { return entityID(babies[i]) < entityID(babies[j]) })
	sort.Slice(records, func(i, j int) bool { return entityID(records[i]) < entityID(records[j]) })
	ignores := append([]string(nil), d.DuplicateIgnores...)
	sort.Strings(ignores)
	payload := map[string]any{
		"current":  d.CurrentBabyID,
		"babies":   babies,
		"records":  records,
		"babyData": d.BabyData,
		"ignores":  ignores,
	}
	b, err := json.Marshal(payload)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

func entityID(m map[string]any) string {
	if m == nil {
		return ""
	}
	s, _ := m["id"].(string)
	return s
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

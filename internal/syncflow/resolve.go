package syncflow

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/babylife/record/internal/babystore"
	"github.com/babylife/record/internal/syncmerge"
	"github.com/google/uuid"
)

// UserFacingErr leads with a short Chinese reason and keeps the upstream or
// program error in parentheses so a failed sync can be diagnosed.
func UserFacingErr(prefix string, err error) string {
	if err == nil {
		return prefix
	}
	detail := clipRunes(strings.TrimSpace(err.Error()), 300)
	var lead string
	switch {
	case errors.Is(err, babystore.ErrEmpty):
		lead = "本地还没有档案"
	case errors.Is(err, babystore.ErrCorrupt):
		lead = "本地数据库损坏"
	default:
		lower := strings.ToLower(detail)
		switch {
		case strings.Contains(detail, "401"), strings.Contains(lower, "unauthorized"):
			lead = "坚果云账号或应用密码不正确"
		case strings.Contains(detail, "403"), strings.Contains(lower, "forbidden"):
			lead = "坚果云拒绝访问，请检查目录权限"
		case strings.Contains(detail, "404"), strings.Contains(lower, "not found"):
			lead = "云端目录或文件不存在，请检查远程目录"
		case strings.Contains(lower, "timeout"), strings.Contains(lower, "deadline"):
			lead = "网络超时，请稍后重试"
		case strings.Contains(lower, "connection"), strings.Contains(lower, "network"), strings.Contains(lower, "dial "):
			lead = "网络连接失败，请检查网络后重试"
		case strings.Contains(detail, "解密"), strings.Contains(lower, "decrypt"), strings.Contains(lower, "cipher"), strings.Contains(lower, "authentication failed"):
			lead = "解密失败，请确认备份加密口令是否正确"
		default:
			lead = "操作失败，请稍后重试"
		}
	}
	if prefix != "" {
		lead = prefix + lead
	}
	if detail == "" || strings.Contains(lead, detail) {
		return lead
	}
	return lead + "（" + detail + "）"
}

func clipRunes(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

func EmptyDocJSON(deviceID string) string {
	if strings.TrimSpace(deviceID) == "" {
		deviceID = uuid.NewString()
	}
	doc := map[string]any{
		"schemaVersion":    2,
		"deviceId":         deviceID,
		"caregiverName":    "我",
		"babies":           []any{},
		"currentBabyId":    nil,
		"records":          []any{},
		"babyData":         map[string]any{},
		"duplicateIgnores": []any{},
		"toggles":          map[string]any{"feed": true, "vaccine": true, "sleep": false, "sync": true},
		"notifications":    map[string]any{"feedEnabled": true, "feedIntervalHours": 3, "vaccineEnabled": true},
		"sync":             map[string]any{"autoSync": true, "lastSyncAt": "", "lastSyncResult": ""},
		"tlDay":            0,
		"tlFilter":         "全部",
		"statView":         "today",
	}
	b, _ := json.Marshal(doc)
	return string(b)
}

func DocHasContent(d *syncmerge.Doc) bool {
	if d == nil {
		return false
	}
	for _, b := range d.Babies {
		if b == nil {
			continue
		}
		if del, _ := b["deleted"].(bool); del {
			continue
		}
		if id, _ := b["id"].(string); strings.TrimSpace(id) != "" {
			return true
		}
	}
	for _, r := range d.Records {
		if r == nil {
			continue
		}
		if del, _ := r["deleted"].(bool); del {
			continue
		}
		if id, _ := r["id"].(string); strings.TrimSpace(id) != "" {
			return true
		}
	}
	return false
}

// ResolveLocalDoc loads SQLite state, or falls back to the in-memory seed / empty doc.
// ErrEmpty is not a hard failure when Jianguoyun is configured — reinstall recovery pulls from cloud.
func ResolveLocalDoc(rawFromStore string, storeErr error, localStateJSON string) (*syncmerge.Doc, error) {
	if storeErr == nil && strings.TrimSpace(rawFromStore) != "" {
		return syncmerge.ParseDoc(rawFromStore)
	}
	if storeErr != nil && !errors.Is(storeErr, babystore.ErrEmpty) {
		return nil, storeErr
	}
	seed := strings.TrimSpace(localStateJSON)
	if seed != "" {
		doc, err := syncmerge.ParseDoc(seed)
		if err != nil {
			return nil, err
		}
		return doc, nil
	}
	return syncmerge.ParseDoc(EmptyDocJSON(""))
}

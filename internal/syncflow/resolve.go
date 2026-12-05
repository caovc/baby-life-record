package syncflow

import (
	"encoding/json"
	"errors"
	"strings"

	"github.com/babylife/record/internal/babystore"
	"github.com/babylife/record/internal/syncmerge"
	"github.com/google/uuid"
)

// UserFacingErr maps storage/sync errors to short Chinese copy. Never surfaces raw Go English strings.
func UserFacingErr(prefix string, err error) string {
	if err == nil {
		return prefix
	}
	if errors.Is(err, babystore.ErrEmpty) {
		if prefix != "" {
			return prefix + "本地还没有档案"
		}
		return "本地还没有档案"
	}
	if errors.Is(err, babystore.ErrCorrupt) {
		if prefix != "" {
			return prefix + "本地数据库损坏"
		}
		return "本地数据库损坏"
	}
	msg := err.Error()
	lower := strings.ToLower(msg)
	switch {
	case strings.Contains(msg, "401"), strings.Contains(lower, "unauthorized"):
		return "坚果云账号或应用密码不正确"
	case strings.Contains(msg, "403"), strings.Contains(lower, "forbidden"):
		return "坚果云拒绝访问，请检查目录权限"
	case strings.Contains(msg, "404"), strings.Contains(lower, "not found"):
		return "云端目录或文件不存在，请检查远程目录"
	case strings.Contains(lower, "timeout"), strings.Contains(lower, "deadline"):
		return "网络超时，请稍后重试"
	case strings.Contains(lower, "connection"), strings.Contains(lower, "network"), strings.Contains(lower, "dial "):
		return "网络连接失败，请检查网络后重试"
	case strings.Contains(msg, "解密"), strings.Contains(lower, "decrypt"), strings.Contains(lower, "cipher"), strings.Contains(lower, "authentication failed"):
		return "解密失败，请确认备份加密口令是否正确"
	}
	if prefix != "" {
		return prefix + "操作失败，请稍后重试"
	}
	return "操作失败，请稍后重试"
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

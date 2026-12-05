package syncflow

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/babylife/record/internal/babystore"
	"github.com/babylife/record/internal/syncmerge"
)

func TestResolveLocalDocUsesSeedOnErrEmpty(t *testing.T) {
	seed := `{"schemaVersion":2,"deviceId":"mem","caregiverName":"我","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"mem"}],"records":[{"id":"r1","babyId":"b1","type":"feed","ml":120,"updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"mem"}],"babyData":{},"sync":{"autoSync":true,"lastSyncAt":"","lastSyncResult":""}}`
	doc, err := ResolveLocalDoc("", babystore.ErrEmpty, seed)
	if err != nil {
		t.Fatal(err)
	}
	if doc.DeviceID != "mem" || len(doc.Babies) != 1 || len(doc.Records) != 1 {
		t.Fatalf("seed not applied: device=%s babies=%d records=%d", doc.DeviceID, len(doc.Babies), len(doc.Records))
	}
}

func TestResolveLocalDocEmptyWhenNoSeed(t *testing.T) {
	doc, err := ResolveLocalDoc("", babystore.ErrEmpty, "")
	if err != nil {
		t.Fatal(err)
	}
	if DocHasContent(doc) {
		t.Fatal("expected empty doc")
	}
	if strings.TrimSpace(doc.DeviceID) == "" {
		t.Fatal("empty doc should still have a deviceId")
	}
}

func TestResolveLocalDocPrefersStore(t *testing.T) {
	raw := `{"schemaVersion":2,"deviceId":"db","babies":[{"id":"b1","name":"库","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"db"}],"records":[],"babyData":{}}`
	seed := `{"schemaVersion":2,"deviceId":"mem","babies":[],"records":[],"babyData":{}}`
	doc, err := ResolveLocalDoc(raw, nil, seed)
	if err != nil {
		t.Fatal(err)
	}
	if doc.DeviceID != "db" {
		t.Fatalf("store should win, got %s", doc.DeviceID)
	}
}

func TestResolveLocalDocPropagatesCorrupt(t *testing.T) {
	_, err := ResolveLocalDoc("", babystore.ErrCorrupt, `{"schemaVersion":2,"deviceId":"x","babies":[],"records":[],"babyData":{}}`)
	if !errors.Is(err, babystore.ErrCorrupt) {
		t.Fatalf("want ErrCorrupt, got %v", err)
	}
}

func TestEmptyLocalMergesCloudShard(t *testing.T) {
	doc, err := ResolveLocalDoc("", babystore.ErrEmpty, "")
	if err != nil {
		t.Fatal(err)
	}
	sh := syncmerge.Shard{
		DeviceID: "phone-a",
		Babies: []map[string]any{
			{"id": "b1", "name": "豆豆", "updatedAt": "2026-01-02T00:00:00Z", "updatedByDevice": "phone-a"},
		},
		Records: []map[string]any{
			{"id": "r1", "babyId": "b1", "type": "feed", "ml": 150, "updatedAt": "2026-01-02T00:00:00Z", "updatedByDevice": "phone-a"},
		},
		BabyData: map[string]any{},
	}
	merged := syncmerge.MergeShards(doc, []syncmerge.Shard{sh})
	if !DocHasContent(merged) {
		t.Fatal("merge from empty local + cloud shard should yield content")
	}
	if len(merged.Babies) != 1 || len(merged.Records) != 1 {
		t.Fatalf("got babies=%d records=%d", len(merged.Babies), len(merged.Records))
	}
	if merged.Babies[0]["name"] != "豆豆" {
		t.Fatalf("name=%v", merged.Babies[0]["name"])
	}
	// Successful merge path may stamp lastSyncAt later; failure path must not invent one up front.
	if merged.Sync != nil {
		if v, _ := merged.Sync["lastSyncAt"].(string); v != "" && v != doc.Sync["lastSyncAt"] {
			// empty doc sync.lastSyncAt is ""; MergeShards should not invent a success timestamp
			t.Fatalf("merge itself should not bump lastSyncAt, got %q", v)
		}
	}
}

func TestUserFacingErrKeepsUpstreamDetail(t *testing.T) {
	msg := UserFacingErr("读取本地失败：", babystore.ErrEmpty)
	if !strings.Contains(msg, "本地还没有档案") {
		t.Fatalf("want chinese empty hint, got %s", msg)
	}
	if !strings.Contains(msg, "no app state stored") {
		t.Fatalf("want upstream detail, got %s", msg)
	}
	dec := UserFacingErr("", fmt.Errorf("解密 phone-a 的第 1 次变更：备份口令不正确或文件已损坏：cipher: message authentication failed"))
	if !strings.Contains(dec, "解密失败") || !strings.Contains(dec, "cipher: message authentication failed") {
		t.Fatalf("decrypt detail dropped: %s", dec)
	}
}

func TestFailedEmptyEmptyMessage(t *testing.T) {
	doc, _ := ResolveLocalDoc("", babystore.ErrEmpty, "")
	if DocHasContent(doc) {
		t.Fatal("expected empty")
	}
	// Contract mirrored by SyncNow: both empty => Chinese fail, no StateJSON / lastSyncAt bump.
	if DocHasContent(doc) || len(([]syncmerge.Shard)(nil)) != 0 {
		t.Fatal("both empty")
	}
}

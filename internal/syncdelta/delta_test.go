package syncdelta

import (
	"testing"

	"github.com/babylife/record/internal/syncmerge"
)

func TestDiffSecondPassEmpty(t *testing.T) {
	doc, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devA","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z"}],"records":[{"id":"r1","babyId":"b1","type":"feed","ml":120,"updatedAt":"2026-01-01T00:00:00Z"}],"babyData":{},"duplicateIgnores":["p1"]}`)
	if err != nil {
		t.Fatal(err)
	}
	var stamps Stamps
	d1 := Diff(doc, stamps)
	if d1.Empty() || len(d1.Records) != 1 || len(d1.DuplicateIgnores) != 1 {
		t.Fatalf("first diff = %+v", d1)
	}
	NoteApplied(&stamps, d1.AsShard())
	d2 := Diff(doc, stamps)
	if !d2.Empty() {
		t.Fatalf("unchanged doc should not upload again: %+v", d2)
	}
	doc.Records[0]["ml"] = float64(150)
	doc.Records[0]["updatedAt"] = "2026-01-02T00:00:00Z"
	d3 := Diff(doc, stamps)
	if len(d3.Records) != 1 || len(d3.Babies) != 0 {
		t.Fatalf("only the edited record should be sent, got %+v", d3)
	}
	if d3.Records[0]["id"] != "r1" {
		t.Fatalf("record id = %v", d3.Records[0]["id"])
	}
}

func TestNoteAppliedDoesNotEchoPeer(t *testing.T) {
	local, _ := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devB","babies":[],"records":[],"babyData":{}}`)
	peer := syncmerge.Shard{
		DeviceID: "devA",
		Babies:   []map[string]any{{"id": "b1", "name": "豆豆", "updatedAt": "2026-01-02T00:00:00Z"}},
		Records:  []map[string]any{{"id": "r1", "babyId": "b1", "type": "feed", "ml": float64(150), "updatedAt": "2026-01-02T00:00:00Z"}},
	}
	merged := syncmerge.MergeShards(local, []syncmerge.Shard{peer})
	var stamps Stamps
	NoteApplied(&stamps, peer)
	// Hash the merged copies, which have been through JSON clone.
	NoteApplied(&stamps, syncmerge.Shard{Babies: merged.Babies, Records: merged.Records, BabyData: merged.BabyData})
	d := Diff(merged, stamps)
	if !d.Empty() {
		t.Fatalf("peer data should not be uploaded back: %+v", d)
	}
}

func TestDiffIncludesTombstoneAndIgnoreUnion(t *testing.T) {
	doc, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devA","babies":[{"id":"b1","name":"豆豆","deleted":true,"updatedAt":"2026-01-02T00:00:00Z"}],"records":[{"id":"","type":"feed"},{"id":"r1","deleted":true,"updatedAt":"2026-01-02T00:00:00Z"}],"babyData":{},"duplicateIgnores":["a"]}`)
	if err != nil {
		t.Fatal(err)
	}
	d := Diff(doc, Stamps{})
	if len(d.Babies) != 1 || len(d.Records) != 1 {
		t.Fatalf("tombstones should upload, empty ids should not: %+v", d)
	}
	if d.Records[0]["id"] != "r1" {
		t.Fatalf("record = %+v", d.Records)
	}
	peer := syncmerge.Shard{DuplicateIgnores: []string{"b", "a"}}
	merged := syncmerge.MergeShards(doc, []syncmerge.Shard{peer})
	var got []string
	for _, ig := range merged.DuplicateIgnores {
		got = append(got, ig)
	}
	if len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Fatalf("ignore union = %v", got)
	}
	var stamps Stamps
	NoteApplied(&stamps, d.AsShard())
	NoteApplied(&stamps, peer)
	if !Diff(merged, stamps).Empty() {
		t.Fatalf("union already applied should not upload: %+v", Diff(merged, stamps))
	}
	merged.DuplicateIgnores = append(merged.DuplicateIgnores, "c")
	next := Diff(merged, stamps)
	if len(next.DuplicateIgnores) != 1 || next.DuplicateIgnores[0] != "c" || len(next.Records) != 0 {
		t.Fatalf("only the new ignore should upload: %+v", next)
	}
}

func TestDiffIgnoresViewAndPrefs(t *testing.T) {
	doc, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devA","caregiverName":"妈妈","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z"}],"records":[{"id":"r1","type":"feed","updatedAt":"2026-01-01T00:00:00Z"}],"babyData":{},"toggles":{"feed":true},"notifications":{"feedEnabled":true},"sync":{"autoSync":true,"lastSyncAt":""},"tlDay":0,"tlFilter":"全部","statView":"today"}`)
	if err != nil {
		t.Fatal(err)
	}
	var stamps Stamps
	NoteApplied(&stamps, Diff(doc, stamps).AsShard())
	doc.CaregiverName = "爸爸"
	doc.TlDay = 4
	doc.TlFilter = "喂奶"
	doc.StatView = "week"
	doc.Toggles = map[string]any{"feed": false, "sleep": true}
	doc.Notifications = map[string]any{"feedEnabled": false}
	doc.Sync = map[string]any{"autoSync": false, "lastSyncAt": "2026-02-01T00:00:00Z", "lastSyncResult": "ok"}
	if !Diff(doc, stamps).Empty() {
		t.Fatalf("prefs and view state must not upload: %+v", Diff(doc, stamps))
	}
}

func TestFormatBytes(t *testing.T) {
	if FormatBytes(40) != "40B" {
		t.Fatalf("40 = %s", FormatBytes(40))
	}
	if FormatBytes(819) != "0.8KB" {
		t.Fatalf("819 = %s", FormatBytes(819))
	}
	if FormatBytes(2150) != "2.1KB" {
		t.Fatalf("2150 = %s", FormatBytes(2150))
	}
}

package syncmerge

import (
	"testing"
)

func TestMergeSameUUIDIdempotent(t *testing.T) {
	local, err := ParseDoc(`{"schemaVersion":2,"deviceId":"d1","babies":[],"records":[{"id":"r1","babyId":"b1","type":"feed","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"d1","ml":100}],"babyData":{}}`)
	if err != nil {
		t.Fatal(err)
	}
	sh := Shard{DeviceID: "d2", Records: []map[string]any{
		{"id": "r1", "babyId": "b1", "type": "feed", "updatedAt": "2026-01-01T00:00:00Z", "updatedByDevice": "d1", "ml": 100},
	}}
	out := MergeShards(local, []Shard{sh, sh})
	if len(out.Records) != 1 {
		t.Fatalf("idempotent merge should keep 1 record, got %d", len(out.Records))
	}
}

func TestMergeNewerWinsAndTombstone(t *testing.T) {
	local, _ := ParseDoc(`{"schemaVersion":2,"deviceId":"d1","babies":[],"records":[{"id":"r1","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"d1","deleted":false}],"babyData":{}}`)
	sh := Shard{DeviceID: "d2", Records: []map[string]any{
		{"id": "r1", "updatedAt": "2026-01-02T00:00:00Z", "updatedByDevice": "d2", "deleted": true},
	}}
	out := MergeShards(local, []Shard{sh})
	if !TombstoneActive(out.Records[0]) {
		t.Fatal("tombstone should win")
	}
}

func TestMergeTieBreakDeviceID(t *testing.T) {
	local, _ := ParseDoc(`{"schemaVersion":2,"deviceId":"d1","babies":[],"records":[{"id":"r1","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"aaa","note":"a"}],"babyData":{}}`)
	sh := Shard{DeviceID: "bbb", Records: []map[string]any{
		{"id": "r1", "updatedAt": "2026-01-01T00:00:00Z", "updatedByDevice": "bbb", "note": "b"},
	}}
	out := MergeShards(local, []Shard{sh})
	if out.Records[0]["note"] != "b" {
		t.Fatalf("greater deviceId should win, got %#v", out.Records[0])
	}
}

func TestMergeCrossEdit(t *testing.T) {
	local, _ := ParseDoc(`{"schemaVersion":2,"deviceId":"d1","babies":[{"id":"b1","name":"A","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"d1"}],"records":[{"id":"r1","babyId":"b1","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"d1"}],"babyData":{}}`)
	sh := Shard{DeviceID: "d2", Babies: []map[string]any{
		{"id": "b1", "name": "A2", "updatedAt": "2026-01-03T00:00:00Z", "updatedByDevice": "d2"},
	}, Records: []map[string]any{
		{"id": "r2", "babyId": "b1", "updatedAt": "2026-01-02T00:00:00Z", "updatedByDevice": "d2"},
	}}
	out := MergeShards(local, []Shard{sh})
	if len(out.Records) != 2 {
		t.Fatalf("expected 2 records, got %d", len(out.Records))
	}
	if out.Babies[0]["name"] != "A2" {
		t.Fatalf("baby name should update, got %#v", out.Babies[0])
	}
}

func TestMergeKeepsUnknownRecordTypes(t *testing.T) {
	local, err := ParseDoc(`{"schemaVersion":2,"deviceId":"d1","babies":[],"records":[{"id":"r1","babyId":"b1","type":"feed","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"d1"}],"babyData":{}}`)
	if err != nil { t.Fatal(err) }
	sh, err := ParseDoc(`{"schemaVersion":2,"deviceId":"d2","babies":[],"records":[{"id":"r2","babyId":"b1","type":"futureKind","note":"keep-me","updatedAt":"2026-01-02T00:00:00Z","updatedByDevice":"d2"}],"babyData":{}}`)
	if err != nil { t.Fatal(err) }
	out := MergeShards(local, []Shard{sh.ToShard()})
	var found bool
	for _, r := range out.Records {
		if str(r["id"]) == "r2" && str(r["type"]) == "futureKind" && str(r["note"]) == "keep-me" {
			found = true
		}
	}
	if !found {
		t.Fatalf("unknown type record dropped: %#v", out.Records)
	}
}

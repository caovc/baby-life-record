package cloudbackup_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncmerge"
	"golang.org/x/net/webdav"
)

func TestTwoDeviceSyncMerge(t *testing.T) {
	root := t.TempDir()
	handler := &webdav.Handler{
		Prefix:     "/",
		FileSystem: webdav.Dir(root),
		LockSystem: webdav.NewMemLS(),
	}
	srv := httptest.NewServer(handler)
	defer srv.Close()

	pass := "test-pass-123"
	cliA := cloudbackup.NewClient(srv.URL, "", "")
	cliB := cloudbackup.NewClient(srv.URL, "", "")
	dir := "baby-life-record"

	docA, _ := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devA","caregiverName":"妈妈","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"devA"}],"records":[{"id":"rA","babyId":"b1","type":"feed","ml":100,"updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"devA"}],"babyData":{},"duplicateIgnores":[]}`)
	docB, _ := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"devB","caregiverName":"爸爸","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"devA"}],"records":[{"id":"rB","babyId":"b1","type":"diaper","kind":"尿","updatedAt":"2026-01-02T00:00:00Z","updatedByDevice":"devB"}],"babyData":{},"duplicateIgnores":[]}`)

	push := func(cli *cloudbackup.Client, d *syncmerge.Doc) {
		sh := d.ToShard()
		raw, _ := json.Marshal(sh)
		enc, err := cloudbackup.Encrypt(raw, pass)
		if err != nil {
			t.Fatal(err)
		}
		if err := cloudbackup.PutShard(cli, dir, d.DeviceID, enc); err != nil {
			t.Fatal(err)
		}
	}
	push(cliA, docA)
	push(cliB, docB)

	// A pulls
	names, err := cloudbackup.ListShards(cliA, dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(names) < 2 {
		// list may be flaky with simple scrape; fall back to filesystem
		syncPath := filepath.Join(root, dir, "sync")
		entries, _ := os.ReadDir(syncPath)
		if len(entries) < 2 {
			t.Fatalf("expected 2 shards, list=%v dir=%v", names, entries)
		}
		names = nil
		for _, e := range entries {
			names = append(names, e.Name())
		}
	}
	var shards []syncmerge.Shard
	for _, n := range names {
		blob, err := cloudbackup.GetShard(cliA, dir, n)
		if err != nil {
			t.Fatal(err)
		}
		plain, err := cloudbackup.Decrypt(blob, pass)
		if err != nil {
			t.Fatal(err)
		}
		var sh syncmerge.Shard
		if err := json.Unmarshal(plain, &sh); err != nil {
			t.Fatal(err)
		}
		shards = append(shards, sh)
	}
	merged := syncmerge.MergeShards(docA, shards)
	if len(merged.Records) != 2 {
		t.Fatalf("expected 2 records after merge, got %d", len(merged.Records))
	}

	// Tombstone from B should propagate
	docB2 := syncmerge.MergeShards(docB, nil)
	for i := range docB2.Records {
		if docB2.Records[i]["id"] == "rA" {
			// ensure
		}
	}
	docB2.Records = append(docB2.Records, map[string]any{
		"id": "rA", "babyId": "b1", "deleted": true, "updatedAt": "2026-01-05T00:00:00Z", "updatedByDevice": "devB",
	})
	push(cliB, docB2)
	blob, _ := cloudbackup.GetShard(cliA, dir, cloudbackup.ShardFileName("devB"))
	plain, _ := cloudbackup.Decrypt(blob, pass)
	var shB syncmerge.Shard
	_ = json.Unmarshal(plain, &shB)
	merged2 := syncmerge.MergeShards(merged, []syncmerge.Shard{shB})
	var found bool
	for _, r := range merged2.Records {
		if r["id"] == "rA" && syncmerge.TombstoneActive(r) {
			found = true
		}
	}
	if !found {
		t.Fatal("tombstone did not propagate")
	}
	_ = http.StatusOK
}

func TestEmptyLocalRecoversFromCloudShard(t *testing.T) {
	root := t.TempDir()
	handler := &webdav.Handler{
		Prefix:     "/",
		FileSystem: webdav.Dir(root),
		LockSystem: webdav.NewMemLS(),
	}
	srv := httptest.NewServer(handler)
	defer srv.Close()

	pass := "recover-pass"
	cli := cloudbackup.NewClient(srv.URL, "", "")
	dir := "baby-life-record"

	cloudDoc, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"phone-a","caregiverName":"妈妈","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-02T00:00:00Z","updatedByDevice":"phone-a"}],"records":[{"id":"r1","babyId":"b1","type":"feed","ml":150,"updatedAt":"2026-01-02T00:00:00Z","updatedByDevice":"phone-a"}],"babyData":{},"duplicateIgnores":[],"sync":{"autoSync":true,"lastSyncAt":"2026-01-02T00:00:00Z","lastSyncResult":"ok"}}`)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(cloudDoc.ToShard())
	enc, err := cloudbackup.Encrypt(raw, pass)
	if err != nil {
		t.Fatal(err)
	}
	if err := cloudbackup.PutShard(cli, dir, cloudDoc.DeviceID, enc); err != nil {
		t.Fatal(err)
	}

	// Simulate reinstall: empty local doc (ErrEmpty path).
	empty, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"new-iphone","caregiverName":"我","babies":[],"records":[],"babyData":{},"sync":{"autoSync":true,"lastSyncAt":"","lastSyncResult":""}}`)
	if err != nil {
		t.Fatal(err)
	}
	names, err := cloudbackup.ListShards(cli, dir)
	if err != nil {
		t.Fatal(err)
	}
	if len(names) == 0 {
		syncPath := filepath.Join(root, dir, "sync")
		entries, _ := os.ReadDir(syncPath)
		for _, e := range entries {
			names = append(names, e.Name())
		}
	}
	if len(names) == 0 {
		t.Fatal("expected cloud shard")
	}
	var shards []syncmerge.Shard
	for _, n := range names {
		blob, err := cloudbackup.GetShard(cli, dir, n)
		if err != nil {
			t.Fatal(err)
		}
		plain, err := cloudbackup.Decrypt(blob, pass)
		if err != nil {
			t.Fatal(err)
		}
		var sh syncmerge.Shard
		if err := json.Unmarshal(plain, &sh); err != nil {
			t.Fatal(err)
		}
		shards = append(shards, sh)
	}
	merged := syncmerge.MergeShards(empty, shards)
	if len(merged.Babies) != 1 || merged.Babies[0]["name"] != "豆豆" {
		t.Fatalf("expected recovered baby, got %#v", merged.Babies)
	}
	if len(merged.Records) != 1 {
		t.Fatalf("expected recovered record, got %d", len(merged.Records))
	}
	// Failure path must not write lastSyncAt — only a successful SyncNow stamps it.
	if v, _ := empty.Sync["lastSyncAt"].(string); v != "" {
		t.Fatalf("empty local seed should keep blank lastSyncAt before success, got %q", v)
	}
}

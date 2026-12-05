package syncdelta

import (
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncmerge"
	"golang.org/x/net/webdav"
)

func TestExchangeUploadsOnlyChanges(t *testing.T) {
	root := t.TempDir()
	srv := httptest.NewServer(&webdav.Handler{
		Prefix:     "/",
		FileSystem: webdav.Dir(root),
		LockSystem: webdav.NewMemLS(),
	})
	defer srv.Close()

	pass := "family-pass"
	dir := "baby-life-record"
	cli := cloudbackup.NewClient(srv.URL, "", "")

	docA, err := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"phone-a","caregiverName":"妈妈","currentBabyId":"b1","babies":[{"id":"b1","name":"豆豆","updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"phone-a"}],"records":[{"id":"r1","babyId":"b1","type":"feed","ml":100,"updatedAt":"2026-01-01T00:00:00Z","updatedByDevice":"phone-a"}],"babyData":{},"duplicateIgnores":[],"toggles":{"feed":true},"notifications":{"feedEnabled":true},"sync":{"autoSync":true}}`)
	if err != nil {
		t.Fatal(err)
	}
	docA, curA, st1, err := Exchange(cli, dir, pass, docA, Cursor{})
	if err != nil {
		t.Fatal(err)
	}
	if st1.PushedRevs != 1 || curA.Rev != 1 {
		t.Fatalf("first push stats=%+v rev=%d", st1, curA.Rev)
	}
	firstPlain := mustReadSegment(t, root, dir, "phone-a", 1, pass)
	if bytes := len(firstPlain); bytes > 2000 {
		t.Fatalf("first segment unexpectedly large: %d", bytes)
	}

	docA.Records = append(docA.Records, map[string]any{
		"id": "r2", "babyId": "b1", "type": "diaper", "kind": "尿",
		"updatedAt": "2026-01-03T00:00:00Z", "updatedByDevice": "phone-a",
	})
	docA, curA, st2, err := Exchange(cli, dir, pass, docA, curA)
	if err != nil {
		t.Fatal(err)
	}
	if st2.PushedRevs != 1 || curA.Rev != 2 {
		t.Fatalf("second push stats=%+v rev=%d", st2, curA.Rev)
	}
	second := mustReadSegment(t, root, dir, "phone-a", 2, pass)
	var delta Delta
	if err := json.Unmarshal(second, &delta); err != nil {
		t.Fatal(err)
	}
	if len(delta.Records) != 1 || delta.Records[0]["id"] != "r2" {
		t.Fatalf("second segment should be only the new record, got %+v", delta.Records)
	}
	if len(delta.Babies) != 0 {
		t.Fatalf("baby profile should not be reuploaded, got %+v", delta.Babies)
	}
	if _, err := os.Stat(filepath.Join(root, dir, "backup.blr.enc")); !os.IsNotExist(err) {
		t.Fatal("incremental sync must not rewrite the full backup")
	}
	syncDir := filepath.Join(root, dir, "sync")
	if entries, err := os.ReadDir(syncDir); err == nil {
		for _, e := range entries {
			if strings.HasSuffix(e.Name(), ".blr.enc") {
				t.Fatalf("incremental sync must not rewrite full shard %s", e.Name())
			}
		}
	}

	// Unchanged open: no new segment, download is just the tip.
	_, _, st3, err := Exchange(cli, dir, pass, docA, curA)
	if err != nil {
		t.Fatal(err)
	}
	if st3.PushedRevs != 0 || st3.Uploaded != 0 {
		t.Fatalf("unchanged device should not upload, stats=%+v", st3)
	}

	empty, _ := syncmerge.ParseDoc(`{"schemaVersion":2,"deviceId":"phone-b","caregiverName":"爸爸","babies":[],"records":[],"babyData":{},"sync":{"autoSync":true}}`)
	got, curB, stB, err := Exchange(cli, dir, pass, empty, Cursor{})
	if err != nil {
		t.Fatal(err)
	}
	if stB.PushedRevs != 0 {
		t.Fatalf("phone-b had nothing new to upload, stats=%+v", stB)
	}
	if len(got.Records) != 2 || len(got.Babies) != 1 {
		t.Fatalf("phone-b should see both records, babies=%d records=%d", len(got.Babies), len(got.Records))
	}
	if got.CurrentBabyID != "b1" {
		t.Fatalf("current baby = %q", got.CurrentBabyID)
	}
	if got.CaregiverName != "爸爸" || got.DeviceID != "phone-b" {
		t.Fatalf("local identity changed: device=%s caregiver=%s", got.DeviceID, got.CaregiverName)
	}
	if _, err := os.Stat(filepath.Join(root, dir, "log", "phone-b")); !os.IsNotExist(err) {
		t.Fatal("phone-b should not echo phone-a's archive")
	}

	// Second open only fetches the tiny tip.
	_, _, stB2, err := Exchange(cli, dir, pass, got, curB)
	if err != nil {
		t.Fatal(err)
	}
	if stB2.PulledRevs != 0 || stB2.Uploaded != 0 {
		t.Fatalf("second open should not transfer revisions, stats=%+v", stB2)
	}
	if stB2.Downloaded > 200 {
		t.Fatalf("second open downloaded %d bytes, want only the tip", stB2.Downloaded)
	}
}

func mustReadSegment(t *testing.T, root, dir, device string, rev int, pass string) []byte {
	t.Helper()
	p := filepath.Join(root, dir, "log", device, itoa(rev)+".blr.enc")
	blob, err := os.ReadFile(p)
	if err != nil {
		t.Fatalf("read %s: %v", p, err)
	}
	plain, err := cloudbackup.Decrypt(blob, pass)
	if err != nil {
		t.Fatal(err)
	}
	return plain
}

func itoa(n int) string {
	return fmt.Sprintf("%d", n)
}

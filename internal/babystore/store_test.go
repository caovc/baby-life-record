package babystore

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func demoJSON(t *testing.T) string {
	t.Helper()
	raw, err := json.Marshal(map[string]any{
		"records":  []any{},
		"sleeping": nil,
		"vaccines": []any{},
		"growth":   map[string]any{"h": 70.5, "w": 8.6, "hc": 44, "points": []any{}},
		"toggles":  map[string]any{"feed": true, "vaccine": true, "sleep": false, "sync": true},
		"tlDay":    0,
		"tlFilter": "全部",
		"statView": "week",
	})
	if err != nil {
		t.Fatal(err)
	}
	return string(raw)
}

func TestFreshBootstrapAndSaveLoad(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	demo := demoJSON(t)
	res, err := s.Bootstrap("", demo)
	if err != nil {
		t.Fatal(err)
	}
	if res.Status != StatusFresh {
		t.Fatalf("status=%s want fresh", res.Status)
	}
	if res.StateJSON == "" {
		t.Fatal("demo not stored")
	}
	if !strings.Contains(res.StateJSON, `"records"`) {
		t.Fatal("state missing records")
	}

	next := strings.Replace(res.StateJSON, `"feed":true`, `"feed":false`, 1)
	if err := s.SaveState(next); err != nil {
		t.Fatal(err)
	}
	got, err := s.LoadState()
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(got, `"feed":false`) {
		t.Fatalf("load mismatch: %s", got)
	}

	// Re-open
	s.Close()
	s2, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s2.Close()
	res2, err := s2.Bootstrap("", demo)
	if err != nil {
		t.Fatal(err)
	}
	if res2.Status != StatusLoaded {
		t.Fatalf("status=%s", res2.Status)
	}
	if !strings.Contains(res2.StateJSON, `"feed":false`) {
		t.Fatal("persisted state lost")
	}
}

func TestMigrateFromLegacy(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	demo := demoJSON(t)
	legacy := strings.Replace(demo, `"w":8.6`, `"w":9.1`, 1)
	res, err := s.Bootstrap(legacy, demo)
	if err != nil {
		t.Fatal(err)
	}
	if res.Status != StatusMigrated {
		t.Fatalf("status=%s", res.Status)
	}
	if !strings.Contains(res.StateJSON, `"w":9.1`) {
		t.Fatal("legacy not imported")
	}
}

func TestCorruptDoesNotOverwrite(t *testing.T) {
	dir := t.TempDir()
	dbPath := filepath.Join(dir, DBFileName)
	if err := os.WriteFile(dbPath, []byte("NOT A SQLITE DATABASE"), 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := Open(dir)
	// Open may return corrupt error
	_ = err
	demo := demoJSON(t)
	res, err := s.Bootstrap("", demo)
	if err != nil {
		t.Fatal(err)
	}
	if res.Status != StatusCorrupt {
		t.Fatalf("status=%s want corrupt", res.Status)
	}
	if res.BackupPath == "" {
		t.Fatal("expected backup path")
	}
	if _, err := os.Stat(res.BackupPath); err != nil {
		t.Fatalf("backup missing: %v", err)
	}
	// Must NOT have silently written demo as loaded
	if res.StateJSON != "" {
		t.Fatal("corrupt path must not return state to overwrite UI silently")
	}
}

func TestResetDemo(t *testing.T) {
	dir := t.TempDir()
	s, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	demo := demoJSON(t)
	if _, err := s.Bootstrap("", demo); err != nil {
		t.Fatal(err)
	}
	next := strings.Replace(demo, `"feed":true`, `"feed":false`, 1)
	_ = s.SaveState(next)
	res, err := s.ResetDemo(demo)
	if err != nil {
		t.Fatal(err)
	}
	if res.Status != StatusFresh {
		t.Fatalf("status=%s", res.Status)
	}
	if res.BackupPath == "" {
		t.Fatal("expected reset backup")
	}
}

func TestExportCSV(t *testing.T) {
	raw := `{"records":[{"id":1,"date":"2026-12-05","time":"09:00","type":"feed","mode":"瓶喂","ml":150}],"vaccines":[],"growth":{},"toggles":{}}`
	csv, err := ExportCSV(raw)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(csv, "id,babyId,babyName,date,time,type,caregiver,detail") {
		t.Fatal("header missing")
	}
	if !strings.Contains(csv, "feed") {
		t.Fatal("row missing")
	}
}

func TestResolveDataDirMobile(t *testing.T) {
	base := t.TempDir()
	dir, err := ResolveDataDir("宝宝生活记录", base)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(dir, base) {
		t.Fatalf("dir=%s", dir)
	}
}

func TestExportCSVOmitsSecrets(t *testing.T) {
	raw := `{"records":[{"id":"r1","date":"2026-12-05","time":"09:00","type":"feed","ml":150,"appPassword":"SHOULD_NOT_APPEAR","backupPassword":"ALSO_SECRET"}],"babies":[]}`
	csv, err := ExportCSV(raw)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(csv, "SHOULD_NOT_APPEAR") || strings.Contains(csv, "ALSO_SECRET") || strings.Contains(csv, "appPassword") || strings.Contains(csv, "backupPassword") {
		t.Fatalf("secrets leaked in csv: %s", csv)
	}
	if !strings.Contains(csv, "feed") {
		t.Fatal("row missing")
	}
}

package babystore

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestMigrateV1ToV2Idempotent(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	v1 := `{"records":[{"id":1,"date":"2026-12-01","time":"10:00","type":"feed","mode":"瓶喂","ml":120}],"vaccines":[],"growth":{"h":0,"w":0,"hc":0,"points":[]},"toggles":{"feed":true,"vaccine":true,"sleep":false,"sync":true},"baby":{"name":"豆豆","gender":"男","birth":"2026-01-01"}}`
	if err := st.SaveState(v1); err != nil {
		// SaveState may fail validate after our change if babies missing - use put via Bootstrap
		t.Log(err)
	}
	// Force put without migration path
	st.mu.Lock()
	if err := st.putStateLocked(v1); err != nil {
		st.mu.Unlock()
		t.Fatal(err)
	}
	_, _ = st.db.Exec(`INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, SchemaVerKey, "1")
	st.mu.Unlock()

	b1, mig1, err := st.MigrateToV2()
	if err != nil {
		t.Fatal(err)
	}
	if !mig1 {
		t.Fatal("expected first migration")
	}
	if b1 == "" {
		t.Fatal("expected backup path")
	}
	if _, err := os.Stat(b1); err != nil {
		t.Fatal("backup missing", err)
	}

	raw, err := st.LoadState()
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	_ = json.Unmarshal([]byte(raw), &m)
	babies, _ := m["babies"].([]any)
	if len(babies) != 1 {
		t.Fatalf("expected 1 baby, got %#v", m["babies"])
	}
	recs, _ := m["records"].([]any)
	if len(recs) != 1 {
		t.Fatal("records lost")
	}
	rm := recs[0].(map[string]any)
	if rm["babyId"] == nil || rm["babyId"] == "" {
		t.Fatal("record missing babyId")
	}

	// babies table
	var n int
	if err := st.db.QueryRow(`SELECT COUNT(*) FROM babies`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("babies table count=%d err=%v", n, err)
	}

	b2, mig2, err := st.MigrateToV2()
	if err != nil {
		t.Fatal(err)
	}
	if mig2 {
		t.Fatal("second migrate should be noop")
	}
	_ = b2
	_ = filepath.Base(b1)
}

func TestEnsureNicknameAvatarColumnsIdempotent(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	if _, _, err := st.MigrateToV2(); err != nil {
		t.Fatal(err)
	}
	// simulate old table without nickname by ensuring columns twice
	st.mu.Lock()
	err = st.ensureBabyExtraColumnsLocked()
	st.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	st.mu.Lock()
	err = st.ensureBabyExtraColumnsLocked()
	st.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	rows, err := st.db.Query(`PRAGMA table_info(babies)`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	have := map[string]bool{}
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt any
		_ = rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk)
		have[name] = true
	}
	if !have["nickname"] || !have["avatar_hash"] {
		t.Fatalf("missing columns: %#v", have)
	}
}

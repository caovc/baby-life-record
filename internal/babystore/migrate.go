package babystore

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/google/uuid"
)

const SchemaVerV2 = "2"

// MigrateToV2 backs up the DB file, creates babies table, and rewrites kv app_state
// from single-baby JSON into multi-baby schema. Idempotent: if schema is already 2
// and babies[] present, it is a no-op (still ensures babies table exists).
func (s *Store) MigrateToV2() (backupPath string, migrated bool, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.migrateToV2Locked()
}

func (s *Store) migrateToV2Locked() (backupPath string, migrated bool, err error) {
	if s.db == nil {
		return "", false, fmt.Errorf("database not open")
	}

	if err := s.ensureBabiesTableLocked(); err != nil {
		return "", false, err
	}

	var ver string
	_ = s.db.QueryRow(`SELECT value FROM meta WHERE key = ?`, SchemaVerKey).Scan(&ver)
	payload, err := s.getStateLocked()
	if err != nil && err != ErrEmpty {
		return "", false, err
	}
	if payload == "" {
		_, _ = s.db.Exec(`INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, SchemaVerKey, SchemaVerV2)
		return "", false, nil
	}

	var raw map[string]json.RawMessage
	if err := json.Unmarshal([]byte(payload), &raw); err != nil {
		return "", false, err
	}
	// Already v2?
	if _, hasBabies := raw["babies"]; hasBabies && ver == SchemaVerV2 {
		if err := s.syncBabiesTableFromStateLocked(payload); err != nil {
			return "", false, err
		}
		return "", false, nil
	}

	// Backup before rewrite
	backupPath, err = s.backupDBFilesLocked("migrate-v2")
	if err != nil {
		return "", false, err
	}

	newJSON, err := transformStateV1toV2(payload)
	if err != nil {
		return backupPath, false, err
	}
	if err := s.putStateLocked(newJSON); err != nil {
		return backupPath, false, err
	}
	if err := s.syncBabiesTableFromStateLocked(newJSON); err != nil {
		return backupPath, false, err
	}
	if _, err := s.db.Exec(`INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, SchemaVerKey, SchemaVerV2); err != nil {
		return backupPath, false, err
	}
	return backupPath, true, nil
}

func (s *Store) ensureBabiesTableLocked() error {
	_, err := s.db.Exec(`
CREATE TABLE IF NOT EXISTS babies (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  gender TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  birth_time TEXT,
  nickname TEXT,
  avatar_color TEXT,
  avatar_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_device TEXT,
  deleted INTEGER NOT NULL DEFAULT 0
);
`)
	if err != nil {
		return err
	}
	return s.ensureBabyExtraColumnsLocked()
}

// ensureBabyExtraColumnsLocked adds nickname/avatar_hash for DBs created before 0.3.0.
func (s *Store) ensureBabyExtraColumnsLocked() error {
	cols := map[string]bool{}
	rows, err := s.db.Query(`PRAGMA table_info(babies)`)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt any
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return err
		}
		cols[name] = true
	}
	alters := []struct{ col, def string }{
		{"nickname", "TEXT"},
		{"avatar_hash", "TEXT"},
	}
	for _, a := range alters {
		if cols[a.col] {
			continue
		}
		if _, err := s.db.Exec(`ALTER TABLE babies ADD COLUMN ` + a.col + ` ` + a.def); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) backupDBFilesLocked(tag string) (string, error) {
	ts := time.Now().Format("20060102-150405")
	backup := s.dbPath + "." + tag + "." + ts
	// Checkpoint so main file has data
	_, _ = s.db.Exec(`PRAGMA wal_checkpoint(FULL)`)
	for _, extra := range []string{"", "-wal", "-shm"} {
		src := s.dbPath + extra
		if _, e := os.Stat(src); e != nil {
			continue
		}
		dst := backup + extra
		in, err := os.ReadFile(src)
		if err != nil {
			return backup, err
		}
		if err := os.WriteFile(dst, in, 0o600); err != nil {
			return backup, err
		}
	}
	return backup, nil
}

func (s *Store) syncBabiesTableFromStateLocked(stateJSON string) error {
	var st struct {
		Babies []struct {
			ID              string `json:"id"`
			Name            string `json:"name"`
			Gender          string `json:"gender"`
			Birth           string `json:"birth"`
			BirthTime       string `json:"birthTime"`
			Nickname        string `json:"nickname"`
			AvatarColor     string `json:"avatarColor"`
			AvatarHash      string `json:"avatarHash"`
			CreatedAt       string `json:"createdAt"`
			UpdatedAt       string `json:"updatedAt"`
			UpdatedByDevice string `json:"updatedByDevice"`
			Deleted         bool   `json:"deleted"`
		} `json:"babies"`
	}
	if err := json.Unmarshal([]byte(stateJSON), &st); err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.Exec(`DELETE FROM babies`); err != nil {
		return err
	}
	for _, b := range st.Babies {
		del := 0
		if b.Deleted {
			del = 1
		}
		if b.CreatedAt == "" {
			b.CreatedAt = time.Now().UTC().Format(time.RFC3339Nano)
		}
		if b.UpdatedAt == "" {
			b.UpdatedAt = b.CreatedAt
		}
		if _, err := tx.Exec(`INSERT INTO babies(id,name,gender,birth_date,birth_time,nickname,avatar_color,avatar_hash,created_at,updated_at,updated_by_device,deleted)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, b.ID, b.Name, b.Gender, b.Birth, nullStr(b.BirthTime), nullStr(b.Nickname), nullStr(b.AvatarColor), nullStr(b.AvatarHash), b.CreatedAt, b.UpdatedAt, nullStr(b.UpdatedByDevice), del); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func nullStr(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func transformStateV1toV2(raw string) (string, error) {
	var m map[string]any
	if err := json.Unmarshal([]byte(raw), &m); err != nil {
		return "", err
	}
	now := time.Now().UTC().Format(time.RFC3339Nano)
	deviceID := strAny(m["deviceId"])
	if deviceID == "" {
		deviceID = uuid.NewString()
		m["deviceId"] = deviceID
	}
	if strAny(m["caregiverName"]) == "" {
		m["caregiverName"] = "我"
	}

	babies, _ := m["babies"].([]any)
	if len(babies) == 0 {
		babyID := uuid.NewString()
		name, gender, birth, birthTime := "宝宝", "女", "", ""
		if bm, ok := m["baby"].(map[string]any); ok && bm != nil {
			if n := strAny(bm["name"]); n != "" {
				name = n
			}
			if g := strAny(bm["gender"]); g != "" {
				gender = g
			}
			birth = strAny(bm["birth"])
			birthTime = strAny(bm["birthTime"])
		} else if hasLegacyData(m) {
			name, gender, birth = "小满", "女", "2026-04-03"
		}
		if birth == "" && !hasLegacyData(m) {
			// no baby yet — empty babies, needs setup
			m["babies"] = []any{}
			m["currentBabyId"] = nil
		} else {
			if birth == "" {
				birth = time.Now().Format("2006-01-02")
			}
			color := "#4CAF7D"
			b := map[string]any{
				"id": babyID, "name": name, "gender": gender, "birth": birth,
				"birthTime": birthTime, "avatarColor": color,
				"createdAt": now, "updatedAt": now, "updatedByDevice": deviceID, "deleted": false,
			}
			m["babies"] = []any{b}
			m["currentBabyId"] = babyID
			// wrap per-baby data
			bd := map[string]any{}
			entry := map[string]any{
				"sleeping": m["sleeping"], "vaccines": m["vaccines"], "growth": m["growth"],
				"updatedAt": now, "updatedByDevice": deviceID,
			}
			bd[babyID] = entry
			m["babyData"] = bd
			// attach babyId to records + uuid ids
			recs, _ := m["records"].([]any)
			newRecs := make([]any, 0, len(recs))
			for _, r := range recs {
				rm, ok := r.(map[string]any)
				if !ok {
					continue
				}
				rm = cloneAnyMap(rm)
				rm["babyId"] = babyID
				oldID := strAny(rm["id"])
				rm["id"] = uuid.NewString()
				if rm["createdAt"] == nil {
					rm["createdAt"] = now
				}
				if rm["updatedAt"] == nil {
					rm["updatedAt"] = now
				}
				rm["updatedByDevice"] = deviceID
				if rm["deleted"] == nil {
					rm["deleted"] = false
				}
				if rm["caregiverName"] == nil {
					rm["caregiverName"] = strAny(m["caregiverName"])
				}
				_ = oldID
				newRecs = append(newRecs, rm)
			}
			m["records"] = newRecs
		}
	}

	// Ensure babyData exists
	if _, ok := m["babyData"].(map[string]any); !ok {
		m["babyData"] = map[string]any{}
	}
	if m["duplicateIgnores"] == nil {
		m["duplicateIgnores"] = []any{}
	}
	if m["sync"] == nil {
		m["sync"] = map[string]any{"autoSync": true, "lastSyncAt": "", "lastSyncResult": ""}
	}
	m["schemaVersion"] = 2
	// keep legacy baby for a moment? remove to avoid confusion
	delete(m, "baby")
	// clear top-level sleeping/vaccines/growth if moved
	if bd, ok := m["babyData"].(map[string]any); ok && len(bd) > 0 {
		delete(m, "sleeping")
		delete(m, "vaccines")
		delete(m, "growth")
	}

	out, err := json.Marshal(m)
	return string(out), err
}

func hasLegacyData(m map[string]any) bool {
	if recs, ok := m["records"].([]any); ok && len(recs) > 0 {
		return true
	}
	if vac, ok := m["vaccines"].([]any); ok && len(vac) > 0 {
		return true
	}
	if g, ok := m["growth"].(map[string]any); ok {
		if pts, ok := g["points"].([]any); ok && len(pts) > 0 {
			return true
		}
	}
	return false
}

func cloneAnyMap(m map[string]any) map[string]any {
	b, _ := json.Marshal(m)
	var out map[string]any
	_ = json.Unmarshal(b, &out)
	return out
}

func strAny(v any) string {
	if v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return t
	default:
		return fmt.Sprint(t)
	}
}

// BackupPathDir exposes data dir for tests.
func (s *Store) Dir() string { return s.dir }

func BackupGlob(dir string) ([]string, error) {
	return filepath.Glob(filepath.Join(dir, DBFileName+".migrate-v2.*"))
}

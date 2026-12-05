package babystore

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	_ "modernc.org/sqlite"
)

const (
	DBFileName   = "baby-life-record.db"
	StateKey     = "app_state"
	SchemaVerKey = "schema_version"
	SchemaVer    = "1"
)

var (
	ErrCorrupt = errors.New("sqlite database corrupt or unreadable")
	ErrEmpty   = errors.New("no app state stored")
)

// Status codes returned to the frontend.
const (
	StatusLoaded   = "loaded"
	StatusFresh    = "fresh"    // first install, demo seeded
	StatusMigrated = "migrated" // imported from legacy JSON
	StatusCorrupt  = "corrupt"  // DB unusable; backup kept; not auto-reset
	StatusEmpty    = "empty"    // DB open but no payload (should not normally surface)
)

type Store struct {
	mu     sync.Mutex
	dir    string
	dbPath string
	db     *sql.DB
}

type BootstrapResult struct {
	Status     string `json:"status"`
	StateJSON  string `json:"stateJson"`
	DBPath     string `json:"dbPath"`
	Message    string `json:"message"`
	BackupPath string `json:"backupPath,omitempty"`
}

func ResolveDataDir(appName string, mobileStoragePath string) (string, error) {
	if mobileStoragePath != "" {
		dir := filepath.Join(mobileStoragePath, "data")
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return "", err
		}
		return dir, nil
	}
	// Desktop fallback: user config dir (persistent, not cache)
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		home, herr := os.UserHomeDir()
		if herr != nil {
			return "", fmt.Errorf("resolve data dir: %v / %v", err, herr)
		}
		base = filepath.Join(home, ".config")
	}
	dir := filepath.Join(base, appName)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	return dir, nil
}

func Open(dir string) (*Store, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	dbPath := filepath.Join(dir, DBFileName)
	s := &Store{dir: dir, dbPath: dbPath}
	if err := s.openDB(); err != nil {
		return s, err // s still usable for BackupPath / Recover paths; caller checks
	}
	return s, nil
}

func (s *Store) DBPath() string { return s.dbPath }

func (s *Store) openDB() error {
	dsn := fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(FULL)", filepath.ToSlash(s.dbPath))
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return err
	}
	db.SetMaxOpenConns(1)
	if err := db.Ping(); err != nil {
		_ = db.Close()
		return fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	if _, err := db.Exec(`
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
`); err != nil {
		_ = db.Close()
		return fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	if _, err := db.Exec(`INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)`, SchemaVerKey, SchemaVer); err != nil {
		_ = db.Close()
		return fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	s.db = db
	return nil
}

func (s *Store) Close() error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return nil
	}
	err := s.db.Close()
	s.db = nil
	return err
}

func (s *Store) quarantineCorrupt(reason error) (backupPath string, err error) {
	if s.db != nil {
		_ = s.db.Close()
		s.db = nil
	}
	ts := time.Now().Format("20060102-150405")
	backupPath = s.dbPath + ".corrupt." + ts
	// Also move WAL/SHM if present
	for _, extra := range []string{"", "-wal", "-shm"} {
		src := s.dbPath + extra
		if _, e := os.Stat(src); e != nil {
			continue
		}
		dst := backupPath + extra
		if renErr := os.Rename(src, dst); renErr != nil {
			return backupPath, fmt.Errorf("quarantine %s: %w (cause: %v)", src, renErr, reason)
		}
	}
	return backupPath, nil
}

// Bootstrap opens/creates the DB. If empty and legacyJSON is valid, imports it.
// If empty and no legacy, seeds demoJSON. Never silently overwrites on corruption.
func (s *Store) Bootstrap(legacyJSON, demoJSON string) (BootstrapResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	res := BootstrapResult{DBPath: s.dbPath}

	if s.db == nil {
		if err := s.openDB(); err != nil {
			backup, qerr := s.quarantineCorrupt(err)
			res.Status = StatusCorrupt
			res.BackupPath = backup
			res.Message = "数据库无法打开，已备份损坏文件。请选择重置演示数据，或联系支持恢复备份。"
			if qerr != nil {
				res.Message += " 备份失败: " + qerr.Error()
			}
			// Recreate empty DB shell so ResetDemo can proceed later
			_ = s.openDB()
			return res, nil
		}
	}

	payload, err := s.getStateLocked()
	if err != nil && !errors.Is(err, ErrEmpty) {
		backup, qerr := s.quarantineCorrupt(err)
		res.Status = StatusCorrupt
		res.BackupPath = backup
		res.Message = "数据库内容损坏，已备份。不会自动覆盖你的数据。"
		if qerr != nil {
			res.Message += " 备份失败: " + qerr.Error()
		}
		_ = s.openDB()
		return res, nil
	}

	if payload != "" {
		if err := validateStateJSON(payload); err != nil {
			backup, _ := s.quarantineCorrupt(err)
			res.Status = StatusCorrupt
			res.BackupPath = backup
			res.Message = "存储的状态 JSON 无效，已备份数据库。不会自动写入演示数据。"
			_ = s.openDB()
			return res, nil
		}
		backup, migrated, merr := s.migrateToV2Locked()
		if merr != nil {
			res.Status = StatusCorrupt
			res.Message = "多宝宝数据迁移失败：" + merr.Error()
			res.BackupPath = backup
			return res, nil
		}
		if payload2, e := s.getStateLocked(); e == nil && payload2 != "" {
			payload = payload2
		}
		res.Status = StatusLoaded
		res.StateJSON = payload
		res.Message = "已从 SQLite 加载"
		if migrated {
			res.Message = "已迁移到多宝宝数据模型"
			res.BackupPath = backup
		}
		return res, nil
	}

	// Empty DB
	legacy := strings.TrimSpace(legacyJSON)
	if legacy != "" {
		if err := validateStateJSON(legacy); err != nil {
			// Bad legacy — fall through to demo rather than corrupt DB
			legacy = ""
		} else {
			if err := s.putStateLocked(legacy); err != nil {
				return res, err
			}
			_, _, _ = s.migrateToV2Locked()
			if payload2, e := s.getStateLocked(); e == nil && payload2 != "" {
				legacy = payload2
			}
			res.Status = StatusMigrated
			res.StateJSON = legacy
			res.Message = "已从旧版 localStorage 迁移到 SQLite"
			return res, nil
		}
	}

	if err := validateStateJSON(demoJSON); err != nil {
		return res, fmt.Errorf("demo json invalid: %w", err)
	}
	if err := s.putStateLocked(demoJSON); err != nil {
		return res, err
	}
	_, _, _ = s.migrateToV2Locked()
	if payload2, e := s.getStateLocked(); e == nil && payload2 != "" {
		demoJSON = payload2
	}
	res.Status = StatusFresh
	res.StateJSON = demoJSON
	res.Message = "首次安装，已写入本地数据"
	return res, nil
}

func (s *Store) SaveState(stateJSON string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return errors.New("database not open")
	}
	if err := validateStateJSON(stateJSON); err != nil {
		return err
	}
	if err := s.putStateLocked(stateJSON); err != nil {
		return err
	}
	_ = s.ensureBabiesTableLocked()
	return s.syncBabiesTableFromStateLocked(stateJSON)
}

func (s *Store) LoadState() (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.db == nil {
		return "", errors.New("database not open")
	}
	return s.getStateLocked()
}

func (s *Store) ResetDemo(demoJSON string) (BootstrapResult, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res := BootstrapResult{DBPath: s.dbPath}

	if err := validateStateJSON(demoJSON); err != nil {
		return res, err
	}

	// Backup current DB if present
	if s.db != nil {
		_ = s.db.Close()
		s.db = nil
	}
	if _, err := os.Stat(s.dbPath); err == nil {
		ts := time.Now().Format("20060102-150405")
		backup := s.dbPath + ".reset." + ts
		_ = os.Rename(s.dbPath, backup)
		_ = os.Rename(s.dbPath+"-wal", backup+"-wal")
		_ = os.Rename(s.dbPath+"-shm", backup+"-shm")
		res.BackupPath = backup
	}

	if err := s.openDB(); err != nil {
		return res, err
	}
	if err := s.putStateLocked(demoJSON); err != nil {
		return res, err
	}
	res.Status = StatusFresh
	res.StateJSON = demoJSON
	res.Message = "已重置为演示数据"
	return res, nil
}

func (s *Store) getStateLocked() (string, error) {
	var value string
	err := s.db.QueryRow(`SELECT value FROM kv WHERE key = ?`, StateKey).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrEmpty
	}
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrCorrupt, err)
	}
	if strings.TrimSpace(value) == "" {
		return "", ErrEmpty
	}
	return value, nil
}

func (s *Store) putStateLocked(stateJSON string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	now := time.Now().UTC().Format(time.RFC3339Nano)
	if _, err := tx.Exec(`
INSERT INTO kv(key, value, updated_at) VALUES(?,?,?)
ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
`, StateKey, stateJSON, now); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	// Ensure durable
	_, _ = s.db.Exec(`PRAGMA wal_checkpoint(FULL)`)
	return nil
}

func validateStateJSON(raw string) error {
	var obj map[string]json.RawMessage
	if err := json.Unmarshal([]byte(raw), &obj); err != nil {
		return fmt.Errorf("invalid json: %w", err)
	}
	if _, ok := obj["records"]; !ok {
		return fmt.Errorf("missing field %q", "records")
	}
	if _, ok := obj["toggles"]; !ok {
		return fmt.Errorf("missing field %q", "toggles")
	}
	// v1 has vaccines+growth; v2 may keep them inside babyData
	if _, ok := obj["babies"]; !ok {
		for _, key := range []string{"vaccines", "growth"} {
			if _, ok := obj[key]; !ok {
				return fmt.Errorf("missing field %q", key)
			}
		}
	}
	return nil
}

// ExportCSV builds CSV from the stored state JSON.
func ExportCSV(stateJSON string) (string, error) {
	var st struct {
		Babies []struct {
			ID       string `json:"id"`
			Name     string `json:"name"`
			Nickname string `json:"nickname"`
			Deleted  bool   `json:"deleted"`
		} `json:"babies"`
		Records []map[string]any `json:"records"`
	}
	if err := json.Unmarshal([]byte(stateJSON), &st); err != nil {
		return "", err
	}
	names := map[string]string{}
	for _, baby := range st.Babies {
		if baby.Deleted {
			continue
		}
		names[baby.ID] = DisplayName(baby.Name, baby.Nickname, "宝宝")
	}
	var b strings.Builder
	b.WriteString("id,babyId,babyName,date,time,type,caregiver,detail\n")
	for _, r := range st.Records {
		if deleted, ok := r["deleted"].(bool); ok && deleted {
			continue
		}
		id := fmt.Sprint(r["id"])
		babyID := fmt.Sprint(r["babyId"])
		babyName := names[babyID]
		if babyName == "" {
			babyName = "宝宝"
		}
		date := fmt.Sprint(r["date"])
		tm := fmt.Sprint(r["time"])
		typ := fmt.Sprint(r["type"])
		care := fmt.Sprint(r["caregiverName"])
		if care == "<nil>" {
			care = ""
		}
		detail, _ := json.Marshal(scrubExportRecord(r))
		esc := strings.ReplaceAll(string(detail), `"`, `""`)
		b.WriteString(fmt.Sprintf("%s,%s,%s,%s,%s,%s,%s,\"%s\"\n", id, babyID, babyName, date, tm, typ, care, esc))
	}
	return b.String(), nil
}

// scrubExportRecord drops credential-like keys so CSV never carries
// the app password or backup passphrase, even if they were ever mixed into a record.
func scrubExportRecord(r map[string]any) map[string]any {
	out := make(map[string]any, len(r))
	for k, v := range r {
		lk := strings.ToLower(k)
		if strings.Contains(lk, "password") || strings.Contains(lk, "passphrase") || strings.Contains(lk, "secret") || strings.Contains(lk, "token") {
			continue
		}
		out[k] = v
	}
	return out
}

package cloudbackup

import (
	"encoding/json"
	"os"
	"path/filepath"
)

const (
	DefaultDAVURL   = "https://dav.jianguoyun.com/dav/"
	DefaultRemoteDir = "baby-life-record"
	BackupFileName  = "backup.blr.enc"
	SettingsFile    = "webdav-settings.json"
)

type Settings struct {
	URL            string `json:"url"`
	Username       string `json:"username"`
	AppPassword    string `json:"appPassword"`    // 坚果云第三方应用密码
	BackupPassword string `json:"backupPassword"` // 本地加密口令（不上云明文）
	RemoteDir      string `json:"remoteDir"`
}

func SettingsPath(dataDir string) string {
	return filepath.Join(dataDir, SettingsFile)
}

func LoadSettings(dataDir string) (Settings, error) {
	s := Settings{URL: DefaultDAVURL, RemoteDir: DefaultRemoteDir}
	raw, err := os.ReadFile(SettingsPath(dataDir))
	if err != nil {
		if os.IsNotExist(err) {
			return s, nil
		}
		return s, err
	}
	if err := json.Unmarshal(raw, &s); err != nil {
		return s, err
	}
	if s.URL == "" {
		s.URL = DefaultDAVURL
	}
	if s.RemoteDir == "" {
		s.RemoteDir = DefaultRemoteDir
	}
	return s, nil
}

func SaveSettings(dataDir string, s Settings) error {
	if s.URL == "" {
		s.URL = DefaultDAVURL
	}
	if s.RemoteDir == "" {
		s.RemoteDir = DefaultRemoteDir
	}
	raw, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return err
	}
	path := SettingsPath(dataDir)
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// PublicSettings hides secrets for UI display (masked).
type PublicSettings struct {
	URL              string `json:"url"`
	Username         string `json:"username"`
	RemoteDir        string `json:"remoteDir"`
	HasAppPassword   bool   `json:"hasAppPassword"`
	HasBackupPassword bool  `json:"hasBackupPassword"`
}

func (s Settings) Public() PublicSettings {
	return PublicSettings{
		URL:               s.URL,
		Username:          s.Username,
		RemoteDir:         s.RemoteDir,
		HasAppPassword:    s.AppPassword != "",
		HasBackupPassword: s.BackupPassword != "",
	}
}

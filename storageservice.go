package main

import (
	"fmt"

	"github.com/babylife/record/internal/babystore"
	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncflow"
	"github.com/wailsapp/wails/v3/pkg/application"
)

const appDataName = "baby-life-record"

// StorageService exposes SQLite persistence + Jianguoyun WebDAV backup.
type StorageService struct {
	store   *babystore.Store
	dataDir string
}

func NewStorageService() *StorageService {
	return &StorageService{}
}

func (s *StorageService) ensure() error {
	if s.store != nil && s.dataDir != "" {
		return nil
	}
	dir, err := babystore.ResolveDataDir(appDataName, application.Mobile.StoragePath())
	if err != nil {
		return err
	}
	s.dataDir = dir
	st, err := babystore.Open(dir)
	s.store = st // Open may still return a Store for backup/recover paths
	if err != nil {
		return err
	}
	return nil
}

func (s *StorageService) Bootstrap(legacyJSON string, demoJSON string) (babystore.BootstrapResult, error) {
	if err := s.ensure(); err != nil {
		return babystore.BootstrapResult{}, err
	}
	return s.store.Bootstrap(legacyJSON, demoJSON)
}

func (s *StorageService) SaveState(stateJSON string) error {
	if err := s.ensure(); err != nil {
		return err
	}
	return s.store.SaveState(stateJSON)
}

func (s *StorageService) LoadState() (string, error) {
	if err := s.ensure(); err != nil {
		return "", err
	}
	return s.store.LoadState()
}

func (s *StorageService) ResetDemo(demoJSON string) (babystore.BootstrapResult, error) {
	if err := s.ensure(); err != nil {
		return babystore.BootstrapResult{}, err
	}
	return s.store.ResetDemo(demoJSON)
}

func (s *StorageService) ExportCSV() (string, error) {
	if err := s.ensure(); err != nil {
		return "", err
	}
	raw, err := s.store.LoadState()
	if err != nil {
		return "", err
	}
	return babystore.ExportCSV(raw)
}

func (s *StorageService) DBPath() string {
	_ = s.ensure()
	if s.store == nil {
		return ""
	}
	return s.store.DBPath()
}

func (s *StorageService) Ping() string {
	return fmt.Sprintf("ok:%s", s.DBPath())
}

// --- WebDAV / 坚果云 ---

func (s *StorageService) GetCloudSettings() (cloudbackup.PublicSettings, error) {
	if err := s.ensure(); err != nil {
		return cloudbackup.PublicSettings{}, err
	}
	st, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return cloudbackup.PublicSettings{}, err
	}
	return st.Public(), nil
}

// SaveCloudSettings updates fields. Empty appPassword / backupPassword keep previous secrets.
func (s *StorageService) SaveCloudSettings(url, username, appPassword, backupPassword, remoteDir string) (cloudbackup.PublicSettings, error) {
	if err := s.ensure(); err != nil {
		return cloudbackup.PublicSettings{}, err
	}
	cur, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return cloudbackup.PublicSettings{}, err
	}
	if url != "" {
		cur.URL = url
	}
	cur.Username = username
	if appPassword != "" {
		cur.AppPassword = appPassword
	}
	if backupPassword != "" {
		cur.BackupPassword = backupPassword
	}
	if remoteDir != "" {
		cur.RemoteDir = remoteDir
	}
	if err := cloudbackup.SaveSettings(s.dataDir, cur); err != nil {
		return cloudbackup.PublicSettings{}, err
	}
	return cur.Public(), nil
}

type CloudResult struct {
	OK        bool   `json:"ok"`
	Message   string `json:"message"`
	StateJSON string `json:"stateJson,omitempty"`
}

func (s *StorageService) BackupToCloud() (CloudResult, error) {
	if err := s.ensure(); err != nil {
		return CloudResult{}, err
	}
	cfg, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("", err)}, nil
	}
	if cfg.Username == "" || cfg.AppPassword == "" {
		return CloudResult{OK: false, Message: "请先填写坚果云账号和第三方应用密码"}, nil
	}
	if cfg.BackupPassword == "" {
		return CloudResult{OK: false, Message: "请先设置备份加密口令（用于本地加密，不会明文上传）"}, nil
	}
	raw, err := s.store.LoadState()
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("读取本地数据失败：", err)}, nil
	}
	enc, err := cloudbackup.Encrypt([]byte(raw), cfg.BackupPassword)
	if err != nil {
		return CloudResult{OK: false, Message: "加密备份失败"}, nil
	}
	cli := cloudbackup.NewClient(cfg.URL, cfg.Username, cfg.AppPassword)
	if err := cli.Put(cfg.RemoteDir, cloudbackup.BackupFileName, enc); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("上传备份失败：", err)}, nil
	}
	return CloudResult{OK: true, Message: "已加密备份到云端 /" + cfg.RemoteDir + "/" + cloudbackup.BackupFileName}, nil
}

func (s *StorageService) RestoreFromCloud() (CloudResult, error) {
	if err := s.ensure(); err != nil {
		return CloudResult{}, err
	}
	cfg, err := cloudbackup.LoadSettings(s.dataDir)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("", err)}, nil
	}
	if cfg.Username == "" || cfg.AppPassword == "" {
		return CloudResult{OK: false, Message: "请先填写坚果云账号和第三方应用密码"}, nil
	}
	if cfg.BackupPassword == "" {
		return CloudResult{OK: false, Message: "请填写备份加密口令以解密云端文件"}, nil
	}
	cli := cloudbackup.NewClient(cfg.URL, cfg.Username, cfg.AppPassword)
	blob, err := cli.Get(cfg.RemoteDir, cloudbackup.BackupFileName)
	if err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("下载云端备份失败：", err)}, nil
	}
	plain, err := cloudbackup.Decrypt(blob, cfg.BackupPassword)
	if err != nil {
		return CloudResult{OK: false, Message: "解密失败，请确认备份加密口令是否正确"}, nil
	}
	if err := s.store.SaveState(string(plain)); err != nil {
		return CloudResult{OK: false, Message: syncflow.UserFacingErr("写入本地失败：", err)}, nil
	}
	return CloudResult{OK: true, Message: "已从云端恢复并写入本地 SQLite", StateJSON: string(plain)}, nil
}

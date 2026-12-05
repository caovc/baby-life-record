package cloudbackup

import (
	"fmt"
	"path"
	"strings"
)

const SyncSubDir = "sync"

func SyncDir(remoteDir string) string {
	return path.Join(strings.Trim(remoteDir, "/"), SyncSubDir)
}

func ShardFileName(deviceID string) string {
	id := strings.ReplaceAll(deviceID, "/", "_")
	if id == "" {
		id = "unknown"
	}
	return id + ".blr.enc"
}

func IsShardName(name string) bool {
	return strings.HasSuffix(name, ".blr.enc") && name != BackupFileName
}

func EncryptShard(plain []byte, pass string) ([]byte, error) {
	return Encrypt(plain, pass)
}

func DecryptShard(blob []byte, pass string) ([]byte, error) {
	return Decrypt(blob, pass)
}

func PutShard(cli *Client, remoteDir, deviceID string, enc []byte) error {
	dir := SyncDir(remoteDir)
	if err := cli.EnsureDir(remoteDir); err != nil {
		return err
	}
	if err := cli.EnsureDir(dir); err != nil {
		return err
	}
	return cli.Put(dir, ShardFileName(deviceID), enc)
}

func ListShards(cli *Client, remoteDir string) ([]string, error) {
	dir := SyncDir(remoteDir)
	names, err := cli.List(dir)
	if err != nil {
		// missing sync dir -> empty
		if strings.Contains(err.Error(), "404") {
			return nil, nil
		}
		return nil, err
	}
	var out []string
	for _, n := range names {
		if IsShardName(n) {
			out = append(out, n)
		}
	}
	return out, nil
}

func GetShard(cli *Client, remoteDir, filename string) ([]byte, error) {
	return cli.Get(SyncDir(remoteDir), filename)
}

func ImportLegacyBackupIfNeeded(cli *Client, remoteDir, pass string) ([]byte, error) {
	blob, err := cli.Get(remoteDir, BackupFileName)
	if err != nil {
		return nil, err
	}
	plain, err := Decrypt(blob, pass)
	if err != nil {
		return nil, fmt.Errorf("解密旧备份失败：%w", err)
	}
	return plain, nil
}

const AvatarRemoteSubdir = "avatars"

func AvatarRemoteName(hash string) string {
	return hash + ".blr.enc"
}

// PutAvatar uploads an encrypted avatar blob; filename is content-hash so identical
// photos are naturally deduplicated across babies/devices.
func PutAvatar(cli *Client, remoteDir, hash string, enc []byte) error {
	if err := cli.EnsureDir(remoteDir); err != nil {
		return err
	}
	sub := path.Join(strings.Trim(remoteDir, "/"), AvatarRemoteSubdir)
	if err := cli.EnsureDir(sub); err != nil {
		return err
	}
	return cli.Put(sub, AvatarRemoteName(hash), enc)
}

func GetAvatar(cli *Client, remoteDir, hash string) ([]byte, error) {
	sub := path.Join(strings.Trim(remoteDir, "/"), AvatarRemoteSubdir)
	return cli.Get(sub, AvatarRemoteName(hash))
}

// ListAvatarHashes returns content hashes present under remoteDir/avatars/.
func ListAvatarHashes(cli *Client, remoteDir string) ([]string, error) {
	sub := path.Join(strings.Trim(remoteDir, "/"), AvatarRemoteSubdir)
	names, err := cli.List(sub)
	if err != nil {
		if strings.Contains(err.Error(), "404") || strings.Contains(err.Error(), "Not Found") {
			return nil, nil
		}
		return nil, err
	}
	var out []string
	for _, n := range names {
		base := path.Base(strings.TrimSuffix(n, "/"))
		if strings.HasSuffix(base, ".blr.enc") {
			out = append(out, strings.TrimSuffix(base, ".blr.enc"))
		}
	}
	return out, nil
}

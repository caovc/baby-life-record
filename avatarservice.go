package main

import (
	"encoding/base64"
	"strings"

	"github.com/babylife/record/internal/avatar"
	"github.com/babylife/record/internal/cloudbackup"
)

type AvatarResult struct {
	OK      bool   `json:"ok"`
	Message string `json:"message,omitempty"`
	Hash    string `json:"hash,omitempty"`
	DataURL string `json:"dataUrl,omitempty"`
}

// SaveAvatarJPEGBase64 stores a cropped/compressed JPEG under avatars/<sha256>.jpg.
func (s *StorageService) SaveAvatarJPEGBase64(b64 string) (AvatarResult, error) {
	if err := s.ensure(); err != nil {
		return AvatarResult{}, err
	}
	raw := strings.TrimSpace(b64)
	if i := strings.Index(raw, ","); i >= 0 && strings.Contains(strings.ToLower(raw[:i]), "base64") {
		raw = raw[i+1:]
	}
	bin, err := base64.StdEncoding.DecodeString(raw)
	if err != nil {
		return AvatarResult{OK: false, Message: "图片解码失败"}, nil
	}
	hash, _, err := avatar.SaveJPEG(s.dataDir, bin)
	if err != nil {
		return AvatarResult{OK: false, Message: err.Error()}, nil
	}
	return AvatarResult{OK: true, Hash: hash, Message: "头像已保存"}, nil
}

// GetAvatarDataURL returns data:image/jpeg;base64,... for a content hash.
func (s *StorageService) GetAvatarDataURL(hash string) (AvatarResult, error) {
	if err := s.ensure(); err != nil {
		return AvatarResult{}, err
	}
	bin, err := avatar.ReadJPEG(s.dataDir, hash)
	if err != nil {
		return AvatarResult{OK: false, Message: "头像文件不存在"}, nil
	}
	return AvatarResult{
		OK:      true,
		Hash:    strings.ToLower(strings.TrimSpace(hash)),
		DataURL: "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(bin),
	}, nil
}

// AvatarExists reports whether a local avatar file is present.
func (s *StorageService) AvatarExists(hash string) (bool, error) {
	if err := s.ensure(); err != nil {
		return false, err
	}
	return avatar.Exists(s.dataDir, hash), nil
}

func (s *StorageService) syncAvatarsWith(cli *cloudbackup.Client, remoteDir, pass, stateJSON string) (uploaded, uploadedBytes, downloaded, downloadedBytes int, warn string) {
	hashes := avatar.CollectHashesFromStateJSON(stateJSON)
	if len(hashes) == 0 {
		return 0, 0, 0, 0, ""
	}
	remote, err := cloudbackup.ListAvatarHashes(cli, remoteDir)
	if err != nil {
		return 0, 0, 0, 0, "列出云端头像失败：" + err.Error()
	}
	remoteSet := map[string]bool{}
	for _, h := range remote {
		remoteSet[strings.ToLower(h)] = true
	}
	for _, h := range hashes {
		h = strings.ToLower(h)
		if avatar.Exists(s.dataDir, h) {
			if remoteSet[h] {
				continue
			}
			bin, rerr := avatar.ReadJPEG(s.dataDir, h)
			if rerr != nil {
				continue
			}
			enc, eerr := cloudbackup.EncryptShard(bin, pass)
			if eerr != nil {
				warn = eerr.Error()
				continue
			}
			if perr := cloudbackup.PutAvatar(cli, remoteDir, h, enc); perr != nil {
				warn = perr.Error()
				continue
			}
			uploaded++
			uploadedBytes += len(enc)
			continue
		}
		// missing locally — try download
		blob, gerr := cloudbackup.GetAvatar(cli, remoteDir, h)
		if gerr != nil {
			continue
		}
		plain, derr := cloudbackup.DecryptShard(blob, pass)
		if derr != nil {
			warn = "解密头像失败：" + derr.Error()
			continue
		}
		if _, _, serr := avatar.SaveJPEG(s.dataDir, plain); serr != nil {
			warn = serr.Error()
			continue
		}
		downloaded++
		downloadedBytes += len(blob)
	}
	return uploaded, uploadedBytes, downloaded, downloadedBytes, warn
}

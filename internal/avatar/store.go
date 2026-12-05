package avatar

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

const MaxBytes = 2 << 20 // 2 MiB after compress

// Dir returns the avatars directory under dataDir.
func Dir(dataDir string) string {
	return filepath.Join(dataDir, "avatars")
}

func EnsureDir(dataDir string) error {
	return os.MkdirAll(Dir(dataDir), 0o700)
}

func PathForHash(dataDir, hash string) string {
	hash = strings.ToLower(strings.TrimSpace(hash))
	return filepath.Join(Dir(dataDir), hash+".jpg")
}

func HashBytes(b []byte) string {
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])
}

// SaveJPEG writes compressed JPEG bytes under avatars/<hash>.jpg (idempotent by hash).
func SaveJPEG(dataDir string, jpeg []byte) (hash string, path string, err error) {
	if len(jpeg) == 0 {
		return "", "", fmt.Errorf("empty image")
	}
	if len(jpeg) > MaxBytes {
		return "", "", fmt.Errorf("image too large (%d bytes)", len(jpeg))
	}
	// jpeg magic
	if len(jpeg) < 3 || jpeg[0] != 0xff || jpeg[1] != 0xd8 {
		return "", "", fmt.Errorf("not a JPEG")
	}
	if err := EnsureDir(dataDir); err != nil {
		return "", "", err
	}
	hash = HashBytes(jpeg)
	path = PathForHash(dataDir, hash)
	if _, e := os.Stat(path); e == nil {
		return hash, path, nil
	}
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, jpeg, 0o600); err != nil {
		return "", "", err
	}
	if err := os.Rename(tmp, path); err != nil {
		_ = os.Remove(tmp)
		return "", "", err
	}
	return hash, path, nil
}

func ReadJPEG(dataDir, hash string) ([]byte, error) {
	hash = strings.ToLower(strings.TrimSpace(hash))
	if hash == "" || strings.ContainsAny(hash, "/\\.") {
		return nil, fmt.Errorf("invalid hash")
	}
	return os.ReadFile(PathForHash(dataDir, hash))
}

func Exists(dataDir, hash string) bool {
	if hash == "" {
		return false
	}
	_, err := os.Stat(PathForHash(dataDir, hash))
	return err == nil
}

// CollectHashesFromStateJSON pulls avatarHash from babies[].
func CollectHashesFromStateJSON(stateJSON string) []string {
	var st struct {
		Babies []struct {
			AvatarHash string `json:"avatarHash"`
			Deleted    bool   `json:"deleted"`
		} `json:"babies"`
	}
	if err := json.Unmarshal([]byte(stateJSON), &st); err != nil {
		return nil
	}
	seen := map[string]struct{}{}
	var out []string
	for _, b := range st.Babies {
		if b.Deleted {
			continue
		}
		h := strings.ToLower(strings.TrimSpace(b.AvatarHash))
		if h == "" {
			continue
		}
		if _, ok := seen[h]; ok {
			continue
		}
		seen[h] = struct{}{}
		out = append(out, h)
	}
	return out
}

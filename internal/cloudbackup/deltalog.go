package cloudbackup

import (
	"encoding/json"
	"fmt"
	"path"
	"strings"
)

// Delta logs live under remoteDir/log/{deviceId}/{rev}.blr.enc.
// tip.json in that folder is a few dozen bytes and names the newest rev.
// Older rev files are never rewritten, so a later sync does not reupload history.

const logSubDir = "log"

func LogRoot(remoteDir string) string {
	return path.Join(strings.Trim(remoteDir, "/"), logSubDir)
}

func SafeDeviceID(id string) string {
	id = strings.TrimSpace(id)
	id = strings.ReplaceAll(id, "/", "_")
	id = strings.ReplaceAll(id, "..", "_")
	if id == "" {
		return "unknown"
	}
	return id
}

func logDeviceDir(remoteDir, deviceID string) string {
	return path.Join(LogRoot(remoteDir), SafeDeviceID(deviceID))
}

func deltaName(rev int) string {
	return fmt.Sprintf("%d.blr.enc", rev)
}

func ListLogDevices(cli *Client, remoteDir string) ([]string, error) {
	names, err := cli.List(LogRoot(remoteDir))
	if err != nil {
		if isMissing(err) {
			return nil, nil
		}
		return nil, err
	}
	var out []string
	for _, n := range names {
		n = path.Base(strings.TrimSuffix(n, "/"))
		if n == "" || n == logSubDir || strings.Contains(n, ".") {
			continue
		}
		out = append(out, n)
	}
	return out, nil
}

func PutDelta(cli *Client, remoteDir, deviceID string, rev int, enc []byte) error {
	if err := cli.EnsureDir(remoteDir); err != nil {
		return err
	}
	if err := cli.EnsureDir(LogRoot(remoteDir)); err != nil {
		return err
	}
	dir := logDeviceDir(remoteDir, deviceID)
	if err := cli.EnsureDir(dir); err != nil {
		return err
	}
	return cli.Put(dir, deltaName(rev), enc)
}

func GetDelta(cli *Client, remoteDir, deviceID string, rev int) ([]byte, error) {
	return cli.Get(logDeviceDir(remoteDir, deviceID), deltaName(rev))
}

func PutTip(cli *Client, remoteDir, deviceID string, rev int) error {
	dir := logDeviceDir(remoteDir, deviceID)
	if err := cli.EnsureDir(remoteDir); err != nil {
		return err
	}
	if err := cli.EnsureDir(LogRoot(remoteDir)); err != nil {
		return err
	}
	if err := cli.EnsureDir(dir); err != nil {
		return err
	}
	body, err := json.Marshal(struct {
		Rev int `json:"rev"`
	}{Rev: rev})
	if err != nil {
		return err
	}
	return cli.Put(dir, "tip.json", body)
}

func GetTip(cli *Client, remoteDir, deviceID string) (rev int, nbytes int, err error) {
	body, err := cli.Get(logDeviceDir(remoteDir, deviceID), "tip.json")
	if err != nil {
		if isMissing(err) {
			return 0, 0, nil
		}
		return 0, 0, err
	}
	var tip struct {
		Rev int `json:"rev"`
	}
	if err := json.Unmarshal(body, &tip); err != nil {
		return 0, len(body), err
	}
	return tip.Rev, len(body), nil
}

// IsNotFound reports a missing WebDAV object. Callers use it to try the next source.
func IsNotFound(err error) bool {
	return isMissing(err)
}

func isMissing(err error) bool {
	if err == nil {
		return false
	}
	msg := err.Error()
	return strings.Contains(msg, "404") || strings.Contains(msg, "不存在") || strings.Contains(strings.ToLower(msg), "not found")
}

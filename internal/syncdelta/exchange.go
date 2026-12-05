package syncdelta

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"

	"github.com/babylife/record/internal/cloudbackup"
	"github.com/babylife/record/internal/syncmerge"
)

// Stats counts bytes of record payloads moved in one exchange.
// Directory listings and avatar files are not included.
type Stats struct {
	Uploaded   int
	Downloaded int
	PushedRevs int
	PulledRevs int
}

// Exchange pulls other devices' new revisions, merges them, then uploads only
// this device's changes since the cursor. Full history is not reuploaded.
func Exchange(cli *cloudbackup.Client, remoteDir, pass string, doc *syncmerge.Doc, cur Cursor) (*syncmerge.Doc, Cursor, Stats, error) {
	cur.normalize()
	if doc == nil {
		return nil, cur, Stats{}, fmt.Errorf("没有本地档案")
	}
	var stats Stats

	names, err := cloudbackup.ListShards(cli, remoteDir)
	if err != nil {
		return doc, cur, stats, err
	}
	for _, name := range names {
		if cur.Legacy[name] {
			continue
		}
		blob, err := cloudbackup.GetShard(cli, remoteDir, name)
		if err != nil {
			return doc, cur, stats, fmt.Errorf("下载旧分片 %s：%w", name, err)
		}
		stats.Downloaded += len(blob)
		sh, err := decodeShard(blob, pass)
		if err != nil {
			return doc, cur, stats, fmt.Errorf("读取旧分片 %s：%w", name, err)
		}
		doc = syncmerge.MergeShards(doc, []syncmerge.Shard{sh})
		NoteApplied(&cur.Stamps, sh)
		cur.Legacy[name] = true
		stats.PulledRevs++
	}

	if len(names) == 0 && !cur.TriedLegacyBackup {
		plain, ierr := cloudbackup.ImportLegacyBackupIfNeeded(cli, remoteDir, pass)
		if ierr != nil && !cloudbackup.IsNotFound(ierr) {
			return doc, cur, stats, fmt.Errorf("读取整份备份：%w", ierr)
		}
		cur.TriedLegacyBackup = true
		if ierr == nil && len(plain) > 0 {
			stats.Downloaded += len(plain)
			legacy, perr := syncmerge.ParseDoc(string(plain))
			if perr != nil {
				return doc, cur, stats, fmt.Errorf("读取整份备份：%w", perr)
			}
			sh := legacy.ToShard()
			doc = syncmerge.MergeShards(doc, []syncmerge.Shard{sh})
			NoteApplied(&cur.Stamps, sh)
			stats.PulledRevs++
		}
	}

	devices, err := cloudbackup.ListLogDevices(cli, remoteDir)
	if err != nil {
		return doc, cur, stats, err
	}
	self := cloudbackup.SafeDeviceID(doc.DeviceID)
	for _, id := range devices {
		if id == self {
			continue
		}
		tip, tipN, err := cloudbackup.GetTip(cli, remoteDir, id)
		if err != nil {
			return doc, cur, stats, fmt.Errorf("读取 %s 的同步进度：%w", id, err)
		}
		stats.Downloaded += tipN
		have := cur.Peers[id]
		if tip <= have {
			continue
		}
		for rev := have + 1; rev <= tip; rev++ {
			blob, err := cloudbackup.GetDelta(cli, remoteDir, id, rev)
			if err != nil {
				return doc, cur, stats, fmt.Errorf("下载 %s 的第 %d 次变更：%w", id, rev, err)
			}
			stats.Downloaded += len(blob)
			sh, err := decodeShard(blob, pass)
			if err != nil {
				return doc, cur, stats, fmt.Errorf("解密 %s 的第 %d 次变更：%w", id, rev, err)
			}
			doc = syncmerge.MergeShards(doc, []syncmerge.Shard{sh})
			NoteApplied(&cur.Stamps, sh)
			cur.Peers[id] = rev
			stats.PulledRevs++
		}
	}

	syncmerge.EnsureCurrentBaby(doc)

	delta := Diff(doc, cur.Stamps)
	if delta.Empty() {
		return doc, cur, stats, nil
	}
	next := cur.Rev + 1
	delta.DeviceID = doc.DeviceID
	raw, err := json.Marshal(delta)
	if err != nil {
		return doc, cur, stats, err
	}
	enc, err := cloudbackup.Encrypt(raw, pass)
	if err != nil {
		return doc, cur, stats, err
	}
	if err := cloudbackup.PutDelta(cli, remoteDir, doc.DeviceID, next, enc); err != nil {
		return doc, cur, stats, fmt.Errorf("上传本机变更：%w", err)
	}
	stats.Uploaded += len(enc)
	if err := cloudbackup.PutTip(cli, remoteDir, doc.DeviceID, next); err != nil {
		return doc, cur, stats, fmt.Errorf("更新本机同步进度：%w", err)
	}
	stats.Uploaded += len(fmtTip(next))
	cur.Rev = next
	NoteApplied(&cur.Stamps, delta.AsShard())
	stats.PushedRevs++
	return doc, cur, stats, nil
}

func fmtTip(rev int) []byte {
	b, _ := json.Marshal(struct {
		Rev int `json:"rev"`
	}{Rev: rev})
	return b
}

func decodeShard(blob []byte, pass string) (syncmerge.Shard, error) {
	plain, err := cloudbackup.Decrypt(blob, pass)
	if err != nil {
		return syncmerge.Shard{}, err
	}
	var sh syncmerge.Shard
	if uerr := json.Unmarshal(plain, &sh); uerr == nil && shardHasBody(sh) {
		return sh, nil
	}
	doc, err2 := syncmerge.ParseDoc(string(plain))
	if err2 != nil {
		return syncmerge.Shard{}, err2
	}
	return doc.ToShard(), nil
}

func shardHasBody(sh syncmerge.Shard) bool {
	return sh.DeviceID != "" || len(sh.Babies) > 0 || len(sh.Records) > 0 || len(sh.BabyData) > 0 || len(sh.DuplicateIgnores) > 0
}

func CursorPath(dataDir string) string {
	return filepath.Join(dataDir, "sync-cursor.json")
}

func LoadCursor(dataDir string) (Cursor, error) {
	var cur Cursor
	raw, err := os.ReadFile(CursorPath(dataDir))
	if err != nil {
		if os.IsNotExist(err) {
			cur.normalize()
			return cur, nil
		}
		return cur, err
	}
	if err := json.Unmarshal(raw, &cur); err != nil {
		return cur, err
	}
	cur.normalize()
	return cur, nil
}

func SaveCursor(dataDir string, cur Cursor) error {
	cur.normalize()
	raw, err := json.MarshalIndent(cur, "", "  ")
	if err != nil {
		return err
	}
	path := CursorPath(dataDir)
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

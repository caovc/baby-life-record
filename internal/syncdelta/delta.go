package syncdelta

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"sort"

	"github.com/babylife/record/internal/syncmerge"
)

// Stamps remembers the content hash of every entity already uploaded or applied
// from another device. The next push sends only entities whose hash changed.
type Stamps struct {
	Babies   map[string]string `json:"babies,omitempty"`
	Records  map[string]string `json:"records,omitempty"`
	BabyData map[string]string `json:"babyData,omitempty"`
	Ignores  map[string]bool   `json:"ignores,omitempty"`
}

// Cursor is local bookkeeping. It is not uploaded.
type Cursor struct {
	Rev               int             `json:"rev"`
	Stamps            Stamps          `json:"stamps"`
	Peers             map[string]int  `json:"peers,omitempty"`
	Legacy            map[string]bool `json:"legacy,omitempty"`
	TriedLegacyBackup bool            `json:"triedLegacyBackup,omitempty"`
}

func (c *Cursor) normalize() {
	if c.Stamps.Babies == nil {
		c.Stamps.Babies = map[string]string{}
	}
	if c.Stamps.Records == nil {
		c.Stamps.Records = map[string]string{}
	}
	if c.Stamps.BabyData == nil {
		c.Stamps.BabyData = map[string]string{}
	}
	if c.Stamps.Ignores == nil {
		c.Stamps.Ignores = map[string]bool{}
	}
	if c.Peers == nil {
		c.Peers = map[string]int{}
	}
	if c.Legacy == nil {
		c.Legacy = map[string]bool{}
	}
}

// Delta is one device's new or edited entities since its previous push.
type Delta struct {
	DeviceID         string           `json:"deviceId,omitempty"`
	Babies           []map[string]any `json:"babies,omitempty"`
	Records          []map[string]any `json:"records,omitempty"`
	BabyData         map[string]any   `json:"babyData,omitempty"`
	DuplicateIgnores []string         `json:"duplicateIgnores,omitempty"`
}

func (d Delta) Empty() bool {
	return len(d.Babies) == 0 && len(d.Records) == 0 && len(d.BabyData) == 0 && len(d.DuplicateIgnores) == 0
}

func (d Delta) AsShard() syncmerge.Shard {
	return syncmerge.Shard{
		DeviceID:         d.DeviceID,
		Babies:           d.Babies,
		Records:          d.Records,
		BabyData:         d.BabyData,
		DuplicateIgnores: d.DuplicateIgnores,
	}
}

// Diff returns entities in doc that are not yet covered by stamps.
func Diff(doc *syncmerge.Doc, stamps Stamps) Delta {
	if doc == nil {
		return Delta{}
	}
	var d Delta
	d.DeviceID = doc.DeviceID
	for _, b := range doc.Babies {
		id := str(b["id"])
		if id == "" {
			continue
		}
		h := hashEntity(b)
		if stamps.Babies[id] == h {
			continue
		}
		d.Babies = append(d.Babies, b)
	}
	for _, r := range doc.Records {
		id := str(r["id"])
		if id == "" {
			continue
		}
		h := hashEntity(r)
		if stamps.Records[id] == h {
			continue
		}
		d.Records = append(d.Records, r)
	}
	for k, v := range doc.BabyData {
		h := hashValue(v)
		if stamps.BabyData[k] == h {
			continue
		}
		if d.BabyData == nil {
			d.BabyData = map[string]any{}
		}
		d.BabyData[k] = v
	}
	for _, ig := range doc.DuplicateIgnores {
		if ig == "" || stamps.Ignores[ig] {
			continue
		}
		d.DuplicateIgnores = append(d.DuplicateIgnores, ig)
	}
	sort.Strings(d.DuplicateIgnores)
	return d
}

// NoteApplied marks shard entities as already known so they are not uploaded again.
func NoteApplied(stamps *Stamps, sh syncmerge.Shard) {
	if stamps.Babies == nil {
		stamps.Babies = map[string]string{}
	}
	if stamps.Records == nil {
		stamps.Records = map[string]string{}
	}
	if stamps.BabyData == nil {
		stamps.BabyData = map[string]string{}
	}
	if stamps.Ignores == nil {
		stamps.Ignores = map[string]bool{}
	}
	for _, b := range sh.Babies {
		id := str(b["id"])
		if id == "" {
			continue
		}
		stamps.Babies[id] = hashEntity(b)
	}
	for _, r := range sh.Records {
		id := str(r["id"])
		if id == "" {
			continue
		}
		stamps.Records[id] = hashEntity(r)
	}
	for k, v := range sh.BabyData {
		stamps.BabyData[k] = hashValue(v)
	}
	for _, ig := range sh.DuplicateIgnores {
		if ig != "" {
			stamps.Ignores[ig] = true
		}
	}
}

func hashEntity(m map[string]any) string {
	return hashValue(m)
}

func hashValue(v any) string {
	b, err := json.Marshal(v)
	if err != nil {
		return ""
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:8])
}

func str(v any) string {
	s, _ := v.(string)
	return s
}

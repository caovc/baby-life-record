package syncmerge

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"
	"time"
)

// Shard is one device's encrypted-payload plaintext structure.
type Shard struct {
	DeviceID         string            `json:"deviceId"`
	ExportedAt       string            `json:"exportedAt"`
	Babies           []map[string]any  `json:"babies"`
	Records          []map[string]any  `json:"records"`
	BabyData         map[string]any    `json:"babyData"`
	DuplicateIgnores []string          `json:"duplicateIgnores"`
	CaregiverNames   map[string]string `json:"caregiverNames,omitempty"` // deviceId -> name (optional)
}

type Doc struct {
	SchemaVersion    int              `json:"schemaVersion"`
	DeviceID         string           `json:"deviceId"`
	CaregiverName    string           `json:"caregiverName"`
	CurrentBabyID    string           `json:"currentBabyId"`
	Babies           []map[string]any `json:"babies"`
	Records          []map[string]any `json:"records"`
	BabyData         map[string]any   `json:"babyData"`
	DuplicateIgnores []string         `json:"duplicateIgnores"`
	Toggles          map[string]any   `json:"toggles"`
	Notifications    map[string]any   `json:"notifications"`
	Sync             map[string]any   `json:"sync"`
	TlDay            int              `json:"tlDay"`
	TlFilter         string           `json:"tlFilter"`
	StatView         string           `json:"statView"`
	// Legacy single-baby fields may appear in raw JSON; migration strips them.
	Baby any `json:"baby,omitempty"`
}

func ParseDoc(raw string) (*Doc, error) {
	var d Doc
	if err := json.Unmarshal([]byte(raw), &d); err != nil {
		return nil, err
	}
	if d.BabyData == nil {
		d.BabyData = map[string]any{}
	}
	if d.Records == nil {
		d.Records = []map[string]any{}
	}
	if d.Babies == nil {
		d.Babies = []map[string]any{}
	}
	return &d, nil
}

func (d *Doc) ToJSON() (string, error) {
	b, err := json.Marshal(d)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (d *Doc) ToShard() Shard {
	return Shard{
		DeviceID:         d.DeviceID,
		ExportedAt:       time.Now().UTC().Format(time.RFC3339Nano),
		Babies:           d.Babies,
		Records:          d.Records,
		BabyData:         d.BabyData,
		DuplicateIgnores: d.DuplicateIgnores,
	}
}

// MergeShards merges remote shards into local. Same UUID: newer updatedAt wins;
// equal timestamps broken by deviceId (lexicographically greater wins for determinism? User said device_id breaks ties - I'll use greater deviceId as winner for determinism, or "prefer local on equal"? Spec: "时间相同则按 device_id 打破平局" - typically lexicographic order for reproducibility).
func MergeShards(local *Doc, shards []Shard) *Doc {
	out := cloneDoc(local)

	babyMap := indexByID(out.Babies)
	recMap := indexByID(out.Records)

	for _, sh := range shards {
		for _, b := range sh.Babies {
			mergeEntity(babyMap, b)
		}
		for _, r := range sh.Records {
			mergeEntity(recMap, r)
		}
		out.BabyData = mergeBabyData(out.BabyData, sh.BabyData)
		out.DuplicateIgnores = mergeIgnoreLists(out.DuplicateIgnores, sh.DuplicateIgnores)
	}

	out.Babies = mapValues(babyMap)
	out.Records = mapValues(recMap)
	sort.Slice(out.Babies, func(i, j int) bool { return str(out.Babies[i]["id"]) < str(out.Babies[j]["id"]) })
	sort.Slice(out.Records, func(i, j int) bool {
		return str(out.Records[i]["id"]) < str(out.Records[j]["id"])
	})
	return out
}

func mergeEntity(m map[string]map[string]any, incoming map[string]any) {
	id := str(incoming["id"])
	if id == "" {
		return
	}
	cur, ok := m[id]
	if !ok {
		m[id] = cloneMap(incoming)
		return
	}
	if preferIncoming(cur, incoming) {
		m[id] = cloneMap(incoming)
	}
}

func preferIncoming(cur, incoming map[string]any) bool {
	cu := str(cur["updatedAt"])
	iu := str(incoming["updatedAt"])
	if iu == "" && cu == "" {
		return str(incoming["updatedByDevice"]) > str(cur["updatedByDevice"])
	}
	if iu == "" {
		return false
	}
	if cu == "" {
		return true
	}
	if iu != cu {
		// RFC3339Nano lexical compare works for UTC Z formats; parse for safety
		ti, ei := time.Parse(time.RFC3339Nano, iu)
		tc, ec := time.Parse(time.RFC3339Nano, cu)
		if ei == nil && ec == nil {
			if ti.After(tc) {
				return true
			}
			if ti.Before(tc) {
				return false
			}
		} else if iu > cu {
			return true
		} else if iu < cu {
			return false
		}
	}
	return str(incoming["updatedByDevice"]) > str(cur["updatedByDevice"])
}

func mergeBabyData(a, b map[string]any) map[string]any {
	out := map[string]any{}
	for k, v := range a {
		out[k] = v
	}
	for k, v := range b {
		am, aok := asMap(out[k])
		bm, bok := asMap(v)
		if aok && bok {
			// pick by nested updatedAt if present, else prefer remote if it has newer vaccines length? Use JSON updatedAt field on babyData entry.
			if preferIncoming(am, bm) {
				out[k] = bm
			}
		} else if !aok {
			out[k] = v
		}
	}
	return out
}

func mergeIgnoreLists(a, b []string) []string {
	set := map[string]bool{}
	for _, x := range a {
		set[x] = true
	}
	for _, x := range b {
		set[x] = true
	}
	out := make([]string, 0, len(set))
	for k := range set {
		out = append(out, k)
	}
	sort.Strings(out)
	return out
}

func indexByID(list []map[string]any) map[string]map[string]any {
	m := map[string]map[string]any{}
	for _, it := range list {
		id := str(it["id"])
		if id == "" {
			continue
		}
		m[id] = cloneMap(it)
	}
	return m
}

func mapValues(m map[string]map[string]any) []map[string]any {
	out := make([]map[string]any, 0, len(m))
	for _, v := range m {
		out = append(out, v)
	}
	return out
}

func cloneDoc(d *Doc) *Doc {
	raw, _ := json.Marshal(d)
	var out Doc
	_ = json.Unmarshal(raw, &out)
	if out.BabyData == nil {
		out.BabyData = map[string]any{}
	}
	return &out
}

func cloneMap(m map[string]any) map[string]any {
	raw, _ := json.Marshal(m)
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return out
}

func asMap(v any) (map[string]any, bool) {
	if v == nil {
		return nil, false
	}
	if m, ok := v.(map[string]any); ok {
		return m, true
	}
	raw, err := json.Marshal(v)
	if err != nil {
		return nil, false
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, false
	}
	return m, true
}

func str(v any) string {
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

// EnsureCurrentBaby selects the first non-deleted baby when the current id is
// missing. Incremental sync can import babies onto a device that has none selected.
func EnsureCurrentBaby(d *Doc) {
	if d == nil {
		return
	}
	if aliveBaby(d.Babies, d.CurrentBabyID) {
		return
	}
	var ids []string
	for _, b := range d.Babies {
		if b == nil || TombstoneActive(b) {
			continue
		}
		id := str(b["id"])
		if strings.TrimSpace(id) == "" {
			continue
		}
		ids = append(ids, id)
	}
	sort.Strings(ids)
	if len(ids) == 0 {
		d.CurrentBabyID = ""
		return
	}
	d.CurrentBabyID = ids[0]
}

func aliveBaby(babies []map[string]any, id string) bool {
	id = strings.TrimSpace(id)
	if id == "" {
		return false
	}
	for _, b := range babies {
		if b == nil || str(b["id"]) != id {
			continue
		}
		return !TombstoneActive(b)
	}
	return false
}

// TombstoneActive returns true if deleted flag is set.
func TombstoneActive(m map[string]any) bool {
	switch t := m["deleted"].(type) {
	case bool:
		return t
	case float64:
		return t != 0
	default:
		return strings.EqualFold(fmt.Sprint(m["deleted"]), "true")
	}
}

package duplicates

import (
	"encoding/json"
	"fmt"
	"math"
	"strings"
	"time"
)

// ContentKey builds a normalized fingerprint for "same content" comparison.
func ContentKey(rec map[string]any) string {
	typ := str(rec["type"])
	switch typ {
	case "feed":
		mode := str(rec["mode"])
		if mode == "亲喂" {
			return fmt.Sprintf("feed|亲喂|%s|%v", str(rec["side"]), num(rec["minutes"]))
		}
		return fmt.Sprintf("feed|%s|%v", mode, num(rec["ml"]))
	case "diaper":
		return fmt.Sprintf("diaper|%s|%s|%v", str(rec["kind"]), str(rec["texture"]), boolish(rec["cream"]))
	case "food":
		return fmt.Sprintf("food|%s|%v|%s|%v", strings.TrimSpace(str(rec["food"])), num(rec["grams"]), str(rec["like"]), boolish(rec["allergy"]))
	case "growth":
		return fmt.Sprintf("growth|%v|%v|%v", num(rec["h"]), num(rec["w"]), num(rec["hc"]))
	case "diary":
		return fmt.Sprintf("diary|%s", strings.TrimSpace(str(rec["text"])))
	case "sleep":
		return fmt.Sprintf("sleep|%s|%s|%s|%s", str(rec["action"]), str(rec["scene"]), str(rec["from"]), str(rec["time"]))
	case "vaccine":
		return fmt.Sprintf("vaccine|%s", str(rec["name"]))
	case "poop":
		return fmt.Sprintf("poop|%s|%s|%s", str(rec["color"]), str(rec["texture"]), str(rec["amount"]))
	case "spit":
		return fmt.Sprintf("spit|%s", str(rec["amount"]))
	case "temp":
		return fmt.Sprintf("temp|%v|%s", num(rec["celsius"]), str(rec["site"]))
	case "medicine":
		return fmt.Sprintf("medicine|%s|%s", strings.TrimSpace(str(rec["name"])), strings.TrimSpace(str(rec["dose"])))
	case "bath":
		return fmt.Sprintf("bath|%v", num(rec["minutes"]))
	case "pump":
		return fmt.Sprintf("pump|%s|%v", str(rec["side"]), num(rec["ml"]))
	case "activity":
		return fmt.Sprintf("activity|%s|%v", str(rec["scene"]), num(rec["minutes"]))
	default:
		// Unknown types stay merge-safe: type + json-normalized leftover fields
		// so old clients keep the record, and identical new content still fingerprints.
		return typ + "|" + fallbackKey(rec)
	}
}

// SameMinute returns true when date+time match at minute precision.
func SameMinute(a, b map[string]any) bool {
	return minuteStamp(a) == minuteStamp(b) && minuteStamp(a) != ""
}

func minuteStamp(rec map[string]any) string {
	d := str(rec["date"])
	t := str(rec["time"])
	if d == "" || t == "" {
		return ""
	}
	if len(t) >= 5 {
		t = t[:5]
	}
	return d + "T" + t
}

// ParseRecordTime parses date+time in local wall-clock (no timezone).
func ParseRecordTime(rec map[string]any) (time.Time, bool) {
	d := str(rec["date"])
	t := str(rec["time"])
	if d == "" {
		return time.Time{}, false
	}
	if t == "" {
		t = "00:00"
	}
	if len(t) == 5 {
		t += ":00"
	}
	tm, err := time.ParseInLocation("2006-01-02T15:04:05", d+"T"+t, time.Local)
	if err != nil {
		return time.Time{}, false
	}
	return tm, true
}

// WithinMinutes reports whether |a-b| <= minutes.
func WithinMinutes(a, b time.Time, minutes float64) bool {
	diff := math.Abs(a.Sub(b).Minutes())
	return diff <= minutes+1e-9
}

// IsDoubleTap: same baby, type, content, same minute, submitted within maxGapSec of previous.
func IsDoubleTap(prev, next map[string]any, submittedAt, prevSubmittedAt time.Time, maxGapSec float64) bool {
	if str(prev["babyId"]) != str(next["babyId"]) {
		return false
	}
	if str(prev["type"]) != str(next["type"]) {
		return false
	}
	if ContentKey(prev) != ContentKey(next) {
		return false
	}
	if !SameMinute(prev, next) {
		return false
	}
	return WithinMinutes(submittedAt, prevSubmittedAt, maxGapSec/60.0)
}

// SuspectedDuplicatePair describes a cross-caregiver (or cross-UUID) near-duplicate.
type SuspectedDuplicatePair struct {
	A string
	B string
}

// FindSuspectedDuplicates finds pairs with different UUIDs, same baby/type/content,
// the same calendar day, and time within windowMin.
// A similar record on another day is not a suspected duplicate.
// Sleep requires both start and end within window when both ends exist; diary only exact text (already in ContentKey).
// ignoreKeys is a set of "uuidA|uuidB" with sorted ids.
func FindSuspectedDuplicates(records []map[string]any, windowMin float64, ignoreKeys map[string]bool) []SuspectedDuplicatePair {
	alive := make([]map[string]any, 0, len(records))
	for _, r := range records {
		if boolish(r["deleted"]) {
			continue
		}
		if str(r["id"]) == "" {
			continue
		}
		alive = append(alive, r)
	}
	var out []SuspectedDuplicatePair
	seen := map[string]bool{}
	for i := 0; i < len(alive); i++ {
		for j := i + 1; j < len(alive); j++ {
			a, b := alive[i], alive[j]
			idA, idB := str(a["id"]), str(b["id"])
			if idA == idB {
				continue
			}
			if str(a["babyId"]) != str(b["babyId"]) || str(a["type"]) != str(b["type"]) {
				continue
			}
			if ContentKey(a) != ContentKey(b) {
				continue
			}
			if str(a["date"]) == "" || str(a["date"]) != str(b["date"]) {
				continue
			}
			typ := str(a["type"])
			ok := false
			if typ == "sleep" {
				ok = sleepNear(a, b, windowMin, alive)
			} else {
				ta, oka := ParseRecordTime(a)
				tb, okb := ParseRecordTime(b)
				ok = oka && okb && WithinMinutes(ta, tb, windowMin)
			}
			if !ok {
				continue
			}
			key := pairKey(idA, idB)
			if ignoreKeys[key] || seen[key] {
				continue
			}
			seen[key] = true
			out = append(out, SuspectedDuplicatePair{A: idA, B: idB})
		}
	}
	return out
}

func sleepNear(a, b map[string]any, windowMin float64, all []map[string]any) bool {
	// Compare start times always; if both are ends, also compare; if both starts, compare starts only;
	// if one start one end, not suspected unless content keys somehow match (they won't for start vs end).
	ta, oka := ParseRecordTime(a)
	tb, okb := ParseRecordTime(b)
	if !oka || !okb || !WithinMinutes(ta, tb, windowMin) {
		return false
	}
	// If both are end records, also require from times within window.
	if str(a["action"]) == "end" && str(b["action"]) == "end" {
		fa := map[string]any{"date": a["date"], "time": a["from"]}
		fb := map[string]any{"date": b["date"], "time": b["from"]}
		// if from spans midnight, date of start may differ; approximate with same date
		tfa, oka := ParseRecordTime(fa)
		tfb, okb := ParseRecordTime(fb)
		if !oka || !okb {
			return false
		}
		return WithinMinutes(tfa, tfb, windowMin)
	}
	return true
}

func pairKey(a, b string) string {
	if a > b {
		a, b = b, a
	}
	return a + "|" + b
}

func PairKey(a, b string) string { return pairKey(a, b) }

func fallbackKey(rec map[string]any) string {
	keys := []string{"mode", "side", "kind", "texture", "color", "amount", "food", "name", "dose", "site", "scene", "text", "note"}
	parts := make([]string, 0, len(keys)+4)
	for _, k := range keys {
		if s := strings.TrimSpace(str(rec[k])); s != "" {
			parts = append(parts, k+"="+s)
		}
	}
	for _, k := range []string{"ml", "minutes", "grams", "celsius", "h", "w"} {
		if rec[k] != nil && num(rec[k]) != 0 {
			parts = append(parts, fmt.Sprintf("%s=%v", k, num(rec[k])))
		}
	}
	return strings.Join(parts, "|")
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

func num(v any) float64 {
	switch t := v.(type) {
	case float64:
		return t
	case float32:
		return float64(t)
	case int:
		return float64(t)
	case int64:
		return float64(t)
	case json.Number:
		f, _ := t.Float64()
		return f
	default:
		var f float64
		fmt.Sscanf(fmt.Sprint(v), "%f", &f)
		return f
	}
}

func boolish(v any) bool {
	switch t := v.(type) {
	case bool:
		return t
	case float64:
		return t != 0
	case string:
		return t == "true" || t == "1"
	default:
		return false
	}
}

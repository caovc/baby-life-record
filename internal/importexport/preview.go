package importexport

import (
	"encoding/json"
	"fmt"
	"sort"
	"strings"

	"github.com/google/uuid"
)

type AppState struct {
	CurrentBabyID string          `json:"currentBabyId"`
	Babies        []map[string]any `json:"babies"`
	Records       []Record        `json:"records"`
}

func existingKeys(stateJSON, babyID string) (map[string]bool, error) {
	keys := map[string]bool{}
	if strings.TrimSpace(stateJSON) == "" {
		return keys, nil
	}
	var st AppState
	if err := json.Unmarshal([]byte(stateJSON), &st); err != nil {
		return nil, err
	}
	for _, r := range st.Records {
		bid, _ := r["babyId"].(string)
		if babyID != "" && bid != babyID {
			continue
		}
		if bid == "" {
			bid = babyID
		}
		keys[DedupKey(bid, r)] = true
	}
	return keys, nil
}

// BuildPreview parses a file, assigns the current baby, and marks intra-file and existing duplicates.
func BuildPreview(data []byte, fileName, babyID, stateJSON string) (*Preview, error) {
	rows, hint, err := ParseFile(data, fileName)
	if err != nil {
		return nil, err
	}
	format, recs, issues := ParseRecords(rows, hint)
	seenFile := map[string]bool{}
	importable := make([]Record, 0, len(recs))
	dup := 0
	exist, err := existingKeys(stateJSON, babyID)
	if err != nil {
		return nil, err
	}
	typeCounts := map[string]int{}
	var from, to string
	for _, rec := range recs {
		typ, _ := rec["type"].(string)
		date, _ := rec["date"].(string)
		typeCounts[typ]++
		if date != "" && (from == "" || date < from) {
			from = date
		}
		if date != "" && (to == "" || date > to) {
			to = date
		}
		key := DedupKey(babyID, rec)
		if seenFile[key] || exist[key] {
			dup++
			continue
		}
		seenFile[key] = true
		importable = append(importable, rec)
	}
	note := "相同宝宝、类型、日期、时间和主要内容视为重复，不会覆盖你已有的记录。"
	return &Preview{
		Format:        format,
		Total:         len(recs) + countUnrecognized(issues),
		Importable:    len(importable),
		Duplicate:     dup,
		Unrecognized:  countUnrecognized(issues),
		DateFrom:      from,
		DateTo:        to,
		TypeCounts:    typeCounts,
		DuplicateNote: note,
		Issues:        trimIssues(issues, 30),
		Records:       importable,
	}, nil
}

func countUnrecognized(issues []string) int {
	n := 0
	for _, s := range issues {
		if strings.Contains(s, "已跳过") {
			n++
		}
	}
	return n
}

func trimIssues(issues []string, max int) []string {
	if len(issues) <= max {
		return issues
	}
	out := append([]string{}, issues[:max]...)
	out = append(out, fmt.Sprintf("另有 %d 条提示未全部列出", len(issues)-max))
	return out
}

// ApplyImport writes preview records into state JSON. New UUIDs, current baby, createdAt kept.
func ApplyImport(stateJSON, babyID string, recs []Record) (newJSON string, imported, skipped int, err error) {
	if babyID == "" {
		return "", 0, 0, fmt.Errorf("请先创建宝宝档案，再导入记录")
	}
	var raw map[string]any
	if strings.TrimSpace(stateJSON) == "" {
		raw = map[string]any{"records": []any{}}
	} else if err = json.Unmarshal([]byte(stateJSON), &raw); err != nil {
		return "", 0, 0, err
	}
	exist, err := existingKeys(stateJSON, babyID)
	if err != nil {
		return "", 0, 0, err
	}
	list, _ := raw["records"].([]any)
	seen := map[string]bool{}
	for k, v := range exist {
		seen[k] = v
	}
	for _, rec := range recs {
		nr := Record{}
		for k, v := range rec {
			if k == "id" || k == "_importId" || k == "babyId" {
				continue
			}
			nr[k] = v
		}
		nr["id"] = uuid.NewString()
		nr["babyId"] = babyID
		key := DedupKey(babyID, nr)
		if seen[key] {
			skipped++
			continue
		}
		seen[key] = true
		list = append(list, nr)
		imported++
	}
	raw["records"] = list
	b, err := json.Marshal(raw)
	if err != nil {
		return "", imported, skipped, err
	}
	return string(b), imported, skipped, nil
}

func SortedTypeCounts(m map[string]int) []string {
	keys := make([]string, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	return keys
}

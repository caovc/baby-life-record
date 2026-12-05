package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/babylife/record/internal/importexport"
	"github.com/babylife/record/internal/smartparse"
)

// PreviewImport parses an xlsx/csv (base64) and returns a JSON preview for the current baby.
func (s *StorageService) PreviewImport(fileBase64, fileName string) (string, error) {
	if err := s.ensure(); err != nil {
		return "", err
	}
	raw, err := decodeB64(fileBase64)
	if err != nil {
		return "", err
	}
	stateJSON, err := s.store.LoadState()
	if err != nil {
		return "", err
	}
	var st struct {
		CurrentBabyID string `json:"currentBabyId"`
	}
	_ = json.Unmarshal([]byte(stateJSON), &st)
	if st.CurrentBabyID == "" {
		return "", fmt.Errorf("请先创建宝宝档案，再导入记录")
	}
	pv, err := importexport.BuildPreview(raw, fileName, st.CurrentBabyID, stateJSON)
	if err != nil {
		return "", err
	}
	b, err := json.Marshal(pv)
	return string(b), err
}

// ExportXLSX returns a base64 xlsx for the current baby (scope=all for every baby).
func (s *StorageService) ExportXLSX(scope string) (string, error) {
	if err := s.ensure(); err != nil {
		return "", err
	}
	stateJSON, err := s.store.LoadState()
	if err != nil {
		return "", err
	}
	var st struct {
		CurrentBabyID string           `json:"currentBabyId"`
		CaregiverName string           `json:"caregiverName"`
		Babies        []map[string]any `json:"babies"`
		Records       []importexport.Record
	}
	if err := json.Unmarshal([]byte(stateJSON), &st); err != nil {
		return "", err
	}
	name, id := "", st.CurrentBabyID
	for _, b := range st.Babies {
		bid, _ := b["id"].(string)
		if bid == id {
			if n, ok := b["nickname"].(string); ok && n != "" {
				name = n
			} else if n, ok := b["name"].(string); ok {
				name = n
			}
		}
	}
	recs := st.Records
	if !strings.EqualFold(scope, "all") && id != "" {
		var filtered []importexport.Record
		for _, r := range recs {
			if bid, _ := r["babyId"].(string); bid == id && r["deleted"] != true {
				filtered = append(filtered, r)
			}
		}
		recs = filtered
	} else {
		var filtered []importexport.Record
		for _, r := range recs {
			if r["deleted"] != true {
				filtered = append(filtered, r)
			}
		}
		recs = filtered
	}
	data, err := importexport.ExportXLSX(recs, name, id, st.CaregiverName)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(data), nil
}

// ParseSmartText runs the local rule parser and returns JSON drafts.
func (s *StorageService) ParseSmartText(text, nowISO, defaultDate string) (string, error) {
	now, _ := parseISO(nowISO)
	drafts := smartparse.Parse(text, now, defaultDate)
	b, err := json.Marshal(drafts)
	return string(b), err
}

func decodeB64(s string) ([]byte, error) {
	s = strings.TrimSpace(s)
	if i := strings.Index(s, "base64,"); i >= 0 {
		s = s[i+7:]
	}
	return base64.StdEncoding.DecodeString(s)
}

func parseISO(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Now(), nil
	}
	for _, l := range []string{time.RFC3339, "2006-01-02 15:04:05", "2006-01-02T15:04:05"} {
		if t, err := time.ParseInLocation(l, s, time.Local); err == nil {
			return t, nil
		}
	}
	return time.Now(), nil
}

package importexport

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"strings"

	"github.com/xuri/excelize/v2"
)

func recStr(r Record, k string) string {
	v, ok := r[k]
	if !ok || v == nil {
		return ""
	}
	switch t := v.(type) {
	case string:
		return t
	case float64:
		if t == float64(int64(t)) {
			return fmt.Sprintf("%d", int64(t))
		}
		return strings.TrimRight(strings.TrimRight(fmt.Sprintf("%f", t), "0"), ".")
	case int:
		return fmt.Sprintf("%d", t)
	case int64:
		return fmt.Sprintf("%d", t)
	case bool:
		if t {
			return "是"
		}
		return "否"
	default:
		return fmt.Sprint(t)
	}
}

func recordRow(r Record, babyName, babyID, caregiver string) []string {
	typ, _ := r["type"].(string)
	label := TypeLabel[typ]
	if label == "" {
		label = typ
	}
	cg := recStr(r, "caregiverName")
	if cg == "" {
		cg = caregiver
	}
	bn := recStr(r, "babyName")
	if bn == "" {
		bn = babyName
	}
	bid := recStr(r, "babyId")
	if bid == "" {
		bid = babyID
	}
	return []string{
		bn, bid, label, recStr(r, "date"), recStr(r, "time"), cg,
		recStr(r, "mode"), recStr(r, "side"), recStr(r, "ml"), recStr(r, "minutes"),
		recStr(r, "kind"), recStr(r, "color"), recStr(r, "texture"), recStr(r, "amount"),
		recStr(r, "food"), recStr(r, "grams"), recStr(r, "allergy"),
		recStr(r, "celsius"), recStr(r, "site"), recStr(r, "name"), recStr(r, "dose"),
		recStr(r, "scene"), recStr(r, "heightCm"), recStr(r, "weightKg"), recStr(r, "headCm"),
		recStr(r, "text"), recStr(r, "note"), recStr(r, "id"),
	}
}

func secretKey(k string) bool {
	l := strings.ToLower(k)
	for _, n := range []string{"password", "passphrase", "secret", "token"} {
		if strings.Contains(l, n) {
			return true
		}
	}
	return false
}

func scrub(r Record) Record {
	out := Record{}
	for k, v := range r {
		if secretKey(k) {
			continue
		}
		out[k] = v
	}
	return out
}

// ExportXLSX builds a native Excel workbook for the given records.
func ExportXLSX(records []Record, babyName, babyID, caregiver string) ([]byte, error) {
	f := excelize.NewFile()
	sheet := f.GetSheetName(0)
	_ = f.SetSheetName(sheet, "记录")
	sheet = "记录"
	for i, h := range NativeHeaders {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheet, cell, h)
	}
	for i, rec := range records {
		row := recordRow(scrub(rec), babyName, babyID, caregiver)
		for c, v := range row {
			cell, _ := excelize.CoordinatesToCellName(c+1, i+2)
			_ = f.SetCellValue(sheet, cell, v)
		}
	}
	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ExportNativeCSV writes the same columns as the xlsx export (UTF-8 BOM).
func ExportNativeCSV(records []Record, babyName, babyID, caregiver string) ([]byte, error) {
	var buf bytes.Buffer
	buf.Write([]byte{0xEF, 0xBB, 0xBF})
	w := csv.NewWriter(&buf)
	if err := w.Write(NativeHeaders); err != nil {
		return nil, err
	}
	for _, rec := range records {
		if err := w.Write(recordRow(scrub(rec), babyName, babyID, caregiver)); err != nil {
			return nil, err
		}
	}
	w.Flush()
	return buf.Bytes(), w.Error()
}

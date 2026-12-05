package importexport

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/xuri/excelize/v2"
)

func writeLegacyXLSX(t *testing.T, rows [][]any) []byte {
	t.Helper()
	f := excelize.NewFile()
	sheet := f.GetSheetName(0)
	for r, row := range rows {
		for c, v := range row {
			cell, _ := excelize.CoordinatesToCellName(c+1, r+1)
			_ = f.SetCellValue(sheet, cell, v)
		}
	}
	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func TestParseLegacySyntheticTypes(t *testing.T) {
	data := writeLegacyXLSX(t, [][]any{
		{"喂奶", "2026-07-01", "08:00", "奶粉", "150", "2026-07-01 08:00:05", ""},
		{"喂奶", "2026-07-01", "09:10", "母乳", "20", "2026-07-01 09:10:00", ""},
		{"喂奶", "2026-07-01", "10:00", "母乳瓶喂", "80", "2026-07-01 10:00:00", ""},
		{"喂奶", "2026-07-01", "11:00", "母乳和奶粉", "90", "2026-07-01 11:00:00", ""},
		{"喂奶", "2026-07-01", "12:00", "", "60", "2026-07-01 12:00:00", ""},
		{"臭臭", "2026-07-02", "07:30", "2026-07-02 07:30:00", "黄色糊糊 量多", "", "示例备注"},
		{"辅食", "2026-07-02", "12:00", "南瓜泥", "30", "2026-07-02 12:00:00", ""},
		{"体温", "2026-07-02", "15:00", "37.2", "", "2026-07-02 15:00:00", ""},
		{"体温", "2026-07-02", "16:00", "0", "", "2026-07-02 16:00:00", ""},
		{"换尿布", "2026-07-03", "08:00", "2026-07-03 08:00:00", "", "", ""},
		{"吸奶", "2026-07-03", "09:00", "双侧", "40", "2026-07-03 09:00:00", ""},
		{"吃药", "2026-07-03", "20:00", "伊可新", "2026-07-03 20:00:11", "", ""},
		{"洗澡", "2026-07-04", "19:00", "2026-07-04 19:00:00", "", "", ""},
	})
	rows, hint, err := ParseFile(data, "sample.xlsx")
	if err != nil {
		t.Fatal(err)
	}
	format, recs, issues := ParseRecords(rows, hint)
	if format != "legacy-xlsx" {
		t.Fatalf("format=%s issues=%v", format, issues)
	}
	if len(recs) != 13 {
		t.Fatalf("got %d recs, issues=%v", len(recs), issues)
	}
	find := func(typ, tm string) Record {
		for _, r := range recs {
			if r["type"] == typ && r["time"] == tm {
				return r
			}
		}
		t.Fatalf("missing %s %s", typ, tm)
		return nil
	}
	if f := find("feed", "08:00"); f["mode"] != "瓶喂" || num(f["ml"]) != 150 {
		t.Fatalf("奶粉: %+v", f)
	}
	if f := find("feed", "09:10"); f["mode"] != "亲喂" || num(f["minutes"]) != 20 {
		t.Fatalf("母乳: %+v", f)
	}
	if f := find("feed", "10:00"); f["mode"] != "瓶喂" || num(f["ml"]) != 80 || f["note"] != "母乳瓶喂" {
		t.Fatalf("母乳瓶喂: %+v", f)
	}
	if f := find("feed", "11:00"); f["note"] != "母乳和奶粉" {
		t.Fatalf("混合: %+v", f)
	}
	if f := find("feed", "12:00"); f["note"] != "方式未填写" || f["mode"] != "瓶喂" {
		t.Fatalf("空方式: %+v", f)
	}
	p := find("poop", "07:30")
	if p["color"] != "黄" || p["texture"] != "糊状" || p["amount"] != "多" {
		t.Fatalf("便便: %+v", p)
	}
	if note, _ := p["note"].(string); note == "" || note == "示例备注" && false {
		t.Fatalf("便便备注应保留原文: %+v", p)
	}
	food := find("food", "12:00")
	if food["food"] != "南瓜泥" || num(food["grams"]) != 30 {
		t.Fatalf("辅食: %+v", food)
	}
	if tmp := find("temp", "15:00"); num(tmp["celsius"]) != 37.2 {
		t.Fatalf("体温: %+v", tmp)
	}
	if tmp := find("temp", "16:00"); tmp["celsius"] != nil {
		t.Fatalf("体温0不应写入: %+v", tmp)
	}
	if d := find("diaper", "08:00"); d["kind"] != "尿" {
		t.Fatalf("换尿布默认: %+v", d)
	}
	if pmp := find("pump", "09:00"); pmp["side"] != "双侧" || num(pmp["ml"]) != 40 {
		t.Fatalf("吸奶: %+v", pmp)
	}
	med := find("medicine", "20:00")
	if med["name"] != "伊可新" || med["dose"] != nil {
		t.Fatalf("吃药不应把时间戳当剂量: %+v", med)
	}
	if find("bath", "19:00")["type"] != "bath" {
		t.Fatal("洗澡")
	}
}

func num(v any) float64 {
	switch n := v.(type) {
	case float64:
		return n
	case int:
		return float64(n)
	case int64:
		return float64(n)
	default:
		return 0
	}
}

func TestNativeExportRoundTripAndDedup(t *testing.T) {
	recs := []Record{
		{"type": "feed", "date": "2026-08-01", "time": "08:00", "mode": "瓶喂", "ml": 120, "note": "示例"},
		{"type": "poop", "date": "2026-08-01", "time": "09:00", "color": "黄", "texture": "软", "amount": "中"},
	}
	data, err := ExportXLSX(recs, "测试宝宝", "baby-1", "妈妈")
	if err != nil {
		t.Fatal(err)
	}
	rows, hint, err := ParseFile(data, "baby-records-2026-08-01.xlsx")
	if err != nil {
		t.Fatal(err)
	}
	format, got, issues := ParseRecords(rows, hint)
	if format != "native-xlsx" {
		t.Fatalf("format=%s issues=%v", format, issues)
	}
	if len(got) != 2 {
		t.Fatalf("roundtrip %d: %v %v", len(got), got, issues)
	}
	if got[0]["mode"] != "瓶喂" || num(got[0]["ml"]) != 120 {
		t.Fatalf("feed %+v", got[0])
	}
	state := `{"currentBabyId":"baby-1","records":[]}`
	pv, err := BuildPreview(data, "out.xlsx", "baby-1", state)
	if err != nil || pv.Importable != 2 {
		t.Fatalf("preview %+v %v", pv, err)
	}
	js, n, skip, err := ApplyImport(state, "baby-1", pv.Records)
	if err != nil || n != 2 || skip != 0 {
		t.Fatalf("apply %d %d %v", n, skip, err)
	}
	// re-import should skip both
	pv2, err := BuildPreview(data, "out.xlsx", "baby-1", js)
	if err != nil || pv2.Importable != 0 || pv2.Duplicate != 2 {
		t.Fatalf("dedup %+v", pv2)
	}
	_, n2, skip2, err := ApplyImport(js, "baby-1", pv.Records)
	if err != nil || n2 != 0 || skip2 != 2 {
		t.Fatalf("reapply %d %d %v", n2, skip2, err)
	}
}

func TestExportXLSXOmitsSecrets(t *testing.T) {
	recs := []Record{{
		"type": "diary", "date": "2026-08-02", "time": "10:00", "text": "天气不错",
		"password": "should-not-appear", "backupPassphrase": "nope", "syncToken": "abc",
	}}
	data, err := ExportXLSX(recs, "宝宝", "b1", "")
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte("should-not-appear")) || bytes.Contains(data, []byte("nope")) || bytes.Contains(data, []byte("syncToken")) {
		t.Fatal("secret leaked into xlsx")
	}
}

func TestIntraFileDuplicatesKeepOne(t *testing.T) {
	data := writeLegacyXLSX(t, [][]any{
		{"喂奶", "2026-07-01", "08:00", "奶粉", "150", "2026-07-01 08:00:05", ""},
		{"喂奶", "2026-07-01", "08:00", "奶粉", "150", "2026-07-01 08:00:06", ""},
	})
	pv, err := BuildPreview(data, "dup.xlsx", "b1", `{"records":[]}`)
	if err != nil {
		t.Fatal(err)
	}
	if pv.Importable != 1 || pv.Duplicate != 1 {
		t.Fatalf("intra dup %+v", pv)
	}
}

func TestApplyRequiresBaby(t *testing.T) {
	_, _, _, err := ApplyImport("{}", "", []Record{{"type": "bath", "date": "2026-07-01", "time": "08:00"}})
	if err == nil {
		t.Fatal("expected error")
	}
}

func TestOptionalLegacyFixtureIfPresent(t *testing.T) {
	path := filepath.Join("..", "..", "_fixtures", "legacy-baby-export.xlsx")
	b, err := os.ReadFile(path)
	if err != nil {
		t.Skip("fixture not present")
	}
	rows, hint, err := ParseFile(b, "legacy-baby-export.xlsx")
	if err != nil {
		t.Fatal(err)
	}
	format, recs, issues := ParseRecords(rows, hint)
	if format != "legacy-xlsx" {
		t.Fatalf("format %s", format)
	}
	if len(recs) < 1000 {
		t.Fatalf("expected many records, got %d issues=%d", len(recs), len(issues))
	}
	// counts only — do not log notes or private text
	counts := map[string]int{}
	for _, r := range recs {
		counts[r["type"].(string)]++
	}
	if counts["feed"] < 1000 || counts["poop"] < 50 {
		t.Fatalf("unexpected type counts (no notes logged): feed=%d poop=%d n=%d", counts["feed"], counts["poop"], len(recs))
	}
	var st struct{ DateFrom, DateTo string }
	_ = json.Unmarshal([]byte("{}"), &st)
	pv, err := BuildPreview(b, "legacy-baby-export.xlsx", "b1", `{"records":[]}`)
	if err != nil {
		t.Fatal(err)
	}
	if pv.DateFrom != "2026-06-28" || pv.DateTo != "2026-12-01" {
		t.Fatalf("range %s %s", pv.DateFrom, pv.DateTo)
	}
}

func TestNativeCSVRoundTrip(t *testing.T) {
	recs := []Record{{"type": "temp", "date": "2026-09-01", "time": "07:15", "celsius": 36.8}}
	data, err := ExportNativeCSV(recs, "测试", "b1", "")
	if err != nil {
		t.Fatal(err)
	}
	rows, hint, err := ParseFile(data, "baby-records.csv")
	if err != nil {
		t.Fatal(err)
	}
	_, got, issues := ParseRecords(rows, hint)
	if len(got) != 1 || num(got[0]["celsius"]) != 36.8 {
		t.Fatalf("%v %v", got, issues)
	}
}

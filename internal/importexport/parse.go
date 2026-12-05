package importexport

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"
	"github.com/xuri/excelize/v2"
)

var tsRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}`)
var dateRe = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
var timeRe = regexp.MustCompile(`^\d{1,2}:\d{2}(:\d{2})?$`)

// ParseFile detects format and parses xlsx or csv bytes.
func ParseFile(data []byte, fileName string) (rows [][]string, formatHint string, err error) {
	name := strings.ToLower(fileName)
	if strings.HasSuffix(name, ".csv") || looksLikeCSV(data) {
		r := csv.NewReader(bytes.NewReader(stripBOM(data)))
		r.FieldsPerRecord = -1
		r.LazyQuotes = true
		all, err := r.ReadAll()
		if err != nil {
			return nil, "", err
		}
		return all, "csv", nil
	}
	f, err := excelize.OpenReader(bytes.NewReader(data))
	if err != nil {
		// last resort: try csv
		r := csv.NewReader(bytes.NewReader(stripBOM(data)))
		r.FieldsPerRecord = -1
		r.LazyQuotes = true
		all, e2 := r.ReadAll()
		if e2 != nil {
			return nil, "", err
		}
		return all, "csv", nil
	}
	defer f.Close()
	sheets := f.GetSheetList()
	if len(sheets) == 0 {
		return nil, "xlsx", nil
	}
	raw, err := f.GetRows(sheets[0])
	if err != nil {
		return nil, "xlsx", err
	}
	return raw, "xlsx", nil
}

func stripBOM(b []byte) []byte {
	if len(b) >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF {
		return b[3:]
	}
	return b
}

func looksLikeCSV(data []byte) bool {
	s := string(stripBOM(data))
	if len(s) > 800 {
		s = s[:800]
	}
	return strings.Contains(s, "id,babyId,babyName") || strings.Contains(s, "宝宝姓名") || strings.Count(s, ",") >= 3 && !bytes.HasPrefix(bytes.TrimSpace(data), []byte("PK"))
}

func isNativeHeader(row []string) bool {
	if len(row) == 0 {
		return false
	}
	joined := strings.Join(row, ",")
	return strings.Contains(joined, "宝宝姓名") && strings.Contains(joined, "日期") && strings.Contains(joined, "类型")
}

func isLegacyCSVHeader(row []string) bool {
	if len(row) < 6 {
		return false
	}
	h := strings.ToLower(strings.Join(row, ","))
	return strings.Contains(h, "babyid") && strings.Contains(h, "date") && strings.Contains(h, "type")
}

func cell(row []string, i int) string {
	if i < 0 || i >= len(row) {
		return ""
	}
	return strings.TrimSpace(row[i])
}

func isTimestamp(s string) bool {
	s = strings.TrimSpace(s)
	return tsRe.MatchString(s)
}

func normDate(s string) string {
	s = strings.TrimSpace(s)
	if dateRe.MatchString(s) {
		return s
	}
	// excel serial or datetime
	if t, err := time.Parse("2006-01-02 15:04:05", s); err == nil {
		return t.Format("2006-01-02")
	}
	if t, err := time.Parse("2006/01/02", s); err == nil {
		return t.Format("2006-01-02")
	}
	if n, err := strconv.ParseFloat(s, 64); err == nil && n > 20000 && n < 80000 {
		base := time.Date(1899, 12, 30, 0, 0, 0, 0, time.Local)
		return base.Add(time.Duration(n*24) * time.Hour).Format("2006-01-02")
	}
	return ""
}

func normTime(s string) string {
	s = strings.TrimSpace(s)
	if t, err := time.Parse("15:04:05", s); err == nil {
		return t.Format("15:04")
	}
	if t, err := time.Parse("15:04", s); err == nil {
		return t.Format("15:04")
	}
	if t, err := time.Parse("2006-01-02 15:04:05", s); err == nil {
		return t.Format("15:04")
	}
	return ""
}

func parseFloat(s string) (float64, bool) {
	s = strings.TrimSpace(strings.TrimSuffix(strings.ToLower(s), "ml"))
	s = strings.TrimSuffix(s, "毫升")
	s = strings.TrimSuffix(s, "分钟")
	s = strings.TrimSuffix(s, "g")
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, false
	}
	n, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return 0, false
	}
	return n, true
}

func stampISO(date, tm, extra string) string {
	sec := "00"
	src := date + " " + tm
	if isTimestamp(extra) {
		src = extra
	}
	src = strings.ReplaceAll(src, "T", " ")
	layouts := []string{"2006-01-02 15:04:05", "2006-01-02 15:04"}
	for _, l := range layouts {
		if t, err := time.ParseInLocation(l, strings.TrimSpace(src), time.Local); err == nil {
			return t.Format(time.RFC3339)
		}
	}
	if date == "" {
		return time.Now().Format(time.RFC3339)
	}
	if tm == "" {
		tm = "00:00"
	}
	t, err := time.ParseInLocation("2006-01-02 15:04", date+" "+tm, time.Local)
	if err != nil {
		return time.Now().Format(time.RFC3339)
	}
	_ = sec
	return t.Format(time.RFC3339)
}

func newID() string { return uuid.NewString() }

func putNum(m Record, k string, n float64) {
	if n == float64(int64(n)) {
		m[k] = int64(n)
		return
	}
	m[k] = n
}

func looksHeaderish(s string) bool {
	for _, r := range s {
		if unicode.Is(unicode.Han, r) || unicode.IsLetter(r) {
			return true
		}
	}
	return false
}

// ParseRecords turns raw sheet/csv rows into records (not yet assigned to a baby).
func ParseRecords(rows [][]string, formatHint string) (format string, recs []Record, issues []string) {
	if len(rows) == 0 {
		return formatHint, nil, []string{"文件是空的"}
	}
	if isNativeHeader(rows[0]) {
		return "native-" + orX(formatHint, "xlsx"), ParseNativeWithHeader(rows[0], rows[1:], &issues), issues
	}
	if isLegacyCSVHeader(rows[0]) {
		return "legacy-csv", parseLegacyCSV(rows[1:], &issues), issues
	}
	// headerless: legacy app export
	return "legacy-" + orX(formatHint, "xlsx"), parseLegacy(rows, &issues), issues
}

func orX(s, d string) string {
	if s == "" {
		return d
	}
	return s
}

func recJSON(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

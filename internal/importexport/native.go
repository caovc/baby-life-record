package importexport

import (
	"fmt"
	"strings"
)

func headerIndex(header []string) map[string]int {
	m := map[string]int{}
	for i, h := range header {
		m[strings.TrimSpace(h)] = i
	}
	return m
}

func pick(idx map[string]int, row []string, names ...string) string {
	for _, n := range names {
		if i, ok := idx[n]; ok {
			if v := cell(row, i); v != "" {
				return v
			}
		}
	}
	return ""
}

func parseNative(rows [][]string, issues *[]string) []Record {
	// header already consumed; but we need the header from caller.
	// This function is called with rows[1:] only. Re-parse should pass header.
	return nil
}

// ParseNativeWithHeader parses this app's exported sheet (header already identified as rows[0]).
func ParseNativeWithHeader(header []string, rows [][]string, issues *[]string) []Record {
	idx := headerIndex(header)
	out := make([]Record, 0, len(rows))
	for i, row := range rows {
		line := i + 2
		label := pick(idx, row, "类型")
		typ, ok := TypeFromLabel[label]
		if !ok {
			if _, ok2 := TypeLabel[label]; ok2 {
				typ = label
				ok = true
			}
		}
		if !ok || typ == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：无法识别的类型「%s」，已跳过", line, label))
			continue
		}
		date := normDate(pick(idx, row, "日期"))
		tm := normTime(pick(idx, row, "时间"))
		if date == "" || tm == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：日期或时间无效，已跳过", line))
			continue
		}
		rec := Record{"type": typ, "date": date, "time": tm}
		if c := pick(idx, row, "照顾者"); c != "" {
			rec["caregiverName"] = c
		}
		if n := pick(idx, row, "备注"); n != "" {
			rec["note"] = n
		}
		switch typ {
		case "feed":
			if m := pick(idx, row, "方式"); m != "" {
				rec["mode"] = m
			}
			if s := pick(idx, row, "侧边"); s != "" {
				rec["side"] = s
			}
			if v, ok := parseFloat(pick(idx, row, "奶量ml")); ok {
				putNum(rec, "ml", v)
			}
			if v, ok := parseFloat(pick(idx, row, "时长分钟")); ok {
				putNum(rec, "minutes", v)
			}
		case "sleep":
			if v, ok := parseFloat(pick(idx, row, "时长分钟")); ok {
				putNum(rec, "minutes", v)
			}
		case "diaper":
			if k := pick(idx, row, "尿布类型"); k != "" {
				rec["kind"] = k
			}
		case "poop":
			if c := pick(idx, row, "便便颜色"); c != "" {
				rec["color"] = c
			}
			if t := pick(idx, row, "便便性状"); t != "" {
				rec["texture"] = t
			}
			if a := pick(idx, row, "便便量"); a != "" {
				rec["amount"] = a
			}
		case "food":
			if f := pick(idx, row, "食物"); f != "" {
				rec["food"] = f
			}
			if v, ok := parseFloat(pick(idx, row, "重量g")); ok {
				putNum(rec, "grams", v)
			}
			if a := pick(idx, row, "过敏"); a != "" {
				rec["allergy"] = a
			}
		case "temp":
			if v, ok := parseFloat(pick(idx, row, "体温℃")); ok && v != 0 {
				putNum(rec, "celsius", v)
			}
		case "medicine":
			if n := pick(idx, row, "药品"); n != "" {
				rec["name"] = n
			}
			if d := pick(idx, row, "剂量"); d != "" {
				rec["dose"] = d
			}
		case "pump":
			if s := pick(idx, row, "侧边"); s != "" {
				rec["side"] = s
			}
			if v, ok := parseFloat(pick(idx, row, "奶量ml")); ok {
				putNum(rec, "ml", v)
			}
			if v, ok := parseFloat(pick(idx, row, "时长分钟")); ok {
				putNum(rec, "minutes", v)
			}
		case "activity":
			if s := pick(idx, row, "场景"); s != "" {
				rec["scene"] = s
			}
			if v, ok := parseFloat(pick(idx, row, "时长分钟")); ok {
				putNum(rec, "minutes", v)
			}
		case "growth":
			if v, ok := parseFloat(pick(idx, row, "身高cm")); ok {
				putNum(rec, "heightCm", v)
			}
			if v, ok := parseFloat(pick(idx, row, "体重kg")); ok {
				putNum(rec, "weightKg", v)
			}
			if v, ok := parseFloat(pick(idx, row, "头围cm")); ok {
				putNum(rec, "headCm", v)
			}
		case "diary":
			if d := pick(idx, row, "日记"); d != "" {
				rec["text"] = d
			}
		case "vaccine":
			if n := pick(idx, row, "药品", "食物"); n != "" {
				rec["name"] = n
			}
		}
		iso := stampISO(date, tm, "")
		if id := pick(idx, row, "记录ID"); id != "" {
			rec["_importId"] = id // informational only; apply always generates a new UUID
		}
		rec["createdAt"] = iso
		rec["updatedAt"] = iso
		out = append(out, rec)
	}
	return out
}

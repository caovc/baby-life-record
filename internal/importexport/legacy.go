package importexport

import (
	"fmt"
	"strings"
)

func parseLegacy(rows [][]string, issues *[]string) []Record {
	out := make([]Record, 0, len(rows))
	for i, row := range rows {
		line := i + 1
		kind := cell(row, 0)
		if kind == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：缺少类型，已跳过", line))
			continue
		}
		typ, ok := TypeFromLabel[kind]
		if !ok {
			*issues = append(*issues, fmt.Sprintf("第%d行：无法识别的类型「%s」，已跳过", line, kind))
			continue
		}
		date := normDate(cell(row, 1))
		tm := normTime(cell(row, 2))
		if date == "" || tm == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：日期或时间无效，已跳过", line))
			continue
		}
		c3, c4, c5, c6 := cell(row, 3), cell(row, 4), cell(row, 5), cell(row, 6)
		if isTimestamp(c3) {
			// timestamp parked in the detail column (臭臭/洗澡/换尿布/吃药 dose)
			if c5 == "" {
				c5 = c3
			}
			c3 = ""
		}
		if isTimestamp(c4) {
			if c5 == "" {
				c5 = c4
			}
			c4 = ""
		}
		rec := Record{"type": typ, "date": date, "time": tm}
		switch typ {
		case "feed":
			mapFeed(rec, c3, c4, c6)
		case "poop":
			mapPoop(rec, c4, c6)
		case "food":
			mapFood(rec, c3, c4, c6)
		case "temp":
			mapTemp(rec, c3)
		case "pump":
			if c3 != "" {
				rec["side"] = c3
			}
			if n, ok := parseFloat(c4); ok {
				putNum(rec, "ml", n)
			}
		case "medicine":
			if c3 != "" {
				rec["name"] = c3
			}
			// c4 is often a timestamp, already cleared
			if c4 != "" && !isTimestamp(c4) {
				rec["dose"] = c4
			}
		case "diaper":
			// no wet/dirty info in the legacy export — default to 尿 (湿)
			rec["kind"] = "尿"
		case "bath":
			// no duration
		default:
			if c3 != "" && !isTimestamp(c3) {
				rec["note"] = c3
			}
		}
		if c6 != "" {
			if rec["note"] != nil && rec["note"] != "" {
				rec["note"] = strings.TrimSpace(fmt.Sprintf("%s %s", rec["note"], c6))
			} else {
				rec["note"] = c6
			}
		}
		iso := stampISO(date, tm, c5)
		rec["createdAt"] = iso
		rec["updatedAt"] = iso
		out = append(out, rec)
	}
	return out
}

func mapFeed(rec Record, mode, amount, note string) {
	mode = strings.TrimSpace(mode)
	switch mode {
	case "母乳":
		rec["mode"] = "亲喂"
		if n, ok := parseFloat(amount); ok {
			putNum(rec, "minutes", n)
		}
	case "母乳瓶喂":
		rec["mode"] = "瓶喂"
		if n, ok := parseFloat(amount); ok {
			putNum(rec, "ml", n)
		}
		rec["note"] = "母乳瓶喂"
	case "母乳和奶粉":
		rec["mode"] = "瓶喂"
		if n, ok := parseFloat(amount); ok {
			putNum(rec, "ml", n)
		}
		rec["note"] = "母乳和奶粉"
	case "奶粉", "配方奶", "瓶喂":
		rec["mode"] = "瓶喂"
		if n, ok := parseFloat(amount); ok {
			putNum(rec, "ml", n)
		}
	default:
		// blank or unknown: treat quantity as ml (瓶喂); flag in note
		rec["mode"] = "瓶喂"
		if n, ok := parseFloat(amount); ok {
			putNum(rec, "ml", n)
		}
		if mode == "" {
			rec["note"] = "方式未填写"
		} else {
			rec["note"] = mode
		}
	}
	_ = note
}

func mapPoop(rec Record, text, extra string) {
	raw := strings.TrimSpace(strings.TrimSpace(text + " " + extra))
	if raw != "" {
		rec["note"] = raw
	}
	if c := poopColor(raw); c != "" {
		rec["color"] = c
	}
	if t := poopTexture(raw); t != "" {
		rec["texture"] = t
	}
	if a := poopAmount(raw); a != "" {
		rec["amount"] = a
	}
}

func poopColor(s string) string {
	switch {
	case strings.Contains(s, "黄绿"):
		return "绿"
	case strings.Contains(s, "绿"):
		return "绿"
	case strings.Contains(s, "棕黄"), strings.Contains(s, "棕色"), strings.Contains(s, "褐色"):
		return "棕"
	case strings.Contains(s, "灰黄"):
		return "黄"
	case strings.Contains(s, "金黄"), strings.Contains(s, "黄色"), strings.Contains(s, "黄"):
		return "黄"
	case strings.Contains(s, "黑"):
		return "黑"
	case strings.Contains(s, "红"):
		return "红"
	case strings.Contains(s, "白色"), strings.Contains(s, "发白"), strings.Contains(s, "偏白"):
		return "白"
	}
	return ""
}

func poopTexture(s string) string {
	switch {
	case strings.Contains(s, "稀水") || strings.Contains(s, "很稀") || strings.Contains(s, "有点稀") || strings.Contains(s, "稀"):
		return "稀水"
	case strings.Contains(s, "糊"):
		return "糊状"
	case strings.Contains(s, "软"):
		return "软"
	case strings.Contains(s, "成形"), strings.Contains(s, "确成"):
		return "成形"
	case strings.Contains(s, "硬"), strings.Contains(s, "干"):
		return "硬"
	}
	return ""
}

func poopAmount(s string) string {
	switch {
	case strings.Contains(s, "量少") || (strings.Contains(s, "少") && !strings.Contains(s, "不少")):
		if strings.Contains(s, "量多") {
			break
		}
		return "少"
	case strings.Contains(s, "量适中"), strings.Contains(s, "适中"):
		return "中"
	case strings.Contains(s, "量多"), strings.Contains(s, "拉的多"), strings.Contains(s, "拉得多"):
		return "多"
	}
	if strings.Contains(s, "量多") || (strings.Contains(s, "多") && !strings.Contains(s, "不多") && !strings.Contains(s, "多少")) {
		if strings.Contains(s, "量少") {
			return "少"
		}
		return "多"
	}
	return ""
}

func mapFood(rec Record, food, qty, extra string) {
	if food != "" {
		rec["food"] = food
	}
	note := extra
	if n, ok := parseFloat(qty); ok {
		putNum(rec, "grams", n)
		qnote := "量 " + qty
		if note == "" {
			note = qnote
		} else {
			note = qnote + " " + note
		}
	} else if qty != "" {
		if note == "" {
			note = qty
		} else {
			note = qty + " " + note
		}
	}
	if note != "" {
		rec["note"] = note
	}
}

func mapTemp(rec Record, val string) {
	n, ok := parseFloat(val)
	if !ok || n == 0 {
		// 0 is treated as missing; still import the row
		return
	}
	putNum(rec, "celsius", n)
}

func parseLegacyCSV(rows [][]string, issues *[]string) []Record {
	// old 8-col: id,babyId,babyName,date,time,type,caregiver,detail
	out := []Record{}
	for i, row := range rows {
		typ := cell(row, 5)
		if typ == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：缺少类型，已跳过", i+2))
			continue
		}
		if _, ok := TypeLabel[typ]; !ok {
			if mapped, ok2 := TypeFromLabel[typ]; ok2 {
				typ = mapped
			} else {
				*issues = append(*issues, fmt.Sprintf("第%d行：无法识别的类型「%s」，已跳过", i+2, typ))
				continue
			}
		}
		date := normDate(cell(row, 3))
		tm := normTime(cell(row, 4))
		if date == "" || tm == "" {
			*issues = append(*issues, fmt.Sprintf("第%d行：日期或时间无效，已跳过", i+2))
			continue
		}
		rec := Record{"type": typ, "date": date, "time": tm}
		if c := cell(row, 6); c != "" {
			rec["caregiverName"] = c
		}
		if d := cell(row, 7); d != "" {
			rec["note"] = d
		}
		iso := stampISO(date, tm, "")
		rec["createdAt"] = iso
		rec["updatedAt"] = iso
		out = append(out, rec)
	}
	return out
}

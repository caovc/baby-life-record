package smartparse

import (
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode"
)

// Draft is one parsed record ready for preview (not yet saved).
type Draft struct {
	Type     string            `json:"type"`
	Date     string            `json:"date"`
	Time     string            `json:"time"`
	Fields   map[string]any    `json:"fields"`
	Note     string            `json:"note"`
	Inferred []string          `json:"inferred"`
	Source   string            `json:"source"`
}

var (
	reISODate   = regexp.MustCompile(`(20\d{2})[-/.年](\d{1,2})[-/.月](\d{1,2})日?`)
	reMD        = regexp.MustCompile(`(\d{1,2})月(\d{1,2})[日号]`)
	reHM        = regexp.MustCompile(`(?:([上中下晚夜凌早])午?|凌晨|傍晚|夜里|晚上)?\s*(\d{1,2})\s*[:：点时](\d{1,2})?分?`)
	reClock     = regexp.MustCompile(`(\d{1,2})\s*[:：]\s*(\d{2})`)
	reMl        = regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:ml|ML|毫升)`)
	reMinutes   = regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:分钟|分)`)
	reTemp      = regexp.MustCompile(`(?:体温|烧到|烧了|体温是)?\s*(\d{2}(?:\.\d)?)\s*(?:℃|°C|度)?`)
	reGrams     = regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:g|克|克重)`)
	reWeekday   = regexp.MustCompile(`(?:星期|周|礼拜)([一二三四五六日天])`)
)

var typeKeywords = []struct {
	typ  string
	keys []string
}{
	{"feed", []string{"喂奶", "喂了奶", "喝奶", "吃奶", "亲喂", "瓶喂", "奶粉", "配方奶", "母乳瓶喂", "母乳和奶粉"}},
	{"poop", []string{"便便", "拉粑粑", "拉臭臭", "臭臭", "大便", "拉屎", "排便"}},
	{"diaper", []string{"换尿布", "尿布", "换尿不湿", "尿不湿", "尿尿", "湿了"}},
	{"food", []string{"辅食", "米糊", "米粉", "泥", "水果泥", "蔬菜泥", "吃了辅食"}},
	{"temp", []string{"体温", "发烧", "退烧", "测温"}},
	{"medicine", []string{"用药", "吃药", "喂药", "服药", "伊可新", "吃药了"}},
	{"bath", []string{"洗澡", "沐浴", "洗了澡"}},
	{"pump", []string{"吸奶", "吸乳", "泵奶", "挤奶"}},
	{"sleep", []string{"睡觉", "入睡", "睡着", "醒来", "起床", "睡了", "午睡", "夜奶后睡"}},
	{"spit", []string{"吐奶", "吐了", "溢奶"}},
	{"activity", []string{"户外", "出门", "散步", "晒太阳", "遛弯"}},
}

// Parse splits text into one or more drafts using a local rule/dictionary parser.
// now is the reference clock; defaultDate (YYYY-MM-DD) overrides "today" when set (e.g. screenshot time).
func Parse(text string, now time.Time, defaultDate string) []Draft {
	text = strings.TrimSpace(text)
	if text == "" {
		return nil
	}
	if now.IsZero() {
		now = time.Now()
	}
	today := now.Format("2006-01-02")
	if defaultDate == "" {
		defaultDate = today
	}
	segments := splitSegments(text)
	var out []Draft
	carryDate := ""
	carryDateInferred := true
	for _, seg := range segments {
		seg = strings.TrimSpace(seg)
		if seg == "" {
			continue
		}
		d, ok := parseOne(seg, now, defaultDate, today, carryDate, carryDateInferred)
		if !ok {
			continue
		}
		if d.Date != "" {
			carryDate = d.Date
			carryDateInferred = has(d.Inferred, "日期")
		}
		out = append(out, d)
	}
	return out
}

func splitSegments(text string) []string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	// Keep punctuation as split points, also commas when a new type follows.
	raw := regexp.MustCompile(`[\n]+|[。；;！!]+`).Split(text, -1)
	var parts []string
	for _, p := range raw {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		parts = append(parts, splitByTypeShift(p)...)
	}
	if len(parts) == 0 {
		return []string{text}
	}
	return parts
}

func splitByTypeShift(s string) []string {
	// Split on ， or 、 or , when the following chunk contains a new type keyword and a time or amount.
	delims := regexp.MustCompile(`[，、,]`)
	idxs := delims.FindAllStringIndex(s, -1)
	if len(idxs) == 0 {
		return []string{s}
	}
	var out []string
	start := 0
	for _, ix := range idxs {
		right := strings.TrimSpace(s[ix[1]:])
		if right == "" {
			continue
		}
		if typ, _ := detectType(right); typ != "" && (reClock.MatchString(right) || reHM.MatchString(right) || hasTypeKey(right)) {
			left := strings.TrimSpace(s[start:ix[0]])
			if left != "" {
				out = append(out, left)
			}
			start = ix[1]
		}
	}
	tail := strings.TrimSpace(s[start:])
	if tail != "" {
		out = append(out, tail)
	}
	if len(out) == 0 {
		return []string{s}
	}
	return out
}

func hasTypeKey(s string) bool {
	typ, _ := detectType(s)
	return typ != ""
}

func detectType(s string) (string, string) {
	// longest keyword first
	best, typ := "", ""
	for _, row := range typeKeywords {
		for _, k := range row.keys {
			if strings.Contains(s, k) && len(k) >= len(best) {
				best, typ = k, row.typ
			}
		}
	}
	// 母乳 alone often means feed (when not 吐奶 already)
	if typ == "" && strings.Contains(s, "母乳") && !strings.Contains(s, "吐") {
		return "feed", "母乳"
	}
	// bare temperature like 37.2℃
	if typ == "" && regexp.MustCompile(`(?:体温)?.{0,4}\d{2}\.\d\s*(?:℃|°C|度)`).MatchString(s) {
		return "temp", "体温"
	}
	return typ, best
}

func parseOne(seg string, now time.Time, defaultDate, today, carryDate string, carryInf bool) (Draft, bool) {
	typ, _ := detectType(seg)
	if typ == "" {
		return Draft{}, false
	}
	d := Draft{Type: typ, Fields: map[string]any{}, Source: seg, Inferred: nil}

	date, dateLit := parseDate(seg, now, defaultDate, today)
	if date == "" {
		if carryDate != "" {
			date = carryDate
			if carryInf {
				d.Inferred = append(d.Inferred, "日期")
			}
		} else {
			date = defaultDate
			d.Inferred = append(d.Inferred, "日期")
		}
	} else if !dateLit {
		d.Inferred = append(d.Inferred, "日期")
	}
	d.Date = date

	tm, timeLit := parseTime(seg, now)
	if tm == "" {
		tm = now.Format("15:04")
		d.Inferred = append(d.Inferred, "时间")
	} else if !timeLit {
		d.Inferred = append(d.Inferred, "时间")
	}
	d.Time = tm

	switch typ {
	case "feed":
		fillFeed(&d, seg)
	case "poop":
		fillPoop(&d, seg)
	case "diaper":
		fillDiaper(&d, seg)
	case "food":
		fillFood(&d, seg)
	case "temp":
		fillTemp(&d, seg)
	case "medicine":
		fillMedicine(&d, seg)
	case "bath":
		if n, ok := firstFloat(reMinutes, seg); ok {
			d.Fields["minutes"] = n
		}
	case "pump":
		if strings.Contains(seg, "双侧") || strings.Contains(seg, "两边") {
			d.Fields["side"] = "双侧"
		} else if strings.Contains(seg, "左侧") || strings.Contains(seg, "左边") {
			d.Fields["side"] = "左侧"
		} else if strings.Contains(seg, "右侧") || strings.Contains(seg, "右边") {
			d.Fields["side"] = "右侧"
		}
		if n, ok := firstFloat(reMl, seg); ok {
			d.Fields["ml"] = n
		}
		if n, ok := firstFloat(reMinutes, seg); ok {
			d.Fields["minutes"] = n
		}
	case "sleep":
		if strings.Contains(seg, "醒来") || strings.Contains(seg, "起床") {
			d.Fields["action"] = "end"
		} else {
			d.Fields["action"] = "start"
		}
		if n, ok := firstFloat(reMinutes, seg); ok {
			d.Fields["minutes"] = n
		}
	case "spit":
		if strings.Contains(seg, "很多") || strings.Contains(seg, "量大") {
			d.Fields["amount"] = "多"
		} else if strings.Contains(seg, "一点") || strings.Contains(seg, "少量") {
			d.Fields["amount"] = "少"
		}
	case "activity":
		if strings.Contains(seg, "散步") {
			d.Fields["scene"] = "散步"
		} else if strings.Contains(seg, "晒太阳") {
			d.Fields["scene"] = "晒太阳"
		} else {
			d.Fields["scene"] = "户外"
		}
		if n, ok := firstFloat(reMinutes, seg); ok {
			d.Fields["minutes"] = n
		}
	}

	// leftover as note if short and not already a structured field
	note := leftoverNote(seg)
	if note != "" {
		d.Note = note
	}
	return d, true
}

func fillFeed(d *Draft, seg string) {
	mode := "瓶喂"
	if strings.Contains(seg, "母乳瓶喂") {
		mode = "瓶喂"
		d.Note = joinNote(d.Note, "母乳瓶喂")
	} else if strings.Contains(seg, "母乳和奶粉") {
		mode = "瓶喂"
		d.Note = joinNote(d.Note, "母乳和奶粉")
	} else if strings.Contains(seg, "亲喂") || (strings.Contains(seg, "母乳") && !strings.Contains(seg, "瓶") && !strings.Contains(seg, "奶粉")) {
		mode = "亲喂"
	} else if strings.Contains(seg, "奶粉") || strings.Contains(seg, "配方奶") || strings.Contains(seg, "瓶喂") {
		mode = "瓶喂"
	}
	d.Fields["mode"] = mode
	if mode == "亲喂" {
		if n, ok := firstFloat(reMinutes, seg); ok {
			d.Fields["minutes"] = n
		} else if n, ok := firstFloat(regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:分钟|分|ml|毫升)`), seg); ok && !reMl.MatchString(seg) {
			d.Fields["minutes"] = n
		}
		if strings.Contains(seg, "左侧") || strings.Contains(seg, "左边") {
			d.Fields["side"] = "左侧"
		} else if strings.Contains(seg, "右侧") || strings.Contains(seg, "右边") {
			d.Fields["side"] = "右侧"
		} else if strings.Contains(seg, "双侧") || strings.Contains(seg, "两边") {
			d.Fields["side"] = "双侧"
		}
	} else if n, ok := firstFloat(reMl, seg); ok {
		d.Fields["ml"] = n
	} else if n, ok := firstFloat(regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:毫升|ml)?`), seg); ok && strings.Contains(seg, "喂") {
		// "喂了150" without unit: treat as ml for 瓶喂
		d.Fields["ml"] = n
		d.Inferred = append(d.Inferred, "奶量")
	}
}

func fillPoop(d *Draft, seg string) {
	switch {
	case strings.Contains(seg, "黄绿"):
		d.Fields["color"] = "绿"
	case strings.Contains(seg, "绿"):
		d.Fields["color"] = "绿"
	case strings.Contains(seg, "棕"), strings.Contains(seg, "褐"):
		d.Fields["color"] = "棕"
	case strings.Contains(seg, "金黄"), strings.Contains(seg, "黄色"), strings.Contains(seg, "黄"):
		d.Fields["color"] = "黄"
	case strings.Contains(seg, "黑"):
		d.Fields["color"] = "黑"
	case strings.Contains(seg, "红"):
		d.Fields["color"] = "红"
	case strings.Contains(seg, "白色"), strings.Contains(seg, "发白"), strings.Contains(seg, "偏白"):
		d.Fields["color"] = "白"
	}
	switch {
	case strings.Contains(seg, "稀"):
		d.Fields["texture"] = "稀水"
	case strings.Contains(seg, "糊"):
		d.Fields["texture"] = "糊状"
	case strings.Contains(seg, "软"):
		d.Fields["texture"] = "软"
	case strings.Contains(seg, "硬"), strings.Contains(seg, "干"):
		d.Fields["texture"] = "硬"
	}
	switch {
	case strings.Contains(seg, "量少"), strings.Contains(seg, "一点"):
		d.Fields["amount"] = "少"
	case strings.Contains(seg, "量多"), strings.Contains(seg, "拉的多"), strings.Contains(seg, "拉得多"):
		d.Fields["amount"] = "多"
	case strings.Contains(seg, "适中"):
		d.Fields["amount"] = "中"
	}
}

func fillDiaper(d *Draft, seg string) {
	switch {
	case strings.Contains(seg, "尿+便"), strings.Contains(seg, "混合"), strings.Contains(seg, "又尿又便"):
		d.Fields["kind"] = "尿+便"
	case strings.Contains(seg, "便便"), strings.Contains(seg, "大便"), strings.Contains(seg, "脏"):
		d.Fields["kind"] = "便"
	default:
		d.Fields["kind"] = "尿"
		if !strings.Contains(seg, "湿") && !strings.Contains(seg, "尿") {
			d.Inferred = append(d.Inferred, "尿布类型")
		}
	}
}

func fillFood(d *Draft, seg string) {
	if n, ok := firstFloat(reGrams, seg); ok {
		d.Fields["grams"] = n
	}
	// food name: strip date/time/type words
	name := stripKnown(seg)
	name = regexp.MustCompile(`辅食|吃了|喂了|了`).ReplaceAllString(name, "")
	name = strings.TrimSpace(name)
	if name != "" && utfLen(name) <= 16 {
		d.Fields["food"] = name
	}
}

func fillTemp(d *Draft, seg string) {
	// prefer explicit 体温 37.2
	if m := regexp.MustCompile(`(?:体温|烧到|烧了)?\s*(\d{2}\.\d)\s*(?:℃|°C|度)?`).FindStringSubmatch(seg); len(m) > 1 {
		if n, err := strconv.ParseFloat(m[1], 64); err == nil && n >= 34 && n <= 43 {
			d.Fields["celsius"] = n
			return
		}
	}
	if m := regexp.MustCompile(`(\d{2}(?:\.\d)?)\s*(?:℃|°C|度)`).FindStringSubmatch(seg); len(m) > 1 {
		if n, err := strconv.ParseFloat(m[1], 64); err == nil && n >= 34 && n <= 43 {
			d.Fields["celsius"] = n
		}
	}
}

func fillMedicine(d *Draft, seg string) {
	for _, name := range []string{"伊可新", "布洛芬", "对乙酰氨基酚", "美林", "泰诺"} {
		if strings.Contains(seg, name) {
			d.Fields["name"] = name
			break
		}
	}
	if d.Fields["name"] == nil {
		name := stripKnown(seg)
		name = regexp.MustCompile(`用药|吃药|喂药|服药|了`).ReplaceAllString(name, "")
		name = strings.TrimSpace(name)
		if name != "" && utfLen(name) <= 16 {
			d.Fields["name"] = name
		}
	}
	if m := regexp.MustCompile(`(\d+(?:\.\d+)?)\s*(?:ml|毫升|滴|袋|粒|颗)`).FindStringSubmatch(seg); len(m) > 0 {
		d.Fields["dose"] = m[0]
	}
}

func parseDate(s string, now time.Time, defaultDate, today string) (date string, explicit bool) {
	if reISODate.MatchString(s) {
		m := reISODate.FindStringSubmatch(s)
		return sprintfDate(atoi(m[1]), atoi(m[2]), atoi(m[3])), true
	}
	if reMD.MatchString(s) {
		m := reMD.FindStringSubmatch(s)
		y := now.Year()
		return sprintfDate(y, atoi(m[1]), atoi(m[2])), true
	}
	switch {
	case strings.Contains(s, "今天") || strings.Contains(s, "今日"):
		return defaultDate, true
	case strings.Contains(s, "昨天") || strings.Contains(s, "昨日"):
		return now.AddDate(0, 0, -1).Format("2006-01-02"), true
	case strings.Contains(s, "前天"):
		return now.AddDate(0, 0, -2).Format("2006-01-02"), true
	case strings.Contains(s, "大前天"):
		return now.AddDate(0, 0, -3).Format("2006-01-02"), true
	}
	if m := reWeekday.FindStringSubmatch(s); len(m) > 1 {
		want := weekdayIndex(m[1])
		// most recent occurrence of that weekday, not after today
		for i := 0; i < 7; i++ {
			d := now.AddDate(0, 0, -i)
			if int(d.Weekday()) == want {
				return d.Format("2006-01-02"), true
			}
		}
	}
	return "", false
}

func normalizeCNTime(s string) string {
	re := regexp.MustCompile(`([零〇一二两三四五六七八九十]{1,3})\s*([点时分])`)
	return re.ReplaceAllStringFunc(s, func(m string) string {
		sub := re.FindStringSubmatch(m)
		if len(sub) < 3 {
			return m
		}
		n, ok := cnToInt(sub[1])
		if !ok {
			return m
		}
		return strconv.Itoa(n) + sub[2]
	})
}

func cnToInt(s string) (int, bool) {
	s = strings.ReplaceAll(s, "两", "二")
	digit := map[rune]int{'零': 0, '〇': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9}
	rs := []rune(s)
	if len(rs) == 0 {
		return 0, false
	}
	if s == "十" {
		return 10, true
	}
	if rs[0] == '十' {
		if len(rs) == 1 {
			return 10, true
		}
		if d, ok := digit[rs[1]]; ok && len(rs) == 2 {
			return 10 + d, true
		}
		return 0, false
	}
	if len(rs) >= 2 && rs[1] == '十' {
		tens, ok := digit[rs[0]]
		if !ok {
			return 0, false
		}
		if len(rs) == 2 {
			return tens * 10, true
		}
		if d, ok := digit[rs[2]]; ok && len(rs) == 3 {
			return tens*10 + d, true
		}
		return 0, false
	}
	if len(rs) == 1 {
		d, ok := digit[rs[0]]
		return d, ok
	}
	return 0, false
}

func parseTime(s string, now time.Time) (tm string, explicit bool) {
	s = normalizeCNTime(s)
	if strings.Contains(s, "刚才") || strings.Contains(s, "刚刚") || strings.Contains(s, "现在") {
		return now.Format("15:04"), true
	}
	// 3点半 / 下午3点 / 15:26
	if m := regexp.MustCompile(`(?:(凌晨|早上|早晨|上午|中午|下午|傍晚|晚上|夜里|夜间))?\s*(\d{1,2})\s*[:：点时](\s*半|(\d{1,2})\s*分?)?`).FindStringSubmatch(s); len(m) > 0 && m[2] != "" {
		period := m[1]
		h := atoi(m[2])
		min := 0
		if strings.Contains(m[0], "半") {
			min = 30
		} else if m[4] != "" {
			min = atoi(m[4])
		}
		h = applyPeriod(h, period)
		if h >= 0 && h <= 23 && min >= 0 && min <= 59 {
			return sprintfHM(h, min), true
		}
	}
	if m := reClock.FindStringSubmatch(s); len(m) > 2 {
		h, min := atoi(m[1]), atoi(m[2])
		if h >= 0 && h <= 23 && min >= 0 && min <= 59 {
			return sprintfHM(h, min), true
		}
	}
	return "", false
}

func applyPeriod(h int, period string) int {
	switch period {
	case "凌晨":
		if h == 12 {
			return 0
		}
		return h
	case "早上", "早晨", "上午":
		if h == 12 {
			return 0
		}
		return h
	case "中午":
		if h < 12 {
			return 12
		}
		return h
	case "下午", "傍晚":
		if h < 12 {
			return h + 12
		}
		return h
	case "晚上", "夜里", "夜间":
		if h < 12 {
			return h + 12
		}
		return h
	}
	return h
}

func weekdayIndex(ch string) int {
	switch ch {
	case "日", "天":
		return 0
	case "一":
		return 1
	case "二":
		return 2
	case "三":
		return 3
	case "四":
		return 4
	case "五":
		return 5
	case "六":
		return 6
	}
	return 0
}

func firstFloat(re *regexp.Regexp, s string) (float64, bool) {
	m := re.FindStringSubmatch(s)
	if len(m) < 2 {
		return 0, false
	}
	n, err := strconv.ParseFloat(m[1], 64)
	if err != nil {
		return 0, false
	}
	if n == float64(int64(n)) {
		return float64(int64(n)), true
	}
	return n, true
}

func atoi(s string) int {
	n, _ := strconv.Atoi(s)
	return n
}

func sprintfDate(y, m, d int) string {
	return time.Date(y, time.Month(m), d, 0, 0, 0, 0, time.Local).Format("2006-01-02")
}

func sprintfHM(h, m int) string {
	return time.Date(2000, 1, 1, h, m, 0, 0, time.UTC).Format("15:04")
}

func has(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func joinNote(a, b string) string {
	a, b = strings.TrimSpace(a), strings.TrimSpace(b)
	if a == "" {
		return b
	}
	if b == "" {
		return a
	}
	return a + " " + b
}

func leftoverNote(seg string) string {
	return ""
}

func stripKnown(s string) string {
	s = reISODate.ReplaceAllString(s, "")
	s = reMD.ReplaceAllString(s, "")
	s = reWeekday.ReplaceAllString(s, "")
	s = reClock.ReplaceAllString(s, "")
	s = reMl.ReplaceAllString(s, "")
	s = reMinutes.ReplaceAllString(s, "")
	s = reGrams.ReplaceAllString(s, "")
	for _, w := range []string{"今天", "今日", "昨天", "昨日", "前天", "大前天", "刚才", "刚刚", "现在", "上午", "下午", "晚上", "凌晨", "早上", "中午", "傍晚"} {
		s = strings.ReplaceAll(s, w, "")
	}
	return strings.Map(func(r rune) rune {
		if unicode.IsSpace(r) {
			return ' '
		}
		return r
	}, s)
}

func utfLen(s string) int { return len([]rune(s)) }

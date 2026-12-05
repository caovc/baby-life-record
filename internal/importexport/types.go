package importexport

import "github.com/babylife/record/internal/duplicates"

// NativeHeaders is the Chinese header row used by this app's xlsx/csv export.
var NativeHeaders = []string{
	"宝宝姓名", "宝宝ID", "类型", "日期", "时间", "照顾者",
	"方式", "侧边", "奶量ml", "时长分钟",
	"尿布类型", "便便颜色", "便便性状", "便便量",
	"食物", "重量g", "过敏",
	"体温℃", "部位", "药品", "剂量",
	"场景", "身高cm", "体重kg", "头围cm",
	"日记", "备注", "记录ID",
}

// TypeLabel maps stored type keys to Chinese labels.
var TypeLabel = map[string]string{
	"feed": "喂奶", "sleep": "睡眠", "diaper": "尿布", "food": "辅食",
	"diary": "日记", "growth": "身高体重", "vaccine": "疫苗",
	"poop": "便便", "spit": "吐奶", "temp": "体温",
	"medicine": "用药", "bath": "洗澡", "pump": "吸奶", "activity": "活动",
}

// TypeFromLabel maps Chinese (and legacy aliases) to stored type keys.
var TypeFromLabel = map[string]string{
	"喂奶": "feed", "喂养": "feed", "睡眠": "sleep", "睡觉": "sleep",
	"尿布": "diaper", "换尿布": "diaper", "辅食": "food",
	"日记": "diary", "身高体重": "growth", "成长": "growth",
	"疫苗": "vaccine", "便便": "poop", "臭臭": "poop", "拉粑粑": "poop",
	"吐奶": "spit", "体温": "temp", "用药": "medicine", "吃药": "medicine",
	"洗澡": "bath", "吸奶": "pump", "活动": "activity", "户外": "activity",
}

type Record = map[string]any

type Preview struct {
	Format         string         `json:"format"`
	Total          int            `json:"total"`
	Importable     int            `json:"importable"`
	Duplicate      int            `json:"duplicate"`
	Unrecognized   int            `json:"unrecognized"`
	DateFrom       string         `json:"dateFrom"`
	DateTo         string         `json:"dateTo"`
	TypeCounts     map[string]int `json:"typeCounts"`
	DuplicateNote  string         `json:"duplicateNote"`
	Issues         []string       `json:"issues"`
	Records        []Record       `json:"records"`
}

type ApplyResult struct {
	OK         bool   `json:"ok"`
	Imported   int    `json:"imported"`
	Duplicate  int    `json:"duplicate"`
	StateJSON  string `json:"stateJson,omitempty"`
	Message    string `json:"message"`
}

func DedupKey(babyID string, rec Record) string {
	typ, _ := rec["type"].(string)
	date, _ := rec["date"].(string)
	time, _ := rec["time"].(string)
	if len(time) >= 5 {
		time = time[:5]
	}
	return babyID + "|" + typ + "|" + date + "|" + time + "|" + duplicates.ContentKey(rec)
}

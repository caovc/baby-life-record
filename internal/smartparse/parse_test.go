package smartparse

import (
	"testing"
	"time"
)

func refNow(t *testing.T) time.Time {
	t.Helper()
	// Saturday, 2026-12-05 14:30 Asia/Shanghai-equivalent local wall clock
	return time.Date(2026, 12, 5, 14, 30, 0, 0, time.Local)
}

func findType(drafts []Draft, typ string) Draft {
	for _, d := range drafts {
		if d.Type == typ {
			return d
		}
	}
	return Draft{}
}

func TestParseFictionalSamples(t *testing.T) {
	now := refNow(t)

	cases := []struct {
		name string
		text string
		n    int
		check func(t *testing.T, ds []Draft)
	}{
		{
			name: "yesterday afternoon formula",
			text: "昨天下午三点喂了150毫升奶粉",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "feed" || d.Date != "2026-12-04" || d.Time != "15:00" {
					t.Fatalf("%+v", d)
				}
				if d.Fields["mode"] != "瓶喂" || num(d.Fields["ml"]) != 150 {
					t.Fatalf("fields %+v", d.Fields)
				}
				if has(d.Inferred, "日期") || has(d.Inferred, "时间") {
					t.Fatalf("should not mark explicit date/time inferred: %v", d.Inferred)
				}
			},
		},
		{
			name: "poop this morning",
			text: "今天8点拉了黄色糊糊便便，量多",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "poop" || d.Date != "2026-12-05" || d.Time != "08:00" {
					t.Fatalf("%+v", d)
				}
				if d.Fields["color"] != "黄" || d.Fields["texture"] != "糊状" || d.Fields["amount"] != "多" {
					t.Fatalf("%+v", d.Fields)
				}
			},
		},
		{
			name: "just now temperature",
			text: "刚才体温37.2",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "temp" || d.Time != "14:30" || num(d.Fields["celsius"]) != 37.2 {
					t.Fatalf("%+v", d)
				}
			},
		},
		{
			name: "medicine evening",
			text: "昨天晚上9点给了伊可新",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "medicine" || d.Date != "2026-12-04" || d.Time != "21:00" || d.Fields["name"] != "伊可新" {
					t.Fatalf("%+v", d)
				}
			},
		},
		{
			name: "multi records same message",
			text: "15:26 母乳10分钟，16:00换尿布",
			n:    2,
			check: func(t *testing.T, ds []Draft) {
				a, b := ds[0], ds[1]
				if a.Type != "feed" || a.Time != "15:26" || a.Fields["mode"] != "亲喂" || num(a.Fields["minutes"]) != 10 {
					t.Fatalf("feed %+v", a)
				}
				if b.Type != "diaper" || b.Time != "16:00" || b.Fields["kind"] != "尿" {
					t.Fatalf("diaper %+v", b)
				}
				if a.Date != "2026-12-05" || b.Date != "2026-12-05" {
					t.Fatalf("dates %s %s", a.Date, b.Date)
				}
				if !has(a.Inferred, "日期") || !has(b.Inferred, "日期") {
					t.Fatalf("missing inferred date %v %v", a.Inferred, b.Inferred)
				}
			},
		},
		{
			name: "day before yesterday bath",
			text: "前天下午洗澡",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "bath" || d.Date != "2026-12-03" {
					t.Fatalf("%+v", d)
				}
				// 下午 without clock → time inferred
				if !has(d.Inferred, "时间") {
					t.Fatalf("expected inferred time %+v", d)
				}
			},
		},
		{
			name: "weekday pump",
			text: "周五上午10点吸奶40毫升 双侧",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				// Friday on/before Sat 2026-12-05 is 2026-12-04
				if d.Type != "pump" || d.Date != "2026-12-04" || d.Time != "10:00" {
					t.Fatalf("%+v", d)
				}
				if num(d.Fields["ml"]) != 40 || d.Fields["side"] != "双侧" {
					t.Fatalf("%+v", d.Fields)
				}
			},
		},
		{
			name: "spit and sleep two lines",
			text: "昨天晚上9点睡觉\n今天早上7点醒来\n刚才吐奶了一点",
			n:    3,
			check: func(t *testing.T, ds []Draft) {
				if ds[0].Type != "sleep" || ds[0].Fields["action"] != "start" || ds[0].Date != "2026-12-04" || ds[0].Time != "21:00" {
					t.Fatalf("sleep start %+v", ds[0])
				}
				if ds[1].Type != "sleep" || ds[1].Fields["action"] != "end" || ds[1].Date != "2026-12-05" || ds[1].Time != "07:00" {
					t.Fatalf("sleep end %+v", ds[1])
				}
				if ds[2].Type != "spit" || ds[2].Time != "14:30" || ds[2].Fields["amount"] != "少" {
					t.Fatalf("spit %+v", ds[2])
				}
			},
		},
		{
			name: "explicit date food",
			text: "2026年11月2日中午12点辅食南瓜泥30克",
			n:    1,
			check: func(t *testing.T, ds []Draft) {
				d := ds[0]
				if d.Type != "food" || d.Date != "2026-11-02" || d.Time != "12:00" {
					t.Fatalf("%+v", d)
				}
				if num(d.Fields["grams"]) != 30 {
					t.Fatalf("%+v", d.Fields)
				}
			},
		},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			ds := Parse(c.text, now, "")
			if len(ds) != c.n {
				t.Fatalf("got %d drafts: %+v", len(ds), ds)
			}
			c.check(t, ds)
		})
	}
}

func TestParseEmpty(t *testing.T) {
	if Parse("   ", refNow(t), "") != nil && len(Parse("", refNow(t), "")) != 0 {
		t.Fatal("empty")
	}
}

func TestDefaultDateFromScreenshot(t *testing.T) {
	now := refNow(t)
	ds := Parse("喂了190毫升奶粉", now, "2026-12-01")
	if len(ds) != 1 || ds[0].Date != "2026-12-01" || !has(ds[0].Inferred, "日期") {
		t.Fatalf("%+v", ds)
	}
	if num(ds[0].Fields["ml"]) != 190 || ds[0].Fields["mode"] != "瓶喂" {
		t.Fatalf("%+v", ds[0])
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

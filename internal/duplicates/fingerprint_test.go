package duplicates

import (
	"strings"
	"testing"
	"time"
)

func TestContentKeyFeed(t *testing.T) {
	a := map[string]any{"type": "feed", "mode": "瓶喂", "ml": 150.0}
	b := map[string]any{"type": "feed", "mode": "瓶喂", "ml": 150}
	if ContentKey(a) != ContentKey(b) {
		t.Fatalf("expected same key")
	}
	c := map[string]any{"type": "feed", "mode": "瓶喂", "ml": 160.0}
	if ContentKey(a) == ContentKey(c) {
		t.Fatalf("different ml should differ")
	}
}

func TestDoubleTap(t *testing.T) {
	prev := map[string]any{"id": "1", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 150.0, "date": "2026-12-05", "time": "10:00"}
	next := map[string]any{"id": "2", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 150.0, "date": "2026-12-05", "time": "10:00"}
	t0 := time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)
	t1 := t0.Add(8 * time.Second)
	if !IsDoubleTap(prev, next, t1, t0, 10) {
		t.Fatal("expected double tap within 10s")
	}
	t2 := t0.Add(11 * time.Second)
	if IsDoubleTap(prev, next, t2, t0, 10) {
		t.Fatal("11s should not be double tap")
	}
}

func TestSuspectedDuplicatesBoundary(t *testing.T) {
	recs := []map[string]any{
		{"id": "a", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 120.0, "date": "2026-12-05", "time": "10:00"},
		{"id": "b", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 120.0, "date": "2026-12-05", "time": "10:05"},
		{"id": "c", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 120.0, "date": "2026-12-05", "time": "10:06"},
		{"id": "d", "babyId": "b1", "type": "feed", "mode": "瓶喂", "ml": 130.0, "date": "2026-12-05", "time": "10:01"},
	}
	pairs := FindSuspectedDuplicates(recs, 5, nil)
	keys := map[string]bool{}
	for _, p := range pairs {
		keys[PairKey(p.A, p.B)] = true
	}
	if !keys["a|b"] {
		t.Fatalf("5 min boundary should match, got %#v", pairs)
	}
	if keys["a|c"] {
		t.Fatalf("6 min should not match")
	}
	if keys["a|d"] {
		t.Fatalf("different content should not match")
	}
}

func TestDifferentDayIsNotSuspected(t *testing.T) {
	recs := []map[string]any{
		{"id": "a", "babyId": "b1", "type": "feed", "mode": "亲喂", "minutes": 10.0, "date": "2026-09-01", "time": "23:58"},
		{"id": "b", "babyId": "b1", "type": "feed", "mode": "亲喂", "minutes": 10.0, "date": "2026-09-02", "time": "00:02"},
	}
	if len(FindSuspectedDuplicates(recs, 5, nil)) != 0 {
		t.Fatal("records on different days are not suspected duplicates")
	}
}

func TestIgnoreKey(t *testing.T) {
	recs := []map[string]any{
		{"id": "a", "babyId": "b1", "type": "diary", "text": "hello", "date": "2026-12-05", "time": "10:00"},
		{"id": "b", "babyId": "b1", "type": "diary", "text": "hello", "date": "2026-12-05", "time": "10:02"},
	}
	ign := map[string]bool{PairKey("a", "b"): true}
	if len(FindSuspectedDuplicates(recs, 5, ign)) != 0 {
		t.Fatal("ignored pair should be skipped")
	}
}

func TestContentKeyNewTypes(t *testing.T) {
	poop := map[string]any{"type": "poop", "color": "黄", "texture": "软", "amount": "中"}
	if ContentKey(poop) != "poop|黄|软|中" {
		t.Fatalf("poop key %s", ContentKey(poop))
	}
	if ContentKey(map[string]any{"type": "poop", "color": "绿", "texture": "软", "amount": "中"}) == ContentKey(poop) {
		t.Fatal("different poop color should differ")
	}
	spit := map[string]any{"type": "spit", "amount": "少"}
	if ContentKey(spit) != "spit|少" {
		t.Fatalf("spit %s", ContentKey(spit))
	}
	temp := map[string]any{"type": "temp", "celsius": 37.6, "site": "腋温"}
	if ContentKey(temp) != "temp|37.6|腋温" {
		t.Fatalf("temp %s", ContentKey(temp))
	}
	med := map[string]any{"type": "medicine", "name": " 布洛芬 ", "dose": "1.5ml"}
	if ContentKey(med) != "medicine|布洛芬|1.5ml" {
		t.Fatalf("medicine %s", ContentKey(med))
	}
	pump := map[string]any{"type": "pump", "side": "左侧", "ml": 60.0}
	if ContentKey(pump) != "pump|左侧|60" {
		t.Fatalf("pump %s", ContentKey(pump))
	}
	act := map[string]any{"type": "activity", "scene": "趴卧", "minutes": 15.0}
	if ContentKey(act) != "activity|趴卧|15" {
		t.Fatalf("activity %s", ContentKey(act))
	}
	// unknown type must not panic and should be stable
	unk := map[string]any{"type": "futureKind", "note": "x", "ml": 10.0}
	if ContentKey(unk) != ContentKey(unk) || !strings.HasPrefix(ContentKey(unk), "futureKind|") {
		t.Fatalf("unknown key %s", ContentKey(unk))
	}
}

func TestSuspectedPoopWithinFiveMinutes(t *testing.T) {
	recs := []map[string]any{
		{"id": "a", "babyId": "b1", "type": "poop", "color": "黄", "texture": "软", "amount": "中", "date": "2026-12-05", "time": "10:00"},
		{"id": "b", "babyId": "b1", "type": "poop", "color": "黄", "texture": "软", "amount": "中", "date": "2026-12-05", "time": "10:04"},
		{"id": "c", "babyId": "b1", "type": "poop", "color": "绿", "texture": "软", "amount": "中", "date": "2026-12-05", "time": "10:01"},
	}
	pairs := FindSuspectedDuplicates(recs, 5, nil)
	if len(pairs) != 1 {
		t.Fatalf("want 1 pair, got %#v", pairs)
	}
}

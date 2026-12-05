package babystore

import "testing"

func TestDisplayNamePrefersNickname(t *testing.T) {
	if got := DisplayName("曹小满", "满满", ""); got != "满满" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayName("曹小满", "  ", ""); got != "曹小满" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayName("曹小满", "", ""); got != "曹小满" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayName("", "", ""); got != "宝宝" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayName("", "", "宝贝"); got != "宝贝" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayInitial("曹小满", "满满"); got != "满" {
		t.Fatalf("got %q", got)
	}
	if got := DisplayInitial("豆豆", ""); got != "豆" {
		t.Fatalf("got %q", got)
	}
}

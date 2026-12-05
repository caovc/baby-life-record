package babystore

import "strings"

// DisplayName returns nickname if non-empty after trim, otherwise formal name.
// Empty both → fallback (default "宝宝").
func DisplayName(name, nickname, fallback string) string {
	n := strings.TrimSpace(nickname)
	if n != "" {
		return n
	}
	n = strings.TrimSpace(name)
	if n != "" {
		return n
	}
	if fallback == "" {
		return "宝宝"
	}
	return fallback
}

// DisplayInitial returns the first rune of DisplayName for avatar letter fallback.
func DisplayInitial(name, nickname string) string {
	s := DisplayName(name, nickname, "宝")
	for _, r := range s {
		return string(r)
	}
	return "宝"
}

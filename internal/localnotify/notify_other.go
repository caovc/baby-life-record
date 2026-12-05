//go:build !ios

package localnotify

// Schedule is a no-op on Android (JS/Java bridge handles AlarmManager) and desktop.
func Schedule(raw string) error { return nil }

func CancelAll() error { return nil }

func RequestPermission() (string, error) { return "unsupported", nil }

func CheckPermission() (string, error) { return "unsupported", nil }

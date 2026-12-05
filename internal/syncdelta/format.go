package syncdelta

import "fmt"

// FormatBytes renders a payload size the way the sync toast shows it:
// 40B, 0.8KB, 2.1KB.
func FormatBytes(n int) string {
	if n < 0 {
		n = 0
	}
	if n < 100 {
		return fmt.Sprintf("%dB", n)
	}
	kb := float64(n) / 1024
	if kb < 1024 {
		return fmt.Sprintf("%.1fKB", kb)
	}
	return fmt.Sprintf("%.1fMB", kb/1024)
}

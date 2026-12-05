package main

import "github.com/babylife/record/internal/localnotify"

// ReminderService exposes local (not push) notification scheduling to the frontend.
// On Android the WebView uses the Java babyRemind bridge instead; these methods
// still exist as a fallback. On iOS they call UNUserNotificationCenter via CGO.
type ReminderService struct{}

func (s *ReminderService) ScheduleReminders(raw string) error {
	return localnotify.Schedule(raw)
}

func (s *ReminderService) CancelAllReminders() error {
	return localnotify.CancelAll()
}

func (s *ReminderService) RequestPermission() (string, error) {
	return localnotify.RequestPermission()
}

func (s *ReminderService) CheckPermission() (string, error) {
	return localnotify.CheckPermission()
}

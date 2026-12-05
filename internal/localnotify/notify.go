package localnotify

// ReminderItem is one local (not push) notification to schedule.
type ReminderItem struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Body  string `json:"body"`
	At    int64  `json:"at"`
}

type Payload struct {
	Items []ReminderItem `json:"items"`
}

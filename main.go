package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	storage := NewStorageService()
	reminders := &ReminderService{}

	app := application.New(application.Options{
		Name:        "宝宝生活记录",
		Description: "宝宝生活记录 薄荷庭院",
		Services: []application.Service{
			application.NewService(storage),
			application.NewService(reminders),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: true,
		},
	})

	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "宝宝生活记录",
		Width:            420,
		Height:           860,
		BackgroundColour: application.NewRGB(242, 249, 244),
		URL:              "/",
	})

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}

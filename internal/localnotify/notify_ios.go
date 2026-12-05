//go:build ios

package localnotify

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Foundation -framework UserNotifications -framework UIKit
#include "reminders_ios.h"
#include <stdlib.h>
*/
import "C"

import (
	"encoding/json"
	"unsafe"
)

func Schedule(raw string) error {
	CancelAll()
	var p Payload
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		return err
	}
	for _, it := range p.Items {
		id := C.CString(it.ID)
		title := C.CString(it.Title)
		body := C.CString(it.Body)
		C.BabyRemindAdd(id, title, body, C.longlong(it.At))
		C.free(unsafe.Pointer(id))
		C.free(unsafe.Pointer(title))
		C.free(unsafe.Pointer(body))
	}
	return nil
}

func CancelAll() error {
	C.BabyRemindCancelAll()
	return nil
}

func RequestPermission() (string, error) {
	C.BabyRemindRequestAuth()
	return CheckPermission()
}

func CheckPermission() (string, error) {
	st := int(C.BabyRemindAuthStatus())
	switch st {
	case 1:
		return "granted", nil
	case 2:
		return "denied", nil
	default:
		return "unknown", nil
	}
}

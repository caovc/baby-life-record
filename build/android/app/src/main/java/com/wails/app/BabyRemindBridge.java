package com.wails.app;

import android.webkit.JavascriptInterface;

public class BabyRemindBridge {
    private final MainActivity activity;

    public BabyRemindBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String checkPermission() {
        return ReminderScheduler.checkPermission(activity);
    }

    @JavascriptInterface
    public String requestPermission() {
        return ReminderScheduler.requestPermission(activity);
    }

    @JavascriptInterface
    public String schedule(String json) {
        try {
            ReminderScheduler.scheduleAll(activity, json);
            return "ok";
        } catch (Exception e) {
            return "error:" + (e.getMessage() != null ? e.getMessage() : "schedule failed");
        }
    }

    @JavascriptInterface
    public String cancelAll() {
        ReminderScheduler.cancelAll(activity);
        return "ok";
    }
}

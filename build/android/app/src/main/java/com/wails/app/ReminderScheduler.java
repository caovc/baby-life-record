package com.wails.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

public final class ReminderScheduler {
    private static final String TAG = "ReminderScheduler";
    public static final String PREFS = "baby_reminders";
    public static final String KEY_ITEMS = "items";
    public static final String CHANNEL_ID = "baby_life_reminders";
    public static final int PERMISSION_REQUEST = 4101;

    private ReminderScheduler() {}

    public static String checkPermission(Context ctx) {
        if (Build.VERSION.SDK_INT < 33) return "granted";
        int r = ContextCompat.checkSelfPermission(ctx, "android.permission.POST_NOTIFICATIONS");
        return r == PackageManager.PERMISSION_GRANTED ? "granted" : "denied";
    }

    public static String requestPermission(MainActivity activity) {
        if (Build.VERSION.SDK_INT < 33) return "granted";
        if ("granted".equals(checkPermission(activity))) return "granted";
        ActivityCompat.requestPermissions(
                activity,
                new String[]{"android.permission.POST_NOTIFICATIONS"},
                PERMISSION_REQUEST);
        return "asking";
    }

    public static void scheduleAll(Context ctx, String json) throws Exception {
        cancelScheduledAlarms(ctx);
        JSONObject root = new JSONObject(json);
        JSONArray items = root.optJSONArray("items");
        if (items == null) items = new JSONArray();
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_ITEMS, items.toString())
                .apply();
        long now = System.currentTimeMillis();
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.getJSONObject(i);
            String id = it.optString("id", "item-" + i);
            String title = it.optString("title", "宝宝提醒");
            String body = it.optString("body", "");
            long atMs = it.optLong("at", 0) * 1000L;
            if (atMs <= now + 3000L) continue;
            scheduleOne(ctx, id, title, body, atMs);
        }
    }

    /** Re-arm alarms from the last saved JSON (BOOT_COMPLETED / app update). */
    public static void restore(Context ctx) {
        String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ITEMS, "[]");
        try {
            JSONObject wrap = new JSONObject();
            wrap.put("items", new JSONArray(raw));
            scheduleAll(ctx, wrap.toString());
        } catch (Exception e) {
            Log.e(TAG, "restore failed", e);
        }
    }

    public static void cancelAll(Context ctx) {
        cancelScheduledAlarms(ctx);
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_ITEMS, "[]")
                .apply();
    }

    private static void cancelScheduledAlarms(Context ctx) {
        String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_ITEMS, "[]");
        try {
            JSONArray items = new JSONArray(raw);
            for (int i = 0; i < items.length(); i++) {
                cancelOne(ctx, items.getJSONObject(i).optString("id"));
            }
        } catch (Exception ignored) {
        }
    }

    static void scheduleOne(Context ctx, String id, String title, String body, long atMs) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        PendingIntent pi = pending(ctx, id, title, body);
        try {
            if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                return;
            }
            if (Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
        } catch (SecurityException e) {
            Log.w(TAG, "exact alarm denied, falling back", e);
            if (Build.VERSION.SDK_INT >= 23) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
        }
    }

    static void cancelOne(Context ctx, String id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pending(ctx, id, "", ""));
    }

    static PendingIntent pending(Context ctx, String id, String title, String body) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        i.setAction("com.babylife.record.REMIND");
        i.putExtra("id", id);
        i.putExtra("title", title);
        i.putExtra("body", body);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(ctx, id.hashCode(), i, flags);
    }
}

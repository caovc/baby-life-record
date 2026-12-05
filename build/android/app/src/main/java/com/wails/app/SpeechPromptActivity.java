package com.wails.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;

/**
 * Opens the system voice UI from a standard-launch activity.
 *
 * <p>MainActivity is singleTask. startActivityForResult from that host often
 * comes back RESULT_CANCELED as soon as the recognizer activity starts, which
 * on iQOO looks like "已取消语音输入" before the person can speak. This
 * trampoline is launchMode=standard, so the result is delivered here.
 */
public class SpeechPromptActivity extends Activity {
    /** Recognizer activity is not installed. Not a user cancel. */
    static final int RESULT_NOT_FOUND = RESULT_FIRST_USER + 7;

    interface Callback {
        void onSpeechPromptResult(int resultCode, Intent data);
    }

    private static final String EXTRA_RECOGNIZE = "recognize";
    private static final int REQUEST_RECOGNIZE = 1;

    private static Callback callback;
    private boolean started;
    private boolean delivered;

    static void open(Activity host, Intent recognize, Callback resultCallback) {
        callback = resultCallback;
        Intent trampoline = new Intent(host, SpeechPromptActivity.class);
        trampoline.putExtra(EXTRA_RECOGNIZE, recognize);
        host.startActivity(trampoline);
    }

    static void clearCallback() {
        callback = null;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (savedInstanceState != null) {
            started = savedInstanceState.getBoolean("started");
        }
        if (started) return;
        Intent recognize = recognizeIntent();
        if (recognize == null) {
            deliver(RESULT_CANCELED, null);
            return;
        }
        started = true;
        try {
            startActivityForResult(recognize, REQUEST_RECOGNIZE);
        } catch (ActivityNotFoundException e) {
            deliver(RESULT_NOT_FOUND, null);
        } catch (Exception e) {
            deliver(RESULT_CANCELED, null);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        outState.putBoolean("started", started);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQUEST_RECOGNIZE) return;
        deliver(resultCode, data);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        if (isFinishing() && !delivered) deliver(RESULT_CANCELED, null);
    }

    private void deliver(int resultCode, Intent data) {
        if (delivered) return;
        delivered = true;
        Callback current = callback;
        callback = null;
        if (current != null) current.onSpeechPromptResult(resultCode, data);
        if (!isFinishing()) finish();
    }

    private Intent recognizeIntent() {
        Intent host = getIntent();
        if (host == null) return null;
        if (Build.VERSION.SDK_INT >= 33) {
            return host.getParcelableExtra(EXTRA_RECOGNIZE, Intent.class);
        }
        return host.getParcelableExtra(EXTRA_RECOGNIZE);
    }
}

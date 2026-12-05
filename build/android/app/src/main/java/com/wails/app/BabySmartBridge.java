package com.wails.app;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * On-device speech (system SpeechRecognizer / RecognizerIntent UI) and Chinese OCR (ML Kit).
 * Parsing stays in the WebView; this bridge never uploads record text.
 *
 * Domestic OEM phones (vivo/iQOO, Xiaomi, Huawei/Honor, OPPO/OnePlus/Realme) often
 * leave SpeechRecognizer.isRecognitionAvailable() false even when a vendor engine
 * exists. We never hard-reject on that flag alone: try Settings.Secure
 * voice_recognition_service / queryIntentServices / known OEM components, then
 * ACTION_RECOGNIZE_SPEECH. Copy must not lead with "没有语音识别服务" while a path
 * may still work.
 *
 * startListening() returning is not success. A short silence timeout on every
 * Android phone destroys that recognizer and opens the system voice UI.
 * Domestic OEMs (vivo/iQOO, Xiaomi/Redmi/POCO, Huawei/Honor, OPPO/OnePlus/realme,
 * Meizu) also skip a fake or missing in-app engine. No vendor RecognitionService
 * class is hardcoded, and FakeRecognitionService is skipped rather than bound.
 */
public class BabySmartBridge {
    static final int MIC_PERMISSION_REQUEST = 7101;
    static final int SPEECH_UI_REQUEST = 7102;

    private final MainActivity activity;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private Runnable silenceWatch;
    private int speechGeneration = 0;
    private boolean speechProgress = false;
    private boolean domesticOem = false;
    private boolean listening = false;
    private boolean speechUiPending = false;
    private long speechUiStartedAt = 0L;
    private boolean suppressUiFallback = false;
    /** Terminal error or final already delivered; do not also arm a silence fallback. */
    private boolean speechSettled = false;
    /** True while cancel/destroy is running, so that onError is not a user-visible failure. */
    private boolean destroyingRecognizer = false;

    public BabySmartBridge(MainActivity activity) {
        this.activity = activity;
    }

    private static final String TAG = "BabySmartBridge";

    /**
     * Packages known to ship RecognitionService / voice-input UI on CN OEMs.
     * Only verified names; used for Manifest package visibility + optional
     * ComponentName attempts (service class still comes from Settings / query).
     */
    private static final String[] OEM_SPEECH_PACKAGES = new String[]{
            "com.google.android.googlequicksearchbox",
            "com.iflytek.speechsuite",
            "com.iflytek.speechcloud",
            "com.vivo.agent",
            "com.vivo.assistant",
            "com.xiaomi.mibrain.speech",
            "com.miui.voiceassist",
            "com.coloros.speechassist",
            "com.coloros.speechassist.engine",
            "com.heytap.speechassist",
            "com.huawei.vassistant"
    };

    /** Documented Xiaomi ASR service (HyperOS / MIUI). */
    private static final ComponentName XIAOMI_ASR =
            new ComponentName("com.xiaomi.mibrain.speech", "com.xiaomi.mibrain.speech.asr.AsrService");

    /** Documented Google recognizer (when GMS / Google app present). */
    private static final ComponentName GOOGLE_ASR =
            new ComponentName(
                    "com.google.android.googlequicksearchbox",
                    "com.google.android.voicesearch.serviceapi.GoogleRecognitionService");

    private boolean hasRecognitionService() {
        try {
            return SpeechRecognizer.isRecognitionAvailable(activity);
        } catch (Exception e) {
            return false;
        }
    }

    /** Supplement isRecognitionAvailable with an explicit RecognitionService query. */
    private boolean hasRecognitionServiceQuery() {
        try {
            Intent intent = RecognitionServiceIntent();
            PackageManager pm = activity.getPackageManager();
            List<ResolveInfo> list;
            if (Build.VERSION.SDK_INT >= 33) {
                list = pm.queryIntentServices(intent, PackageManager.ResolveInfoFlags.of(0));
            } else {
                list = pm.queryIntentServices(intent, 0);
            }
            return list != null && !list.isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    private static Intent RecognitionServiceIntent() {
        return new Intent("android.speech.RecognitionService");
    }

    /** True when some activity can handle the system voice-input intent. */
    private boolean canHandleRecognizeSpeechIntent() {
        try {
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            PackageManager pm = activity.getPackageManager();
            List<ResolveInfo> list;
            if (Build.VERSION.SDK_INT >= 33) {
                list = pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0));
            } else {
                list = pm.queryIntentActivities(intent, 0);
            }
            return list != null && !list.isEmpty();
        } catch (Exception e) {
            return false;
        }
    }

    private boolean packageInstalled(String pkg) {
        try {
            activity.getPackageManager().getPackageInfo(pkg, 0);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Parse Settings.Secure.voice_recognition_service into a ComponentName. */
    private ComponentName secureVoiceRecognitionComponent() {
        try {
            String raw = Settings.Secure.getString(
                    activity.getContentResolver(), "voice_recognition_service");
            if (raw == null || raw.trim().isEmpty()) return null;
            ComponentName cn = ComponentName.unflattenFromString(raw.trim());
            if (cn == null) return null;
            // Huawei/Honor often expose FakeRecognitionService that third-party apps cannot bind.
            if (cn.getClassName() != null && cn.getClassName().contains("FakeRecognitionService")) {
                Log.i(TAG, "skip secure FakeRecognitionService: " + raw);
                return null;
            }
            return cn;
        } catch (Exception e) {
            return null;
        }
    }

    /** Collect candidate RecognitionService components (OEM-aware, no invented APIs). */
    private List<ComponentName> candidateRecognitionComponents() {
        List<ComponentName> out = new ArrayList<>();
        java.util.LinkedHashSet<String> seen = new java.util.LinkedHashSet<>();
        ComponentName secure = secureVoiceRecognitionComponent();
        if (secure != null) {
            String key = secure.flattenToString();
            if (seen.add(key)) out.add(secure);
        }
        try {
            Intent intent = RecognitionServiceIntent();
            PackageManager pm = activity.getPackageManager();
            List<ResolveInfo> list;
            if (Build.VERSION.SDK_INT >= 33) {
                list = pm.queryIntentServices(intent, PackageManager.ResolveInfoFlags.of(0));
            } else {
                list = pm.queryIntentServices(intent, 0);
            }
            if (list != null) {
                for (ResolveInfo ri : list) {
                    if (ri == null || ri.serviceInfo == null) continue;
                    String pkg = ri.serviceInfo.packageName;
                    String name = ri.serviceInfo.name;
                    if (pkg == null || name == null) continue;
                    if (name.contains("FakeRecognitionService")) continue;
                    ComponentName cn = new ComponentName(pkg, name);
                    if (seen.add(cn.flattenToString())) out.add(cn);
                }
            }
        } catch (Exception ignored) {}
        // Documented components when their packages are installed.
        if (packageInstalled(XIAOMI_ASR.getPackageName()) && seen.add(XIAOMI_ASR.flattenToString())) {
            out.add(XIAOMI_ASR);
        }
        if (packageInstalled(GOOGLE_ASR.getPackageName()) && seen.add(GOOGLE_ASR.flattenToString())) {
            out.add(GOOGLE_ASR);
        }
        return out;
    }

    @JavascriptInterface
    public String capabilities() {
        JSONObject o = new JSONObject();
        try {
            boolean service = hasRecognitionService() || hasRecognitionServiceQuery();
            boolean intentUi = canHandleRecognizeSpeechIntent();
            ComponentName secure = secureVoiceRecognitionComponent();
            boolean oemHint = secure != null;
            if (!oemHint) {
                for (String pkg : OEM_SPEECH_PACKAGES) {
                    if (packageInstalled(pkg)) { oemHint = true; break; }
                }
            }
            // Always tryable on Android: empty queries must not hard-block the UI.
            boolean speech = true;
            o.put("speech", speech);
            o.put("ocr", true);
            o.put("offlineParse", true);
            o.put("speechOnDevice", false);
            o.put("platform", "android");
            o.put("tryDirect", !(service || intentUi));
            // How speech will likely start: inapp | system_ui | try_direct
            if (service) o.put("speechMode", "inapp");
            else if (intentUi) o.put("speechMode", "system_ui");
            else o.put("speechMode", "try_direct"); // OEM packages may still work despite empty queries
            o.put("oemSpeechHint", oemHint);
        } catch (Exception ignored) {}
        return o.toString();
    }

    @JavascriptInterface
    public String requestMic() {
        JSONObject o = new JSONObject();
        try {
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO)
                    == PackageManager.PERMISSION_GRANTED) {
                o.put("ok", true);
                return o.toString();
            }
            if (Build.VERSION.SDK_INT >= 23) {
                activity.runOnUiThread(() -> activity.requestPermissions(
                        new String[]{Manifest.permission.RECORD_AUDIO}, MIC_PERMISSION_REQUEST));
                o.put("ok", false);
                o.put("pending", true);
                o.put("message", "正在申请麦克风权限。拒绝后将无法语音记录，请到系统设置里允许。");
                return o.toString();
            }
            o.put("ok", false);
            o.put("message", "没有麦克风权限。请在系统设置里允许，才能用语音记录。");
        } catch (Exception e) {
            try { o.put("ok", false); o.put("message", e.getMessage()); } catch (Exception ignored) {}
        }
        return o.toString();
    }

    @JavascriptInterface
    public String startSpeech() {
        JSONObject o = new JSONObject();
        try {
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                o.put("ok", false);
                o.put("message", "没有麦克风权限。请在系统设置里允许，才能用语音记录。");
                emit("denied", "", "没有麦克风权限。请在系统设置里允许，才能用语音记录。");
                return o.toString();
            }
            // Never hard-reject on empty PackageManager queries. Try in-app, then system UI.
            activity.runOnUiThread(this::startSpeechAttemptOnMain);
            o.put("ok", true);
            o.put("mode", "attempt");
        } catch (Exception e) {
            try { o.put("ok", false); o.put("message", e.getMessage()); } catch (Exception ignored) {}
        }
        return o.toString();
    }

    @JavascriptInterface
    public String stopSpeech() {
        activity.runOnUiThread(this::stopOnMain);
        return "{\"ok\":true}";
    }

    @JavascriptInterface
    public String ocrBase64(String b64) {
        JSONObject o = new JSONObject();
        try {
            if (b64 == null) b64 = "";
            int comma = b64.indexOf("base64,");
            if (comma >= 0) b64 = b64.substring(comma + 7);
            byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            Bitmap bmp = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (bmp == null) {
                o.put("ok", false);
                o.put("message", "无法读取这张图片，请换一张或手动粘贴文字。");
                return o.toString();
            }
            o.put("async", true);
            o.put("ok", true);
            runOcr(bmp);
        } catch (Exception e) {
            try {
                o.put("ok", false);
                o.put("message", "识别失败：" + (e.getMessage() != null ? e.getMessage() : "请手动粘贴文字"));
            } catch (Exception ignored) {}
        }
        return o.toString();
    }

    void onMicPermission(boolean granted) {
        if (!granted) {
            emit("denied", "", "没有麦克风权限。请在系统设置里允许，才能用语音记录。语音记录本身不会把内容送到我们的云端。");
        }
    }

    /** Called from MainActivity.onActivityResult for SPEECH_UI_REQUEST. */
    void onSpeechUiResult(int resultCode, Intent data) {
        speechUiPending = false;
        listening = false;
        speechGeneration++;
        cancelSilenceWatch();
        long elapsed = speechUiStartedAt > 0 ? SystemClock.elapsedRealtime() - speechUiStartedAt : -1L;
        speechUiStartedAt = 0L;
        if (resultCode == SpeechPromptActivity.RESULT_NOT_FOUND) {
            speechSettled = true;
            emit("error", "", "本机没有可用的系统语音接口。请到系统设置里启用语音识别 / 语音输入，或改用粘贴、截图。");
            return;
        }
        boolean ok = resultCode == android.app.Activity.RESULT_OK && data != null;
        String text = ok ? textFromIntent(data) : "";
        SpeechFallbackPolicy.Emitted ev = SpeechFallbackPolicy.fromSystemUiResult(ok, text, elapsed);
        emit(ev.type, ev.text, ev.message);
    }

    /** Try OEM/in-app SpeechRecognizer first, then system voice-input UI. */
    private void startSpeechAttemptOnMain() {
        stopOnMain();
        speechGeneration++;
        suppressUiFallback = false;
        speechProgress = false;
        speechSettled = false;
        domesticOem = SpeechFallbackPolicy.isDomesticOem(Build.MANUFACTURER, Build.BRAND);
        if (tryStartInAppRecognizer()) {
            // startListening() returned is not success. Arm the silence timeout
            // unless the engine already answered, the user stopped, or the system UI is opening.
            if (!speechUiPending && !speechProgress && !speechSettled && !suppressUiFallback) {
                armSilenceWatch(speechGeneration);
            }
            return;
        }
        openSystemUiFromAttempt();
    }

    private boolean tryStartInAppRecognizer() {
        List<ComponentName> candidates = candidateRecognitionComponents();
        if (SpeechFallbackPolicy.preferSystemUiWithoutInApp(domesticOem, candidates.size())) {
            Log.i(TAG, "domestic OEM has no real RecognitionService; opening system voice UI");
            return false;
        }
        // Default recognizer last. On a domestic OEM this is skipped when nothing real
        // is advertised, because that bind is often FakeRecognitionService and then stays silent.
        candidates.add(null);
        for (ComponentName cn : candidates) {
            if (speechUiPending || suppressUiFallback) return true;
            if (cn != null && SpeechFallbackPolicy.isFakeRecognitionService(cn.getClassName())) {
                Log.i(TAG, "skip FakeRecognitionService " + cn.flattenToShortString());
                continue;
            }
            speechGeneration++;
            final int generation = speechGeneration;
            try {
                stopRecognizerOnly();
                if (cn != null) {
                    recognizer = SpeechRecognizer.createSpeechRecognizer(activity, cn);
                    Log.i(TAG, "createSpeechRecognizer component=" + cn.flattenToShortString());
                } else {
                    recognizer = SpeechRecognizer.createSpeechRecognizer(activity);
                    Log.i(TAG, "createSpeechRecognizer default");
                }
                if (recognizer == null) continue;
                recognizer.setRecognitionListener(recognitionListener(generation));
                listening = true;
                recognizer.startListening(buildRecognizeIntent());
                // Returned from startListening is not finished success. The caller
                // arms a silence timeout unless a callback already settled the session.
                return true;
            } catch (SecurityException se) {
                Log.w(TAG, "bind denied for " + cn, se);
                if (speechUiPending) return true;
                stopRecognizerOnly();
            } catch (Exception e) {
                Log.w(TAG, "create/start failed for " + cn, e);
                if (speechUiPending) return true;
                stopRecognizerOnly();
            }
        }
        return false;
    }

    private RecognitionListener recognitionListener(final int generation) {
        return new RecognitionListener() {
            private boolean live() {
                return generation == speechGeneration && !destroyingRecognizer;
            }

            @Override public void onReadyForSpeech(Bundle params) {
                if (!live()) return;
                speechProgress = true;
                cancelSilenceWatch();
            }
            @Override public void onBeginningOfSpeech() {}
            @Override public void onRmsChanged(float rmsdB) {}
            @Override public void onBufferReceived(byte[] buffer) {}
            @Override public void onEndOfSpeech() {}
            @Override public void onError(int error) {
                if (!live()) return;
                listening = false;
                SpeechFallbackPolicy.Action action = SpeechFallbackPolicy.onRecognizerError(
                        error,
                        domesticOem,
                        speechProgress,
                        hasRecognitionService(),
                        suppressUiFallback,
                        speechUiPending);
                if (action == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI) {
                    Log.i(TAG, "in-app recognizer error " + error + " -> system voice UI");
                    openSystemUiFromFallback(generation);
                    return;
                }
                if (action == SpeechFallbackPolicy.Action.REPORT_ERROR) {
                    speechSettled = true;
                    cancelSilenceWatch();
                    emit("error", "", SpeechFallbackPolicy.speechError(error));
                }
            }
            @Override public void onResults(Bundle results) {
                if (!live()) return;
                speechProgress = true;
                speechSettled = true;
                cancelSilenceWatch();
                listening = false;
                SpeechFallbackPolicy.Emitted ev = SpeechFallbackPolicy.fromRecognizedText(
                        true, textFromBundle(results));
                emit(ev.type, ev.text, ev.message);
            }
            @Override public void onPartialResults(Bundle partialResults) {
                if (!live()) return;
                String text = textFromBundle(partialResults);
                if (text.isEmpty()) return;
                speechProgress = true;
                cancelSilenceWatch();
                emit("partial", text, "");
            }
            @Override public void onEvent(int eventType, Bundle params) {}
        };
    }

    private void armSilenceWatch(final int generation) {
        cancelSilenceWatch();
        Log.i(TAG, "in-app listening; system UI if silent for " + SpeechFallbackPolicy.SILENCE_TIMEOUT_MS + "ms");
        silenceWatch = () -> {
            boolean superseded = generation != speechGeneration || speechUiPending;
            SpeechFallbackPolicy.Action action = SpeechFallbackPolicy.onSilence(
                    speechProgress, suppressUiFallback, superseded);
            if (action != SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI) return;
            Log.i(TAG, "in-app recognizer silent; opening system voice UI");
            openSystemUiFromFallback(generation);
        };
        mainHandler.postDelayed(silenceWatch, SpeechFallbackPolicy.SILENCE_TIMEOUT_MS);
    }

    private void openSystemUiFromAttempt() {
        if (suppressUiFallback || speechUiPending) return;
        speechUiPending = true;
        emit("notice", "", SpeechFallbackPolicy.FALLBACK_NOTICE);
        launchSystemVoiceUi();
    }

    /** Silence timeout, or an immediate error on a domestic OEM. */
    private void openSystemUiFromFallback(int generation) {
        if (generation != speechGeneration) return;
        if (suppressUiFallback || speechUiPending) return;
        speechUiPending = true;
        speechGeneration++;
        cancelSilenceWatch();
        stopRecognizerOnly();
        emit("notice", "", SpeechFallbackPolicy.FALLBACK_NOTICE);
        launchSystemVoiceUi();
    }

    private void launchSystemVoiceUi() {
        // Set before destroy so a recognizer onError cannot start a second UI.
        speechUiPending = true;
        stopRecognizerOnly();
        try {
            Intent intent = buildRecognizeIntent();
            // Some OEMs require EXTRA_PROMPT for the UI path.
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请说出要记录的内容");
            // Prefer an installed OEM speech package when the generic resolve is empty.
            if (intent.resolveActivity(activity.getPackageManager()) == null) {
                for (String pkg : OEM_SPEECH_PACKAGES) {
                    if (!packageInstalled(pkg)) continue;
                    Intent pkgIntent = buildRecognizeIntent();
                    pkgIntent.setPackage(pkg);
                    pkgIntent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请说出要记录的内容");
                    if (pkgIntent.resolveActivity(activity.getPackageManager()) != null) {
                        intent = pkgIntent;
                        break;
                    }
                }
            }
            listening = true;
            speechUiStartedAt = SystemClock.elapsedRealtime();
            // Not MainActivity: it is singleTask, and that host cancels the
            // recognizer result before the iQOO voice screen can stay open.
            SpeechPromptActivity.open(activity, intent, this::onSpeechUiResult);
        } catch (ActivityNotFoundException e) {
            speechUiPending = false;
            listening = false;
            speechSettled = true;
            emit("error", "", "本机没有可用的系统语音接口。请到系统设置里启用语音识别 / 语音输入，或改用粘贴、截图。");
        } catch (Exception e) {
            speechUiPending = false;
            listening = false;
            speechSettled = true;
            emit("error", "", "无法打开系统语音输入："
                    + (e.getMessage() != null ? e.getMessage() : "请到系统设置启用语音识别，或改用粘贴、截图"));
        }
    }

    private Intent buildRecognizeIntent() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.SIMPLIFIED_CHINESE.toLanguageTag());
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.getPackageName());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        return intent;
    }

    private void cancelSilenceWatch() {
        if (silenceWatch != null) {
            mainHandler.removeCallbacks(silenceWatch);
            silenceWatch = null;
        }
    }

    private void stopRecognizerOnly() {
        SpeechRecognizer current = recognizer;
        recognizer = null;
        if (current == null) return;
        destroyingRecognizer = true;
        try {
            try { current.stopListening(); } catch (Exception ignored) {}
            try { current.cancel(); } catch (Exception ignored) {}
            try { current.destroy(); } catch (Exception ignored) {}
        } finally {
            destroyingRecognizer = false;
        }
    }

    private void stopOnMain() {
        suppressUiFallback = true;
        speechGeneration++;
        speechProgress = false;
        cancelSilenceWatch();
        listening = false;
        speechUiPending = false;
        stopRecognizerOnly();
    }

    private void runOcr(Bitmap bmp) {
        try {
            com.google.mlkit.vision.common.InputImage image =
                    com.google.mlkit.vision.common.InputImage.fromBitmap(bmp, 0);
            com.google.mlkit.vision.text.TextRecognizer recognizer =
                    com.google.mlkit.vision.text.TextRecognition.getClient(
                            new com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions.Builder().build());
            recognizer.process(image)
                    .addOnSuccessListener(result -> {
                        String text = result.getText() == null ? "" : result.getText().trim();
                        if (text.isEmpty()) emit("ocr", "", "没有识别到文字，可以改一下或手动粘贴。");
                        else emit("ocr", text, "");
                    })
                    .addOnFailureListener(e -> emit("ocr", "", "识别失败，请手动粘贴文字。部分系统可能尚未下载离线中文模型。"))
                    .addOnCompleteListener(t -> recognizer.close());
        } catch (Exception e) {
            emit("ocr", "", "识别不可用，请手动粘贴文字。");
        }
    }

    void emit(String type, String text, String message) {
        try {
            JSONObject o = new JSONObject();
            o.put("type", type);
            o.put("text", text == null ? "" : text);
            o.put("message", message == null ? "" : message);
            final String js = "window.dispatchEvent(new CustomEvent('baby-smart',{detail:" + o.toString() + "}))";
            activity.evalJs(js);
        } catch (Exception ignored) {}
    }

    private static String textFromBundle(Bundle results) {
        if (results == null) return "";
        return SpeechFallbackPolicy.chooseInAppResult(new SpeechFallbackPolicy.TextExtras() {
            @Override public List<String> getStringList(String key) {
                try { return results.getStringArrayList(key); } catch (Exception e) { return null; }
            }
            @Override public String[] getStringArray(String key) {
                try { return results.getStringArray(key); } catch (Exception e) { return null; }
            }
            @Override public String getString(String key) {
                try { return results.getString(key); } catch (Exception e) { return null; }
            }
        });
    }

    private static String textFromIntent(Intent data) {
        if (data == null) return "";
        return SpeechFallbackPolicy.chooseActivityResult(new SpeechFallbackPolicy.TextExtras() {
            @Override public List<String> getStringList(String key) {
                try { return data.getStringArrayListExtra(key); } catch (Exception e) { return null; }
            }
            @Override public String[] getStringArray(String key) {
                try { return data.getStringArrayExtra(key); } catch (Exception e) { return null; }
            }
            @Override public String getString(String key) {
                try { return data.getStringExtra(key); } catch (Exception e) { return null; }
            }
        });
    }

    void release() {
        SpeechPromptActivity.clearCallback();
        activity.runOnUiThread(this::stopOnMain);
    }
}

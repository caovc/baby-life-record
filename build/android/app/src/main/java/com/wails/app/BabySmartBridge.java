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
 */
public class BabySmartBridge {
    static final int MIC_PERMISSION_REQUEST = 7101;
    static final int SPEECH_UI_REQUEST = 7102;

    private final MainActivity activity;
    private SpeechRecognizer recognizer;
    private boolean listening = false;
    private boolean speechUiPending = false;
    private boolean suppressUiFallback = false;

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
        if (resultCode != android.app.Activity.RESULT_OK || data == null) {
            emit("error", "", "已取消语音输入。可以说完后再试，或改用粘贴。");
            return;
        }
        ArrayList<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        String text = "";
        if (results != null && !results.isEmpty() && results.get(0) != null) {
            text = results.get(0).trim();
        }
        if (text.isEmpty()) {
            emit("error", "", "没有听清，请再试一次或改用粘贴。");
        } else {
            emit("final", text, "");
        }
    }

    /** Try OEM/in-app SpeechRecognizer first, then system voice-input UI. */
    private void startSpeechAttemptOnMain() {
        stopOnMain();
        suppressUiFallback = false;
        if (tryStartInAppRecognizer()) return;
        emit("notice", "", "即将打开系统语音输入。");
        startSystemUiOnMain();
    }

    private boolean tryStartInAppRecognizer() {
        List<ComponentName> candidates = candidateRecognitionComponents();
        // Also try the default recognizer (even when isRecognitionAvailable is false).
        candidates.add(null);
        for (ComponentName cn : candidates) {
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
                recognizer.setRecognitionListener(new RecognitionListener() {
                    @Override public void onReadyForSpeech(Bundle params) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float rmsdB) {}
                    @Override public void onBufferReceived(byte[] buffer) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onError(int error) {
                        listening = false;
                        if (suppressUiFallback) return;
                        if (shouldFallbackToUi(error)) {
                            emit("notice", "", "即将打开系统语音输入。");
                            startSystemUiOnMain();
                            return;
                        }
                        emit("error", "", speechError(error));
                    }
                    @Override public void onResults(Bundle results) {
                        listening = false;
                        String text = firstResult(results);
                        emit("final", text, text.isEmpty() ? "没有听清，请再试一次或改用粘贴" : "");
                    }
                    @Override public void onPartialResults(Bundle partialResults) {
                        String text = firstResult(partialResults);
                        if (!text.isEmpty()) emit("partial", text, "");
                    }
                    @Override public void onEvent(int eventType, Bundle params) {}
                });
                Intent intent = buildRecognizeIntent();
                listening = true;
                recognizer.startListening(intent);
                return true;
            } catch (SecurityException se) {
                Log.w(TAG, "bind denied for " + cn, se);
                stopRecognizerOnly();
            } catch (Exception e) {
                Log.w(TAG, "create/start failed for " + cn, e);
                stopRecognizerOnly();
            }
        }
        return false;
    }

    private void startSystemUiOnMain() {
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
            speechUiPending = true;
            listening = true;
            activity.startActivityForResult(intent, SPEECH_UI_REQUEST);
        } catch (ActivityNotFoundException e) {
            speechUiPending = false;
            listening = false;
            emit("error", "", "本机没有可用的系统语音接口。请到系统设置里启用语音识别 / 语音输入，或改用粘贴、截图。");
        } catch (Exception e) {
            speechUiPending = false;
            listening = false;
            emit("error", "", "无法打开系统语音输入："
                    + (e.getMessage() != null ? e.getMessage() : "请到系统设置启用语音识别，或改用粘贴、截图"));
        }
    }

    private Intent buildRecognizeIntent() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.SIMPLIFIED_CHINESE.toString());
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        return intent;
    }

    private boolean shouldFallbackToUi(int error) {
        // Fall back when the in-app recognizer itself looks broken / unbound.
        // User/network issues (timeout, no match, network) keep their own messages.
        // ERROR_CLIENT on cancel/stop is common — only treat as broken when no
        // standard RecognitionService was advertised (typical CN OEM case).
        if (error == SpeechRecognizer.ERROR_AUDIO || error == SpeechRecognizer.ERROR_SERVER) {
            return true;
        }
        if (error == SpeechRecognizer.ERROR_CLIENT && !hasRecognitionService()) {
            return true;
        }
        return false;
    }

    private void stopRecognizerOnly() {
        if (recognizer != null) {
            try { recognizer.stopListening(); } catch (Exception ignored) {}
            try { recognizer.cancel(); } catch (Exception ignored) {}
            try { recognizer.destroy(); } catch (Exception ignored) {}
            recognizer = null;
        }
    }

    private void stopOnMain() {
        suppressUiFallback = true;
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

    private static String firstResult(Bundle results) {
        if (results == null) return "";
        ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        if (list == null || list.isEmpty() || list.get(0) == null) return "";
        return list.get(0).trim();
    }

    private static String speechError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO: return "麦克风不可用，请检查权限或改用粘贴。";
            case SpeechRecognizer.ERROR_CLIENT: return "语音识别被中断。";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "没有麦克风权限。请在系统设置里允许，才能用语音记录。";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "系统语音引擎可能需要网络。解析本身仍在本地完成，不会把记录送到我们的云端。也可以改用粘贴。";
            case SpeechRecognizer.ERROR_NO_MATCH: return "没有听清，请再试一次或改用粘贴。";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: return "语音识别正忙，请稍后再试。";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: return "没有听到说话，请再试一次。";
            case SpeechRecognizer.ERROR_SERVER: return "系统语音服务暂时不可用，请稍后再试或改用粘贴。";
            default: return "语音识别失败，请再试或改用粘贴。也可到系统设置里检查语音识别是否已启用。";
        }
    }

    void release() { activity.runOnUiThread(this::stopOnMain); }
}

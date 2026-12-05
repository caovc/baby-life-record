package com.wails.app;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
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
 * Domestic OEM phones often lack a registered RecognitionService (so
 * SpeechRecognizer.isRecognitionAvailable() is false) while still handling
 * ACTION_RECOGNIZE_SPEECH via the system voice-input UI. We treat either path
 * as speech=true and fall back to the UI when the in-app recognizer is absent.
 */
public class BabySmartBridge {
    static final int MIC_PERMISSION_REQUEST = 7101;
    static final int SPEECH_UI_REQUEST = 7102;

    private final MainActivity activity;
    private SpeechRecognizer recognizer;
    private boolean listening = false;
    private boolean speechUiPending = false;

    public BabySmartBridge(MainActivity activity) {
        this.activity = activity;
    }

    /** True when a RecognitionService is registered (in-app SpeechRecognizer path). */
    private boolean hasRecognitionService() {
        try {
            return SpeechRecognizer.isRecognitionAvailable(activity);
        } catch (Exception e) {
            return false;
        }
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

    private boolean speechUsable() {
        return hasRecognitionService() || canHandleRecognizeSpeechIntent();
    }

    @JavascriptInterface
    public String capabilities() {
        JSONObject o = new JSONObject();
        try {
            boolean service = hasRecognitionService();
            boolean intentUi = canHandleRecognizeSpeechIntent();
            o.put("speech", service || intentUi);
            o.put("ocr", true);
            o.put("offlineParse", true);
            o.put("speechOnDevice", false);
            o.put("platform", "android");
            // How speech will be started: inapp | system_ui | none
            if (service) o.put("speechMode", "inapp");
            else if (intentUi) o.put("speechMode", "system_ui");
            else o.put("speechMode", "none");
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
            boolean service = hasRecognitionService();
            boolean intentUi = canHandleRecognizeSpeechIntent();
            if (!service && !intentUi) {
                String msg = "未检测到可用的系统语音识别服务，也没有能处理语音输入的界面。"
                        + "请到系统设置里启用语音识别 / 语音输入，或改用粘贴、截图。";
                o.put("ok", false);
                o.put("message", msg);
                emit("error", "", msg);
                return o.toString();
            }
            final boolean useInApp = service;
            activity.runOnUiThread(() -> {
                if (useInApp) startOnMain();
                else startSystemUiOnMain();
            });
            o.put("ok", true);
            o.put("mode", useInApp ? "inapp" : "system_ui");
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

    private void startOnMain() {
        stopOnMain();
        try {
            // Prefer in-app recognizer when RecognitionService exists.
            // If createSpeechRecognizer fails, fall through to system UI.
            if (!hasRecognitionService()) {
                startSystemUiOnMain();
                return;
            }
            recognizer = SpeechRecognizer.createSpeechRecognizer(activity);
            if (recognizer == null) {
                startSystemUiOnMain();
                return;
            }
            recognizer.setRecognitionListener(new RecognitionListener() {
                @Override public void onReadyForSpeech(Bundle params) {}
                @Override public void onBeginningOfSpeech() {}
                @Override public void onRmsChanged(float rmsdB) {}
                @Override public void onBufferReceived(byte[] buffer) {}
                @Override public void onEndOfSpeech() {}
                @Override public void onError(int error) {
                    listening = false;
                    // If in-app path fails hard and system UI is available, offer one fallback attempt.
                    if (shouldFallbackToUi(error) && canHandleRecognizeSpeechIntent()) {
                        emit("notice", "", "应用内语音识别不可用，正在打开系统语音输入界面。");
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
        } catch (Exception e) {
            listening = false;
            if (canHandleRecognizeSpeechIntent()) {
                emit("notice", "", "应用内语音识别启动失败，正在打开系统语音输入界面。");
                startSystemUiOnMain();
            } else {
                emit("error", "", "无法启动语音识别：" + (e.getMessage() != null ? e.getMessage() : "请改用粘贴"));
            }
        }
    }

    private void startSystemUiOnMain() {
        stopRecognizerOnly();
        try {
            Intent intent = buildRecognizeIntent();
            // Some OEMs require EXTRA_PROMPT for the UI path.
            intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "请说出要记录的内容");
            speechUiPending = true;
            listening = true;
            activity.startActivityForResult(intent, SPEECH_UI_REQUEST);
        } catch (Exception e) {
            speechUiPending = false;
            listening = false;
            emit("error", "", "无法打开系统语音输入："
                    + (e.getMessage() != null ? e.getMessage() : "请到系统设置启用语音识别，或改用粘贴"));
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

    private static boolean shouldFallbackToUi(int error) {
        // Only fall back when the in-app recognizer itself looks broken.
        // User/network issues (timeout, no match, network) keep their own messages.
        // ERROR_CLIENT often fires on cancel/stop — do not treat as broken.
        return error == SpeechRecognizer.ERROR_AUDIO
                || error == SpeechRecognizer.ERROR_SERVER;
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

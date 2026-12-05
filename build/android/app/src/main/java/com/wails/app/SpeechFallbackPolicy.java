package com.wails.app;

import java.util.List;
import java.util.Locale;

/**
 * Pure decisions for Android speech input. No Android SDK types, so the
 * silence / fallback rules can be tested on a plain JVM.
 *
 * <p>A 2.5s silence fallback applies on every Android device. Domestic OEMs
 * (vivo/iQOO, Xiaomi/Redmi/POCO, Huawei/Honor, OPPO/OnePlus/realme, Meizu)
 * also skip a missing in-app engine and fall back when that engine errors
 * before it is ready. No vendor RecognitionService class is hardcoded:
 * public package lists name {@code com.vivo.agent} and {@code com.vivo.assistant}
 * only, and {@code FakeRecognitionService} is a known-bad bind target.
 */
public final class SpeechFallbackPolicy {
    public static final long SILENCE_TIMEOUT_MS = 2500L;

    /** {@code SpeechRecognizer.ERROR_*}. */
    public static final int ERROR_NETWORK_TIMEOUT = 1;
    public static final int ERROR_NETWORK = 2;
    public static final int ERROR_AUDIO = 3;
    public static final int ERROR_SERVER = 4;
    public static final int ERROR_CLIENT = 5;
    public static final int ERROR_SPEECH_TIMEOUT = 6;
    public static final int ERROR_NO_MATCH = 7;
    public static final int ERROR_RECOGNIZER_BUSY = 8;
    public static final int ERROR_INSUFFICIENT_PERMISSIONS = 9;

    /** {@code SpeechRecognizer.RESULTS_RECOGNITION}. */
    public static final String KEY_RESULTS_RECOGNITION = "results_recognition";
    /** {@code RecognizerIntent.EXTRA_RESULTS}. */
    public static final String KEY_EXTRA_RESULTS = "android.speech.extra.RESULTS";

    public static final String FALLBACK_NOTICE = "即将打开系统语音输入。";
    public static final String EMPTY_RESULT_MESSAGE = "没有听清，请再试一次或改用粘贴。";
    public static final String CANCELLED_MESSAGE = "已取消语音输入。可以说完后再试，或改用粘贴。";
    /** The system voice activity finished before a person could have dismissed it. */
    public static final String SYSTEM_UI_CLOSED_MESSAGE = "系统语音界面没有打开。请到系统设置里确认语音识别可用，或改用粘贴。";
    /** Faster than this is the framework closing the screen, not the person tapping 取消. */
    public static final long FAST_SYSTEM_UI_MS = 600L;

    public enum Action {
        /** Destroy the in-app recognizer and open ACTION_RECOGNIZE_SPEECH. */
        FALLBACK_SYSTEM_UI,
        /** Emit the Chinese speechError text. Do not open the system UI. */
        REPORT_ERROR,
        /** User stopped, or a fallback is already in flight. */
        IGNORE
    }

    public static final class Emitted {
        public final String type;
        public final String text;
        public final String message;

        public Emitted(String type, String text, String message) {
            this.type = type;
            this.text = text == null ? "" : text;
            this.message = message == null ? "" : message;
        }
    }

    /** Reads recognizer extras without android.os.Bundle or Intent. */
    public interface TextExtras {
        List<String> getStringList(String key);

        String[] getStringArray(String key);

        String getString(String key);
    }

    private SpeechFallbackPolicy() {}

    /**
     * Manufacturer or brand contains a domestic OEM token, case-insensitive:
     * vivo, iqoo, xiaomi, redmi, poco, huawei, honor, oppo, oneplus, realme, meizu.
     */
    public static boolean isDomesticOem(String manufacturer, String brand) {
        return containsDomesticOem(manufacturer) || containsDomesticOem(brand);
    }

    public static boolean isFakeRecognitionService(String className) {
        return className != null && className.contains("FakeRecognitionService");
    }

    /**
     * On a domestic OEM, do not bind the default recognizer when no real
     * RecognitionService is advertised. That default often attaches to
     * FakeRecognitionService, startListening returns, and no text arrives.
     */
    public static boolean preferSystemUiWithoutInApp(boolean domesticOem, int realRecognitionServiceCount) {
        return domesticOem && realRecognitionServiceCount <= 0;
    }

    /**
     * startListening() returning is not success. Silence means neither
     * onReadyForSpeech nor a partial/final arrived before the timeout.
     *
     * @param superseded generation changed, or the system UI is already opening
     */
    public static Action onSilence(boolean heardReadyOrResult, boolean userStopped, boolean superseded) {
        if (userStopped || superseded) return Action.IGNORE;
        if (heardReadyOrResult) return Action.IGNORE;
        return Action.FALLBACK_SYSTEM_UI;
    }

    /**
     * @param heardReadyOrResult onReadyForSpeech or a partial/final already happened
     * @param recognitionAvailable SpeechRecognizer.isRecognitionAvailable
     */
    public static Action onRecognizerError(
            int error,
            boolean domesticOem,
            boolean heardReadyOrResult,
            boolean recognitionAvailable,
            boolean userStopped,
            boolean systemUiAlreadyPending) {
        if (userStopped || systemUiAlreadyPending) return Action.IGNORE;
        // Mic denial stays a permission message on every brand.
        if (error == ERROR_INSUFFICIENT_PERMISSIONS) return Action.REPORT_ERROR;
        // Domestic engine bound and then failed before it was actually listening.
        if (domesticOem && !heardReadyOrResult) return Action.FALLBACK_SYSTEM_UI;
        if (error == ERROR_AUDIO || error == ERROR_SERVER) return Action.FALLBACK_SYSTEM_UI;
        if (error == ERROR_CLIENT && !recognitionAvailable) return Action.FALLBACK_SYSTEM_UI;
        return Action.REPORT_ERROR;
    }

    /** In-app onResults / onPartialResults: documented key, then the activity extra. */
    public static String chooseInAppResult(TextExtras extras) {
        return chooseFromExtras(extras, KEY_RESULTS_RECOGNITION, KEY_EXTRA_RESULTS);
    }

    /** ACTION_RECOGNIZE_SPEECH result: documented extra, then RESULTS_RECOGNITION. */
    public static String chooseActivityResult(TextExtras extras) {
        return chooseFromExtras(extras, KEY_EXTRA_RESULTS, KEY_RESULTS_RECOGNITION);
    }

    /**
     * Activity result or in-app final text. Empty recognition is a final
     * event whose message the page must show; it is not a blank success.
     * Cancel stays an error.
     */
    public static Emitted fromRecognizedText(boolean resultOk, String text) {
        if (!resultOk) return new Emitted("error", "", CANCELLED_MESSAGE);
        String trimmed = text == null ? "" : text.trim();
        if (trimmed.isEmpty()) return new Emitted("final", "", EMPTY_RESULT_MESSAGE);
        return new Emitted("final", trimmed, "");
    }

    /**
     * System voice UI result. A cancel that arrives before the screen could
     * have been shown is the OEM closing it (singleTask host, or a recognizer
     * activity that refuses the intent), not the person tapping 取消.
     */
    public static Emitted fromSystemUiResult(boolean resultOk, String text, long elapsedMs) {
        if (!resultOk && elapsedMs >= 0 && elapsedMs < FAST_SYSTEM_UI_MS) {
            return new Emitted("error", "", SYSTEM_UI_CLOSED_MESSAGE);
        }
        return fromRecognizedText(resultOk, text);
    }

    public static String speechError(int error) {
        switch (error) {
            case ERROR_AUDIO:
                return "麦克风不可用，请检查权限或改用粘贴。";
            case ERROR_CLIENT:
                return "语音识别被中断。";
            case ERROR_INSUFFICIENT_PERMISSIONS:
                return "没有麦克风权限。请在系统设置里允许，才能用语音记录。";
            case ERROR_NETWORK:
            case ERROR_NETWORK_TIMEOUT:
                return "系统语音引擎可能需要网络。解析本身仍在本地完成，不会把记录送到我们的云端。也可以改用粘贴。";
            case ERROR_NO_MATCH:
                return "没有听清，请再试一次或改用粘贴。";
            case ERROR_RECOGNIZER_BUSY:
                return "语音识别正忙，请稍后再试。";
            case ERROR_SPEECH_TIMEOUT:
                return "没有听到说话，请再试一次。";
            case ERROR_SERVER:
                return "系统语音服务暂时不可用，请稍后再试或改用粘贴。";
            default:
                return "语音识别失败，请再试或改用粘贴。也可到系统设置里检查语音识别是否已启用。";
        }
    }

    private static final String[] DOMESTIC_OEM_TOKENS = new String[] {
            "vivo", "iqoo", "xiaomi", "redmi", "poco",
            "huawei", "honor", "oppo", "oneplus", "realme", "meizu"
    };

    private static boolean containsDomesticOem(String value) {
        if (value == null || value.isEmpty()) return false;
        String lower = value.toLowerCase(Locale.ROOT);
        for (String token : DOMESTIC_OEM_TOKENS) {
            if (lower.contains(token)) return true;
        }
        return false;
    }

    private static String chooseFromExtras(TextExtras extras, String... keysInOrder) {
        if (extras == null || keysInOrder == null) return "";
        for (String key : keysInOrder) {
            if (key == null) continue;
            String fromList = firstText(extras.getStringList(key));
            if (!fromList.isEmpty()) return fromList;
            String fromArray = firstText(extras.getStringArray(key));
            if (!fromArray.isEmpty()) return fromArray;
            String single = extras.getString(key);
            if (single != null && !single.trim().isEmpty()) return single.trim();
        }
        return "";
    }

    static String firstText(List<String> values) {
        if (values == null) return "";
        for (String value : values) {
            if (value != null && !value.trim().isEmpty()) return value.trim();
        }
        return "";
    }

    static String firstText(String[] values) {
        if (values == null) return "";
        for (String value : values) {
            if (value != null && !value.trim().isEmpty()) return value.trim();
        }
        return "";
    }
}

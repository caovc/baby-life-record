package com.wails.app;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Focused harness for the iQOO voice-input decision. No Android SDK and no emulator.
 *
 * <pre>
 * javac -d /tmp/iqoo-speech-test \
 *   build/android/app/src/main/java/com/wails/app/SpeechFallbackPolicy.java \
 *   build/android/app/src/test/java/com/wails/app/SpeechFallbackPolicyTest.java
 * java -cp /tmp/iqoo-speech-test com.wails.app.SpeechFallbackPolicyTest
 * </pre>
 */
public final class SpeechFallbackPolicyTest {
    private static int failed;

    public static void main(String[] args) {
        silenceAfterStartListeningFallsBack();
        readyOrResultCancelsSilenceFallback();
        stopAndPendingUiDoNotDoubleStart();
        vivoImmediateErrorsPreferSystemUi();
        permissionDeniedStaysPermissionMessage();
        postReadyUserErrorsStayMessages();
        nonVivoKeepsNarrowFallback();
        vivoWithoutRealServiceSkipsInApp();
        fakeClassIsNotARealRecognizer();
        manufacturerDetection();
        inAppBundlePrefersResultsRecognition();
        activityResultReadsBothKeys();
        blankPrimaryFallsThrough();
        emptyFinalCarriesChineseMessage();
        cancelledIsAnError();
        if (failed > 0) {
            System.err.println(failed + " assertion(s) failed");
            System.exit(1);
        }
        System.out.println("SpeechFallbackPolicyTest passed");
    }

    private static void silenceAfterStartListeningFallsBack() {
        // startListening() returned, but nothing else arrived. That is not success.
        check(SpeechFallbackPolicy.SILENCE_TIMEOUT_MS == 2500L, "timeout is 2.5s");
        check(SpeechFallbackPolicy.onSilence(false, false, false)
                        == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI,
                "silent recognizer falls back");
        check(SpeechFallbackPolicy.FALLBACK_NOTICE.equals("即将打开系统语音输入。"),
                "fallback notice copy");
    }

    private static void readyOrResultCancelsSilenceFallback() {
        check(SpeechFallbackPolicy.onSilence(true, false, false)
                        == SpeechFallbackPolicy.Action.IGNORE,
                "onReady or partial/final keeps the in-app session");
    }

    private static void stopAndPendingUiDoNotDoubleStart() {
        check(SpeechFallbackPolicy.onSilence(false, true, false)
                        == SpeechFallbackPolicy.Action.IGNORE,
                "user stop suppresses silence fallback");
        check(SpeechFallbackPolicy.onSilence(false, false, true)
                        == SpeechFallbackPolicy.Action.IGNORE,
                "superseded session does not open a second UI");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_AUDIO,
                        true, false, false, true, false)
                        == SpeechFallbackPolicy.Action.IGNORE,
                "user stop suppresses error fallback");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_CLIENT,
                        true, false, true, false, true)
                        == SpeechFallbackPolicy.Action.IGNORE,
                "pending system UI suppresses a second fallback");
    }

    private static void vivoImmediateErrorsPreferSystemUi() {
        int[] immediate = new int[] {
                SpeechFallbackPolicy.ERROR_CLIENT,
                SpeechFallbackPolicy.ERROR_NO_MATCH,
                SpeechFallbackPolicy.ERROR_SPEECH_TIMEOUT,
                SpeechFallbackPolicy.ERROR_RECOGNIZER_BUSY,
                SpeechFallbackPolicy.ERROR_AUDIO,
                SpeechFallbackPolicy.ERROR_SERVER,
                SpeechFallbackPolicy.ERROR_NETWORK
        };
        for (int error : immediate) {
            check(SpeechFallbackPolicy.onRecognizerError(error, true, false, true, false, false)
                            == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI,
                    "vivo immediate error " + error + " falls back");
        }
    }

    private static void permissionDeniedStaysPermissionMessage() {
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_INSUFFICIENT_PERMISSIONS,
                        true, false, true, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "mic denial does not open the system UI");
        String message = SpeechFallbackPolicy.speechError(
                SpeechFallbackPolicy.ERROR_INSUFFICIENT_PERMISSIONS);
        check(message.contains("没有麦克风权限"), "permission copy: " + message);
        check(!message.contains("安装"), "permission copy must not tell the user to install an app");
    }

    private static void postReadyUserErrorsStayMessages() {
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_NO_MATCH,
                        true, true, true, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "vivo no-match after ready stays a message");
        check(SpeechFallbackPolicy.speechError(SpeechFallbackPolicy.ERROR_NO_MATCH)
                        .equals(SpeechFallbackPolicy.EMPTY_RESULT_MESSAGE),
                "no-match uses the existing Chinese line");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_SPEECH_TIMEOUT,
                        true, true, true, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "speech timeout after ready stays a message");
        check(SpeechFallbackPolicy.speechError(SpeechFallbackPolicy.ERROR_SPEECH_TIMEOUT)
                        .equals("没有听到说话，请再试一次。"),
                "speech timeout copy");
    }

    private static void nonVivoKeepsNarrowFallback() {
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_AUDIO, false, true, true, false, false)
                        == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI,
                "ERROR_AUDIO still falls back");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_SERVER, false, false, true, false, false)
                        == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI,
                "ERROR_SERVER still falls back");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_CLIENT, false, false, false, false, false)
                        == SpeechFallbackPolicy.Action.FALLBACK_SYSTEM_UI,
                "ERROR_CLIENT falls back only when no RecognitionService is advertised");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_CLIENT, false, false, true, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "ERROR_CLIENT with a real service stays a message off vivo");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_NO_MATCH, false, false, true, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "non-vivo no-match does not force the system UI");
        check(SpeechFallbackPolicy.onRecognizerError(
                        SpeechFallbackPolicy.ERROR_RECOGNIZER_BUSY, false, false, false, false, false)
                        == SpeechFallbackPolicy.Action.REPORT_ERROR,
                "busy stays a message off vivo");
    }

    private static void vivoWithoutRealServiceSkipsInApp() {
        check(SpeechFallbackPolicy.preferSystemUiWithoutInApp(true, 0),
                "iQOO with only a fake/empty service prefers the system UI");
        check(!SpeechFallbackPolicy.preferSystemUiWithoutInApp(true, 1),
                "a real advertised RecognitionService is still tried first");
        check(!SpeechFallbackPolicy.preferSystemUiWithoutInApp(false, 0),
                "non-vivo still tries the default recognizer");
    }

    private static void fakeClassIsNotARealRecognizer() {
        check(SpeechFallbackPolicy.isFakeRecognitionService(
                        "com.huawei.vassistant.ui.FakeRecognitionService"),
                "Huawei fake class");
        check(SpeechFallbackPolicy.isFakeRecognitionService(
                        "com.vivo.agent.FakeRecognitionService"),
                "vivo fake class");
        check(!SpeechFallbackPolicy.isFakeRecognitionService(
                        "com.xiaomi.mibrain.speech.asr.AsrService"),
                "Xiaomi AsrService is not fake");
        check(!SpeechFallbackPolicy.isFakeRecognitionService(null), "null class");
    }

    private static void manufacturerDetection() {
        check(SpeechFallbackPolicy.isVivoFamily("vivo", "vivo"), "vivo");
        check(SpeechFallbackPolicy.isVivoFamily("VIVO", "Vivo"), "case");
        check(SpeechFallbackPolicy.isVivoFamily("iQOO", "iQOO"), "iqoo manufacturer");
        check(SpeechFallbackPolicy.isVivoFamily("vivo", "iQOO"), "vivo brand iqoo");
        check(SpeechFallbackPolicy.isVivoFamily(null, "IQOO Neo"), "brand only");
        check(!SpeechFallbackPolicy.isVivoFamily("Xiaomi", "Redmi"), "xiaomi is not vivo");
        check(!SpeechFallbackPolicy.isVivoFamily(null, null), "null oem");
        check(!SpeechFallbackPolicy.isVivoFamily("", "BBK"), "bbk alone is not enough");
    }

    private static void inAppBundlePrefersResultsRecognition() {
        MapExtras extras = new MapExtras();
        extras.lists.put(SpeechFallbackPolicy.KEY_RESULTS_RECOGNITION,
                Collections.singletonList("喂了150毫升"));
        extras.lists.put(SpeechFallbackPolicy.KEY_EXTRA_RESULTS,
                Collections.singletonList("其他结果"));
        check(SpeechFallbackPolicy.chooseInAppResult(extras).equals("喂了150毫升"),
                "in-app prefers results_recognition");
    }

    private static void activityResultReadsBothKeys() {
        MapExtras onlyLegacy = new MapExtras();
        onlyLegacy.lists.put(SpeechFallbackPolicy.KEY_RESULTS_RECOGNITION,
                Collections.singletonList("宝宝睡了"));
        check(SpeechFallbackPolicy.chooseActivityResult(onlyLegacy).equals("宝宝睡了"),
                "activity result reads RESULTS_RECOGNITION when EXTRA_RESULTS is absent");

        MapExtras documented = new MapExtras();
        documented.lists.put(SpeechFallbackPolicy.KEY_EXTRA_RESULTS,
                Collections.singletonList("系统界面结果"));
        documented.lists.put(SpeechFallbackPolicy.KEY_RESULTS_RECOGNITION,
                Collections.singletonList("应用内结果"));
        check(SpeechFallbackPolicy.chooseActivityResult(documented).equals("系统界面结果"),
                "activity result prefers android.speech.extra.RESULTS");

        MapExtras asArray = new MapExtras();
        asArray.arrays.put(SpeechFallbackPolicy.KEY_EXTRA_RESULTS, new String[] {"数组结果"});
        check(SpeechFallbackPolicy.chooseActivityResult(asArray).equals("数组结果"),
                "string[] extra is accepted");

        MapExtras asString = new MapExtras();
        asString.singles.put(SpeechFallbackPolicy.KEY_EXTRA_RESULTS, "  单个字符串  ");
        check(SpeechFallbackPolicy.chooseActivityResult(asString).equals("单个字符串"),
                "single string extra is trimmed");
    }

    private static void blankPrimaryFallsThrough() {
        MapExtras extras = new MapExtras();
        extras.lists.put(SpeechFallbackPolicy.KEY_EXTRA_RESULTS, Arrays.asList("", "  ", null));
        extras.lists.put(SpeechFallbackPolicy.KEY_RESULTS_RECOGNITION,
                Collections.singletonList("备用键里的字"));
        check(SpeechFallbackPolicy.chooseActivityResult(extras).equals("备用键里的字"),
                "blank primary key falls through");
        check(SpeechFallbackPolicy.chooseActivityResult(null).isEmpty(), "null extras");
        check(SpeechFallbackPolicy.chooseInAppResult(new MapExtras()).isEmpty(), "empty extras");
    }

    private static void emptyFinalCarriesChineseMessage() {
        SpeechFallbackPolicy.Emitted empty = SpeechFallbackPolicy.fromRecognizedText(true, "  ");
        check(empty.type.equals("final"), "empty result is still a final event");
        check(empty.text.isEmpty(), "empty result has no fake transcript");
        check(empty.message.equals("没有听清，请再试一次或改用粘贴。"),
                "empty result message is visible Chinese");

        SpeechFallbackPolicy.Emitted text = SpeechFallbackPolicy.fromRecognizedText(true, " 昨天下午喂奶 ");
        check(text.type.equals("final") && text.text.equals("昨天下午喂奶") && text.message.isEmpty(),
                "non-empty result is the transcript");
    }

    private static void cancelledIsAnError() {
        SpeechFallbackPolicy.Emitted cancelled = SpeechFallbackPolicy.fromRecognizedText(false, "ignored");
        check(cancelled.type.equals("error"), "cancel is an error");
        check(cancelled.text.isEmpty(), "cancel has no transcript");
        check(cancelled.message.equals(SpeechFallbackPolicy.CANCELLED_MESSAGE), "cancel copy");
    }

    private static void check(boolean condition, String message) {
        if (!condition) {
            failed++;
            System.err.println("FAIL: " + message);
        }
    }

    private static final class MapExtras implements SpeechFallbackPolicy.TextExtras {
        final Map<String, List<String>> lists = new HashMap<String, List<String>>();
        final Map<String, String[]> arrays = new HashMap<String, String[]>();
        final Map<String, String> singles = new HashMap<String, String>();

        @Override public List<String> getStringList(String key) { return lists.get(key); }
        @Override public String[] getStringArray(String key) { return arrays.get(key); }
        @Override public String getString(String key) { return singles.get(key); }
    }
}

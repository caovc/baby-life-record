package com.wails.app;

import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Saves a CSV into the public Downloads folder and opens the system share sheet.
 */
public class BabyShareBridge {
    private final MainActivity activity;

    public BabyShareBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String saveAndShareCsv(String fileName, String csv) {
        JSONObject out = new JSONObject();
        try {
            fileName = sanitizeFileName(fileName);
            byte[] bytes = (csv == null ? "" : csv).getBytes(StandardCharsets.UTF_8);
            // Prepend UTF-8 BOM so spreadsheet apps open Chinese correctly.
            if (bytes.length < 3 || bytes[0] != (byte) 0xEF) {
                byte[] bom = new byte[]{(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};
                byte[] all = new byte[bom.length + bytes.length];
                System.arraycopy(bom, 0, all, 0, bom.length);
                System.arraycopy(bytes, 0, all, bom.length, bytes.length);
                bytes = all;
            }

            final Uri uri;
            final String visiblePath;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = activity.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "text/csv");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    throw new IllegalStateException("无法写入下载目录");
                }
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) throw new IllegalStateException("无法打开下载文件");
                    os.write(bytes);
                    os.flush();
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                visiblePath = "下载/" + fileName;
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new IllegalStateException("找不到下载目录");
                if (!dir.exists() && !dir.mkdirs()) {
                    throw new IllegalStateException("无法创建下载目录");
                }
                File file = new File(dir, fileName);
                try (FileOutputStream os = new FileOutputStream(file)) {
                    os.write(bytes);
                    os.flush();
                }
                uri = FileProvider.getUriForFile(
                        activity,
                        activity.getPackageName() + ".fileprovider",
                        file
                );
                visiblePath = "下载/" + fileName;
            }

            final Uri shareUri = uri;
            final String shareName = fileName;
            activity.runOnUiThread(() -> openShareSheet(shareUri, shareName));

            out.put("ok", true);
            out.put("path", visiblePath);
            return out.toString();
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("message", "导出失败：" + (e.getMessage() != null ? e.getMessage() : "未知错误"));
            } catch (Exception ignored) {
            }
            return out.toString();
        }
    }

    private void openShareSheet(Uri uri, String fileName) {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/csv");
        intent.putExtra(Intent.EXTRA_STREAM, uri);
        intent.putExtra(Intent.EXTRA_SUBJECT, fileName);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri(fileName, uri));
        activity.startActivity(Intent.createChooser(intent, "分享记录 CSV"));
    }

    static String sanitizeFileName(String raw) {
        if (raw == null) raw = "";
        String name = new File(raw).getName().replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        if (name.isEmpty()) name = "baby-records.csv";
        if (!name.toLowerCase().endsWith(".csv")) name = name + ".csv";
        if (name.length() > 80) {
            String stem = name.substring(0, name.length() - 4);
            name = stem.substring(0, Math.min(76, stem.length())) + ".csv";
        }
        return name;
    }

    @JavascriptInterface
    public String saveAndShareFile(String fileName, String mime, String base64) {
        JSONObject out = new JSONObject();
        try {
            fileName = sanitizeNamed(fileName, mime);
            if (mime == null || mime.trim().isEmpty()) {
                mime = guessMime(fileName);
            }
            byte[] bytes;
            if (base64 == null) base64 = "";
            int comma = base64.indexOf("base64,");
            if (comma >= 0) base64 = base64.substring(comma + 7);
            bytes = Base64.decode(base64, Base64.DEFAULT);

            final Uri uri;
            final String visiblePath;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = activity.getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("无法写入下载目录");
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) throw new IllegalStateException("无法打开下载文件");
                    os.write(bytes);
                    os.flush();
                }
                values.clear();
                values.put(MediaStore.Downloads.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                visiblePath = "下载/" + fileName;
            } else {
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) throw new IllegalStateException("找不到下载目录");
                if (!dir.exists() && !dir.mkdirs()) throw new IllegalStateException("无法创建下载目录");
                File file = new File(dir, fileName);
                try (FileOutputStream os = new FileOutputStream(file)) {
                    os.write(bytes);
                    os.flush();
                }
                uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file);
                visiblePath = "下载/" + fileName;
            }
            final Uri shareUri = uri;
            final String shareName = fileName;
            final String shareMime = mime;
            activity.runOnUiThread(() -> openShareSheetTyped(shareUri, shareName, shareMime));
            out.put("ok", true);
            out.put("path", visiblePath);
            return out.toString();
        } catch (Exception e) {
            try {
                out.put("ok", false);
                out.put("message", "导出失败：" + (e.getMessage() != null ? e.getMessage() : "未知错误"));
            } catch (Exception ignored) {}
            return out.toString();
        }
    }

    private void openShareSheetTyped(Uri uri, String fileName, String mime) {
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_STREAM, uri);
        intent.putExtra(Intent.EXTRA_SUBJECT, fileName);
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri(fileName, uri));
        String title = fileName.toLowerCase().endsWith(".xlsx") ? "分享记录 Excel" : "分享记录";
        activity.startActivity(Intent.createChooser(intent, title));
    }

    static String sanitizeNamed(String raw, String mime) {
        if (raw == null) raw = "";
        String name = new File(raw).getName().replaceAll("[\\/:*?\"<>|]", "_").trim();
        String ext = ".dat";
        if (mime != null && mime.contains("spreadsheet")) ext = ".xlsx";
        else if (mime != null && mime.contains("csv")) ext = ".csv";
        else if (name.contains(".")) ext = name.substring(name.lastIndexOf('.')).toLowerCase();
        if (name.isEmpty()) name = "baby-records" + ext;
        if (!name.toLowerCase().endsWith(ext)) name = name + ext;
        if (name.length() > 80) {
            int dot = name.lastIndexOf('.');
            String stem = name.substring(0, dot);
            String e = name.substring(dot);
            name = stem.substring(0, Math.min(76, stem.length())) + e;
        }
        return name;
    }

    static String guessMime(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        if (n.endsWith(".csv")) return "text/csv";
        return "application/octet-stream";
    }
}

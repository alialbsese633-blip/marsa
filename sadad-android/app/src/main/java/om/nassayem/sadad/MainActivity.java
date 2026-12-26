package om.nassayem.sadad;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.database.Cursor;
import android.provider.DocumentsContract;
import android.content.SharedPreferences;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import android.os.Bundle;
import android.content.ContentValues;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {
    static final String ONEIC = "com.oneic.om";
    WebView web;
    ValueCallback<Uri[]> chooser;
    static final int REQ_FILE = 77, REQ_DIR = 78;

    Uri treeUri() {
        String u = getSharedPreferences("sadad", MODE_PRIVATE).getString("tree", null);
        return u == null ? null : Uri.parse(u);
    }

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return handle(r.getUrl().toString());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                try {
                    Intent it = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                    it.addCategory(Intent.CATEGORY_OPENABLE);
                    it.setType("*/*");
                    String[] acc = p.getAcceptTypes();
                    java.util.ArrayList<String> mt = new java.util.ArrayList<>();
                    if (acc != null) for (String t : acc) {
                        if (t == null || t.isEmpty()) continue;
                        if (t.equals(".pdf") || t.equals("application/pdf")) { if (!mt.contains("application/pdf")) mt.add("application/pdf"); }
                        else if (t.equals(".xlsx")) { if (!mt.contains("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) mt.add("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"); }
                        else if (t.contains("/")) { if (!mt.contains(t)) mt.add(t); }
                    }
                    if (!mt.isEmpty()) it.putExtra(Intent.EXTRA_MIME_TYPES, mt.toArray(new String[0]));
                    if (p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) it.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    startActivityForResult(it, REQ_FILE);
                }
                catch (Exception e) { chooser = null; return false; }
                return true;
            }
        });
        setContentView(web);
        if (b != null) web.restoreState(b);
        else web.loadUrl("file:///android_asset/" + (target(getIntent()) == null ? "home.html" : "balance.html#" + target(getIntent())));
    }

    /** "awqad/ch" من إشعار، أو null. لا نقبل إلا حروفاً صغيرة لأن النافذة متاحة لبقية التطبيقات. */
    static String target(Intent i) {
        String k = i == null ? null : i.getStringExtra("k"), v = i == null ? null : i.getStringExtra("v");
        return k != null && v != null && k.matches("[a-z]{1,20}") && v.matches("[a-z]{1,10}") ? k + "/" + v : null;
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        String t = target(i);
        if (t == null || web == null) return;
        String u = web.getUrl();
        if (u != null && u.contains("balance.html")) web.evaluateJavascript("window.openFrom&&openFrom('" + t.replace("/", "','") + "')", null);
        else web.loadUrl("file:///android_asset/balance.html#" + t);
    }

    boolean handle(String url) {
        if (url.startsWith("file:")) return false;
        if (url.startsWith("intent:") || url.startsWith("market:") || url.contains("com.oneic.om")) {
            openOneic();
            return true;
        }
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { }
        return true;
    }

    void openOneic() {
        Intent i = getPackageManager().getLaunchIntentForPackage(ONEIC);
        if (i != null) {
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } else {
            Toast.makeText(this, "تطبيق ONEIC غير مثبت", Toast.LENGTH_LONG).show();
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + ONEIC))); }
            catch (Exception e) { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + ONEIC))); }
        }
    }

    class Bridge {
        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("meter", text));
            });
        }
        @JavascriptInterface
        public void startWater(String accountsCsv) {
            runOnUiThread(() -> {
                if (!OneicService.isEnabled(MainActivity.this)) {
                    Toast.makeText(MainActivity.this, "فعّل «سداد — تعبئة ONEIC» من إعدادات إمكانية الوصول أولاً", Toast.LENGTH_LONG).show();
                    return;
                }
                OneicService.startWater(accountsCsv);
                openOneic();
            });
        }
        @JavascriptInterface
        public void pickFolder() {
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
                    startActivityForResult(i, REQ_DIR);
                } catch (Exception e) { Toast.makeText(MainActivity.this, "تعذّر فتح اختيار المجلد", Toast.LENGTH_LONG).show(); }
            });
        }
        @JavascriptInterface
        public String folderName() {
            Uri t = treeUri();
            if (t == null) return "";
            try { String id = DocumentsContract.getTreeDocumentId(t); int k = id.lastIndexOf(':'); return k >= 0 ? id.substring(k + 1) : id; }
            catch (Exception e) { return "محدد"; }
        }
        @JavascriptInterface
        public String listPdfs() {
            Uri t = treeUri();
            StringBuilder sb = new StringBuilder("[");
            if (t == null) return "[]";
            try {
                Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(t, DocumentsContract.getTreeDocumentId(t));
                try (Cursor c = getContentResolver().query(kids, new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_LAST_MODIFIED}, null, null, null)) {
                    boolean first = true;
                    while (c != null && c.moveToNext()) {
                        String n = c.getString(1);
                        if (n == null) continue;
                        String ln = n.toLowerCase(java.util.Locale.ROOT);
                        if (!ln.endsWith(".pdf") || !ln.contains("oneic")) continue;
                        if (!first) sb.append(',');
                        first = false;
                        sb.append("{\"id\":\"").append(c.getString(0).replace("\\", "\\\\").replace("\"", "\\\"")).append("\",\"name\":\"").append(n.replace("\\", "\\\\").replace("\"", "\\\"")).append("\",\"mod\":").append(c.getLong(2)).append('}');
                    }
                }
            } catch (Exception e) { return "[]"; }
            return sb.append(']').toString();
        }
        @JavascriptInterface
        public String readPdf(String docId) {
            Uri t = treeUri();
            if (t == null) return "";
            try {
                Uri d = DocumentsContract.buildDocumentUriUsingTree(t, docId);
                try (InputStream in = getContentResolver().openInputStream(d)) {
                    ByteArrayOutputStream bo = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192]; int r;
                    while ((r = in.read(buf)) > 0) bo.write(buf, 0, r);
                    return Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
                }
            } catch (Exception e) { return ""; }
        }
        @JavascriptInterface
        public void startElec(String accountsCsv) {
            runOnUiThread(() -> {
                if (!OneicService.isEnabled(MainActivity.this)) {
                    Toast.makeText(MainActivity.this, "فعّل «سداد — تعبئة ONEIC» من إعدادات إمكانية الوصول أولاً", Toast.LENGTH_LONG).show();
                    return;
                }
                OneicService.startElec(accountsCsv);
                openOneic();
            });
        }
        @JavascriptInterface
        public void startElecQuick(String accountsCsv) {
            runOnUiThread(() -> {
                if (!OneicService.isEnabled(MainActivity.this)) {
                    Toast.makeText(MainActivity.this, "فعّل «سداد — تعبئة ONEIC» من إعدادات إمكانية الوصول أولاً", Toast.LENGTH_LONG).show();
                    return;
                }
                OneicService.startElecQuick(accountsCsv);
                openOneic();
            });
        }
        @JavascriptInterface
        public void stopWater() { OneicService.stopWater(); }
        @JavascriptInterface
        public String waterState() { return OneicService.waterJson(); }
        @JavascriptInterface
        public String saveFile(String name, String base64, String mime) {
            try {
                byte[] data = Base64.decode(base64, Base64.DEFAULT);
                String where;
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues v = new ContentValues();
                    v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    v.put(MediaStore.Downloads.MIME_TYPE, mime);
                    v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Sadad");
                    Uri u = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(data); }
                    where = "التنزيلات/Sadad";
                } else {
                    File d = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    File f = new File(d, name);
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
                    where = f.getAbsolutePath();
                }
                final String w = where;
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "تم الحفظ: " + w + "/" + name, Toast.LENGTH_LONG).show());
                return "ok:" + where;
            } catch (Exception e) { return "err:" + e; }
        }
        @JavascriptInterface
        public String diag() { return OneicService.diag(); }
        @JavascriptInterface
        public boolean autoReady() { return OneicService.isEnabled(MainActivity.this); }
        @JavascriptInterface
        public void startPay(String meter, String amount) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("meter", meter));
                if (OneicService.isEnabled(MainActivity.this)) OneicService.start(meter, amount);
                openOneic();
            });
        }
        @JavascriptInterface
        public void startBalance(String metersCsv, int max) {
            runOnUiThread(() -> {
                if (!OneicService.isEnabled(MainActivity.this)) {
                    Toast.makeText(MainActivity.this, "فعّل «سداد — تعبئة ONEIC» من إعدادات إمكانية الوصول أولاً", Toast.LENGTH_LONG).show();
                    return;
                }
                OneicService.startBalance(metersCsv, max);
                openOneic();
            });
        }
        /** تذكيرات فحص الأرصدة: [{"t":ms,"title":"..","text":".."}] — تستبدل كل التذكيرات السابقة */
        @JavascriptInterface
        public void setReminders(String json) { Reminder.save(MainActivity.this, json); }
        @JavascriptInterface
        public boolean notifOk() {
            return ((android.app.NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE)).areNotificationsEnabled();
        }
        @JavascriptInterface
        public boolean batteryOk() {
            return ((android.os.PowerManager) getSystemService(Context.POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName());
        }
        @JavascriptInterface
        public void askBattery() {
            runOnUiThread(() -> { try { startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { } });
        }
        @JavascriptInterface
        public void askNotif() {
            runOnUiThread(() -> { if (Build.VERSION.SDK_INT >= 33) {
                android.content.SharedPreferences p = getSharedPreferences("sadad", MODE_PRIVATE);
                // بعد الرفض لا يعرض أندرويد النافذة مرة أخرى، فنفتح إعدادات إشعارات التطبيق
                if (p.getBoolean("askedN", false) && !shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS"))
                    try { startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())); } catch (Exception e) { }
                else requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 79);
                p.edit().putBoolean("askedN", true).apply();
            } });
        }
        @JavascriptInterface
        public void stopBalance() { OneicService.stopBalance(); }
        @JavascriptInterface
        public String balanceState() { return OneicService.balJson(); }
        @JavascriptInterface
        public void startBatch(String metersCsv, String amount) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("meters", metersCsv.replaceAll("=\\d+", "").replace(",", "\n")));
                if (OneicService.isEnabled(MainActivity.this)) OneicService.start(metersCsv, amount);
                openOneic();
            });
        }
        @JavascriptInterface
        public void openAccessibility() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(android.provider.Settings.ACTION_ACCESSIBILITY_SETTINGS)); } catch (Exception e) { }
            });
        }
        @JavascriptInterface
        public void shareText(String text) {
            runOnUiThread(() -> {
                try {
                    Intent it = new Intent(Intent.ACTION_SEND);
                    it.setType("text/plain");
                    it.putExtra(Intent.EXTRA_TEXT, text);
                    startActivity(Intent.createChooser(it, "مشاركة"));
                } catch (Exception e) { }
            });
        }
        @JavascriptInterface
        public void openAppInfo() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()))); } catch (Exception e) { }
            });
        }
        @JavascriptInterface
        public void open() { runOnUiThread(() -> openOneic()); }
        @JavascriptInterface
        public void copyAndOpen(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("meter", text));
                openOneic();
            });
        }
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_FILE && chooser != null) {
            Uri[] out = null;
            if (res == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    out = new Uri[n];
                    for (int i = 0; i < n; i++) out[i] = data.getClipData().getItemAt(i).getUri();
                } else if (data.getData() != null) out = new Uri[]{data.getData()};
            }
            chooser.onReceiveValue(out);
            chooser = null;
        } else if (req == REQ_DIR) {
            if (res == RESULT_OK && data != null && data.getData() != null) {
                Uri u = data.getData();
                try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception e) { }
                getSharedPreferences("sadad", MODE_PRIVATE).edit().putString("tree", u.toString()).apply();
                if (web != null) web.evaluateJavascript("window.onFolder&&onFolder()", null);
            }
        } else super.onActivityResult(req, res, data);
    }

    @Override
    protected void onPause() { front = false; super.onPause(); }

    static volatile boolean front = false;

    @Override
    protected void onResume() {
        super.onResume();
        front = true;
        if (web != null) web.evaluateJavascript("window.onNativeResume&&onNativeResume()", null);
    }

    @Override
    protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){var b=document.getElementById('back');if(b&&b.style.display!=='none'){b.click();return 1}return 0})()",
            r -> {
                if ("1".equals(r)) return;
                String u = web.getUrl();
                if (u != null && !u.endsWith("home.html")) web.loadUrl("file:///android_asset/home.html");
                else MainActivity.super.onBackPressed();
            });
    }
}

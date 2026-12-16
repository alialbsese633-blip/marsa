package om.nassayem.sadad;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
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
    static final int REQ_FILE = 77;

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
                try { startActivityForResult(p.createIntent(), REQ_FILE); }
                catch (Exception e) { chooser = null; return false; }
                return true;
            }
        });
        setContentView(web);
        if (b != null) web.restoreState(b);
        else web.loadUrl("file:///android_asset/home.html");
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
        public void startBatch(String metersCsv, String amount) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("meters", metersCsv.replace(",", "\n")));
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
            chooser.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res, data));
            chooser = null;
        } else super.onActivityResult(req, res, data);
    }

    @Override
    protected void onResume() {
        super.onResume();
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

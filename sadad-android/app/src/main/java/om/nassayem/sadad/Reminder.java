package om.nassayem.sadad;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * إشعارات العدادات. صفحة الرصيد تحسب القائمة كاملة (الوقت والنص والبناية)، وهنا نضبط منبّهاً واحداً لأقرب موعد،
 * وبعد عرضه نضبط الذي يليه. تُستبدل القائمة كلها عند كل فحص أو تعديل حالة، وتُستأنف بعد إعادة تشغيل الجوال.
 */
public class Reminder extends BroadcastReceiver {
    static final String ACT = "om.nassayem.sadad.REMIND";
    static final long KEEP = 3 * 3600000L;

    static SharedPreferences sp(Context c) { return c.getSharedPreferences("sadad", Context.MODE_PRIVATE); }

    static void save(Context c, String json) {
        sp(c).edit().putString("reminders", json).putLong("remAt", System.currentTimeMillis()).apply();
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        nm.cancelAll();   // المستخدم داخل التطبيق والحالة تحدّثت
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int i = 1; i < 30; i++) am.cancel(pi(c, i));   // منبّهات النسخة السابقة
        next(c);
    }

    static PendingIntent pi(Context c, int i) {
        return PendingIntent.getBroadcast(c, 900 + i, new Intent(c, Reminder.class).setAction(ACT), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static JSONArray list(Context c) {
        try { return new JSONArray(sp(c).getString("reminders", "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    static void next(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        am.cancel(pi(c, 0));
        JSONArray a = list(c);
        long now = System.currentTimeMillis(), best = Long.MAX_VALUE;
        for (int i = 0; i < a.length(); i++) { long t = a.optJSONObject(i).optLong("t"); if (t > now && t < best) best = t; }
        if (best < Long.MAX_VALUE) am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, best, pi(c, 0));
    }

    @Override public void onReceive(Context c, Intent in) {
        try {
            long now = System.currentTimeMillis(), from = Math.max(sp(c).getLong("remAt", 0), now - KEEP);
            JSONArray a = list(c);
            java.util.HashMap<String, JSONObject> due = new java.util.HashMap<>();   // آخر إشعار مستحق لكل بناية
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.optJSONObject(i);
                long t = o.optLong("t");
                if (t > from && t <= now + 30000) due.put(o.optString("k"), o);
            }
            for (JSONObject o : due.values()) show(c, o);
            sp(c).edit().putLong("remAt", now + 30000).apply();
        } catch (Exception e) { }
        next(c);
    }

    static PendingIntent open(Context c, String k, String v) {
        Intent i = new Intent(c, MainActivity.class).setAction("open").setData(Uri.parse("sadad://" + k + "/" + v)).putExtra("k", k).putExtra("v", v)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, (k + v).hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void show(Context c, JSONObject o) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("meters", "تنبيهات العدادات والفحص", NotificationManager.IMPORTANCE_HIGH);
            ch.enableVibration(true);
            nm.createNotificationChannel(ch);
            b = new Notification.Builder(c, "meters");
        } else b = new Notification.Builder(c).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
        String k = o.optString("k"), v = o.optString("v"), text = o.optString("text");
        boolean en = !text.matches("(?s).*[\\u0600-\\u06FF].*") || o.optString("title").startsWith("Meters") || o.optString("title").startsWith("Check");
        b.setSmallIcon(android.R.drawable.ic_popup_reminder).setColor(0xFF16474A).setContentTitle(o.optString("title")).setContentText(text.replace('\n', ' '))
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(open(c, k, v));
        if (v.equals("ch")) b.addAction(new Notification.Action.Builder(null, en ? "Update status" : "عبّيتها، عدّل الحالة", open(c, k, "ch")).build());
        b.addAction(new Notification.Action.Builder(null, en ? "Check now" : "افحص الآن", open(c, k, "scan")).build());
        try { nm.notify(10000 + (k.hashCode() & 0xffff), b.build()); } catch (Exception e) { }
    }
}

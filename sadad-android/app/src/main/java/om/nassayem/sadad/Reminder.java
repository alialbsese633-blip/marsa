package om.nassayem.sadad;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** تذكير بفحص أرصدة العدادات. الصفحة تحسب المواعيد، وهنا الجدولة وعرض الإشعار (وتُضبط من جديد بعد إعادة تشغيل الجوال). */
public class Reminder extends BroadcastReceiver {
    static final int MAX = 30;

    static void save(Context c, String json) {
        c.getSharedPreferences("sadad", Context.MODE_PRIVATE).edit().putString("reminders", json).apply();
        schedule(c, json);
    }

    static PendingIntent pi(Context c, int i, String title, String text) {
        Intent it = new Intent(c, Reminder.class).setAction("om.nassayem.sadad.REMIND").putExtra("title", title).putExtra("text", text);
        return PendingIntent.getBroadcast(c, 900 + i, it, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context c, String json) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        for (int i = 0; i < MAX; i++) am.cancel(pi(c, i, "", ""));
        try {
            JSONArray a = new JSONArray(json == null ? "[]" : json);
            long now = System.currentTimeMillis();
            for (int i = 0; i < a.length() && i < MAX; i++) {
                JSONObject o = a.getJSONObject(i);
                long t = o.getLong("t");
                if (t <= now) continue;
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t, pi(c, i, o.getString("title"), o.getString("text")));
            }
        } catch (Exception e) { }
    }

    @Override public void onReceive(Context c, Intent in) {
        if (!"om.nassayem.sadad.REMIND".equals(in.getAction())) {   // بعد إعادة التشغيل أو تحديث التطبيق
            schedule(c, c.getSharedPreferences("sadad", Context.MODE_PRIVATE).getString("reminders", "[]"));
            return;
        }
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel("balance", "تذكير فحص العدادات", NotificationManager.IMPORTANCE_HIGH));
            b = new Notification.Builder(c, "balance");
        } else b = new Notification.Builder(c);
        Intent open = new Intent(c, MainActivity.class).putExtra("page", "balance").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        String title = in.getStringExtra("title"), text = in.getStringExtra("text");
        int id = 10000 + (title == null ? 0 : title.hashCode() & 0xffff);   // إشعار واحد لكل بناية
        b.setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(c, 899, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        try { nm.notify(id, b.build()); } catch (Exception e) { }
    }
}

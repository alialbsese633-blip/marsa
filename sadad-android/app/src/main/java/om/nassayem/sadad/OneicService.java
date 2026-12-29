package om.nassayem.sadad;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * ONEIC: Home → Electricity → Prepaid Recharge → adds every meter with "Add"
 * → sets the amount → stops before "Continue". Never pays.
 */
public class OneicService extends AccessibilityService {

    // ---------- job ----------
    static List<String> jobMeters = null;
    static String jobAmount = null;
    static long jobStart = 0;
    String lastSig = "";
    boolean probeUnsure = false;   // كرت لم يستجب للمسة، فلا نعتمد على العدد وحده
    static final long BASE_TIMEOUT_MS = 30000;

    // ---------- labels (EN + AR) ----------
    static final String[] ELECTRICITY = {"Electricity", "الكهرباء", "كهرباء"};
    static final String[] WATER = {"Water", "المياه", "مياه", "الماء"};
    static final String[] QUICK_PAY = {"Quick Pay", "الدفع السريع", "دفع سريع"};
    static final String[] PREPAID = {"Prepaid Recharge", "إعادة الشحن", "اعادة الشحن", "الشحن المسبق", "شحن مسبق", "إعادة شحن", "اعادة شحن"};
    static final String[] ADD = {"Add", "إضافة", "اضافة", "أضف", "اضف"};
    static final String[] CONTINUE = {"Continue", "استمرار", "متابعة", "Proceed"};
    static final String[] ALREADY = {"already", "مضاف", "موجود", "تمت إضافة", "تمت اضافة", "مكرر", "exist"};
    static final String[] DELETE = {"Delete", "حذف"}, CLOSE = {"Close", "إغلاق", "اغلاق", "إغلاق"}, INFO = {"Information", "معلومات"}, YESOK = {"Yes", "OK", "نعم", "موافق"};
    static final String[] PAY_TITLE = {"الدفع", "Payment", "Pay"};

    static final int S_NAV = 0, S_ADD = 1, S_AMOUNT = 2, S_CONT = 3, S_WAIT = 4, S_SELECT = 5, S_BAL = 6, S_BACK = 7;
    int amtSame = 0; String lastValSeen = null;
    int selTries = 0;
    List<String> probeList = null;
    int probeIdx = 0, probePhase = 0, countBefore = -1;
    int contTries = 0;
    boolean pendingAdd = false;
    int stepperTaps = 0;
    String lastVal = null;
    double prevVal = -1;
    int step = S_NAV;
    int idx = 0;
    int addTries = 0;
    int amountTries = 0;
    long lastAction = 0;
    final Handler h = new Handler(Looper.getMainLooper());

    // ---------- diagnostics ----------
    static final StringBuilder DIAG = new StringBuilder();
    static String lastDump = "";
    int lastStep = -1;
    long stepSince = 0;
    boolean dumped = false;

    static synchronized void log(String m) {
        String t = new java.text.SimpleDateFormat("HH:mm:ss", Locale.ROOT).format(new java.util.Date());
        DIAG.append(t).append("  ").append(m).append('\n');
        if (DIAG.length() > 8000) DIAG.delete(0, DIAG.length() - 8000);
    }

    public static synchronized String diag() { return DIAG.toString() + "\n--- آخر شاشة ---\n" + lastDump; }

    public static boolean isEnabled(Context c) {
        String on = Settings.Secure.getString(c.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (on == null) return false;
        String me = new ComponentName(c, OneicService.class).flattenToString();
        for (String s : on.split(":")) if (s.equalsIgnoreCase(me)) return true;
        return false;
    }

    public static void start(String metersCsv, String amount) {
        List<String> l = new ArrayList<>();
        java.util.HashMap<String, String> al = new java.util.HashMap<>();
        for (String m : metersCsv.split("[,\\s]+")) {
            if (m.trim().isEmpty()) continue;
            String[] kv = m.trim().split("=");   // "رقم الحساب=رقم الشحن": نكتب الأول، ونقبل ظهور أيٍّ منهما في ONEIC
            if (!l.contains(kv[0])) l.add(kv[0]);
            if (kv.length > 1) al.put(kv[1], kv[0]);
        }
        alias = al;
        waterAcc = null;
        balMode = false;
        log("بدء: " + l.size() + " عداد " + l + " مبلغ " + amount);
        jobMeters = l;
        jobAmount = amount;
        jobStart = System.currentTimeMillis();
        reset = true;
    }

    static boolean reset = false;
    long addAt = 0; int typeTries = 0;
    static java.util.Map<String, String> alias = new java.util.HashMap<>();
    static String norm(String n) { String a = n == null ? null : alias.get(n); return a == null ? n : a; }

    @Override protected void onServiceConnected() { tick(); }
    static long alreadyAt = 0, invPendAt = 0;
    static final String[] PENDING = {"في صدد", "صدد الاصدار", "صدد الإصدار", "تحديثها قريب", "being issued", "will be updated", "updated soon"};
    static boolean wInvSkip = false;
    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getText() == null) return;
        String t = e.getText().toString().toLowerCase(Locale.ROOT);
        for (String k : ALREADY) if (t.contains(k.toLowerCase(Locale.ROOT))) { alreadyAt = System.currentTimeMillis(); log("رسالة: " + t); break; }
        if (balMode && !balDone && jobMeters != null) {
            boolean toast = e.getEventType() == AccessibilityEvent.TYPE_NOTIFICATION_STATE_CHANGED;
            if (toast) log("رسالة ONEIC: " + t);
            if (toast && step == S_BAL && isPostpaid(t)) postAt = System.currentTimeMillis();
        }
        for (String k : PENDING) if (t.contains(k.toLowerCase(Locale.ROOT))) { invPendAt = System.currentTimeMillis(); log("رسالة الفاتورة: " + t); break; }
    }
    @Override public void onInterrupt() { }

    void tick() { h.removeCallbacksAndMessages(null); h.postDelayed(this::loop, 350); }

    void loop() {
        try { run(); } catch (Exception e) { log("خطأ: " + e); }
        tick();
    }

    void finish(String msg) {
        if (balMode && !balDone) { balFail(msg == null ? "توقف" : msg.replace("سداد: ", "")); return; }
        log("انتهى: " + msg);
        if (msg != null) Toast.makeText(this, msg, Toast.LENGTH_LONG).show();
        jobMeters = null;
        jobAmount = null;
        step = S_NAV;
    }

    void run() {
        if (reset) { reset = false; step = S_NAV; idx = 0; addTries = 0; amountTries = 0; contTries = 0; selTries = 0; probeList = null; probeIdx = 0; probePhase = 0; pendingAdd = false; stepperTaps = 0; lastVal = null; prevVal = -1; lastStep = -1; alreadyAt = 0; balScrolls = 0; balNoNew = 0; balProceed = 0; balSince = 0; amtSame = 0; balCleaned = false; balCleanTaps = 0; cleanTapAt = 0; cleanMiss = 0; cleanSame = 0; cleanLeft = 999; oldSel = -1; payPicks = 0; lastPayPick = 0; postAt = 0; popSince = 0; popAt = ""; popScrolls = 0; addAt = 0; typeTries = 0; homeTries = 0; lastIn = System.currentTimeMillis(); }
        goHome();
        if (waterAcc != null) { runWater(); return; }
        if (jobMeters == null) return;
        // الشحن: المهلة تُحسب من آخر تقدم لا من البداية، وإلا انقطع قبل الوصول للدفع
        if (!balMode) {
            String sig = step + "/" + idx + "/" + probeIdx + "/" + lastVal;
            if (!sig.equals(lastSig)) { lastSig = sig; jobStart = System.currentTimeMillis(); }
        }
        long timeout = BASE_TIMEOUT_MS + jobMeters.size() * 6000L + (balMode ? 60000L + jobMeters.size() * 5000L : 0L);
        if (System.currentTimeMillis() - jobStart > timeout) {
            finish(step == S_NAV ? "سداد: ما قدرت أوصل لإعادة الشحن — كمّل يدوياً"
                    : (step == S_ADD ? "سداد: وقفت عند إضافة العداد " + (idx + 1) : step == S_SELECT ? "سداد: وقفت عند تحديد العدادات" : step == S_AMOUNT ? "سداد: وقفت عند ضبط المبلغ" : "سداد: وقفت قبل شاشة الدفع") + " — كمّل يدوياً وراجع قبل الاستمرار");
            return;
        }
        AccessibilityNodeInfo root = getRootInActiveWindow();
        boolean inside = root != null && root.getPackageName() != null && "com.oneic.om".contentEquals(root.getPackageName());
        if (balMode) {
            long nw = System.currentTimeMillis();
            balStage = inside ? stageText() : "ينتظر تطبيق ONEIC";
            banner("سداد يفحص الأرصدة: " + balRes.size() + " من " + balTotal + " — " + balStage + " — لا تلمس الجوال");
            if (inside) lastIn = nw;
            else if (nw - lastIn > 8000 && relaunch < 4) { relaunch++; lastIn = nw; launchOneic(); }
            if (step == S_BACK) { backStep(inside ? root : null); return; }
        }
        if (!inside) return;

        if (step != lastStep) { log("الخطوة " + lastStep + " → " + step); lastStep = step; stepSince = System.currentTimeMillis(); dumped = false; }
        if (!dumped && System.currentTimeMillis() - stepSince > 5000) { dump(root); dumped = true; log("علق في الخطوة " + step + " (تم حفظ الشاشة)"); }
        if (System.currentTimeMillis() - lastAction < 900) return;

        if (balMode) {
            AccessibilityNodeInfo del = find(root, DELETE);
            AccessibilityNodeInfo cls = find(root, CLOSE);
            if (del != null && cls != null) {
                cleanTapAt = 0; cleanMiss = 0;
                if (step == S_ADD && !balCleaned) { log("حذف عداد قديم من قائمة ONEIC (Delete)"); if (!click(del)) tap(del); lastAction = System.currentTimeMillis() + 900; return; }
                log("نافذة Information — أغلقها (Close)"); if (!click(cls)) tap(cls); acted(); return;
            }
            if (step == S_ADD && !balCleaned && balCleanTaps > 0) {
                AccessibilityNodeInfo yes = find(root, YESOK);
                if (yes != null && find(root, DELETE) == null && find(root, INFO) == null && find(root, ADD) == null) { log("تأكيد الحذف"); if (!click(yes)) tap(yes); acted(); return; }
            }
        }
        if (!balMode) {
            AccessibilityNodeInfo cls = find(root, CLOSE);
            if (cls != null && find(root, DELETE) != null) { log("نافذة Information — أغلقها (Close)"); if (!click(cls)) tap(cls); acted(); return; }
        }
        AccessibilityNodeInfo addBtn = find(root, ADD);
        AccessibilityNodeInfo meterField = meterField(root);
        boolean onRecharge = addBtn != null && meterField != null;

        if (step == S_NAV) {
            if (onRecharge) { step = S_ADD; return; }
            if (balMode && (isPayPage(root) || isPayPopup(root))) { leavePay(root); return; }
            // Electricity sheet: Quick Pay + Prepaid Recharge (wide rows)
            AccessibilityNodeInfo pre = findWide(root, PREPAID);
            if (pre != null && findWide(root, QUICK_PAY) != null) {
                if (tap(pre) || click(pre)) acted();
                return;
            }
            AccessibilityNodeInfo el = find(root, ELECTRICITY);
            if (el != null && find(root, WATER) != null) {
                if (click(el)) acted();
            }
            return;
        }

        if (step == S_ADD) {
            if (!onRecharge) return;
            if (balMode && !balCleaned) {
                // الحذف في ONEIC يظهر بالضغط المطوّل على البطاقة (اللمسة العادية تغيّر التحديد فقط)
                if (cleanTapAt > 0) {
                    if (System.currentTimeMillis() - cleanTapAt < 3000) return;
                    cleanTapAt = 0;
                    if (++cleanMiss >= 2) { log("لم تظهر نافذة الحذف — أتخطى تنظيف القائمة"); dump(root); balCleaned = true; return; }
                }
                List<AccessibilityNodeInfo> old = allChips(root, meterField);
                if (old.isEmpty()) { log("القائمة نظيفة — أبدأ الإضافة"); balCleaned = true; return; }
                if (old.size() < cleanLeft) cleanSame = 0; else cleanSame++;
                cleanLeft = old.size();
                if (balCleanTaps >= 60 || cleanSame > 3) { log("الحذف لا يُنقص القائمة — أتخطاه"); balCleaned = true; return; }
                balCleanTaps++;
                jobStart = System.currentTimeMillis();   // وقت التنظيف لا يُحسب من مهلة الفحص
                AccessibilityNodeInfo c0 = old.get(0);
                boolean ok = cleanMiss == 0 ? longPress(c0) : longClick(c0);
                if (!ok) longPress(c0);
                cleanTapAt = System.currentTimeMillis();
                acted();
                return;
            }
            if (idx >= jobMeters.size()) { if (balMode) { log("فحص الرصيد: أتخطى التحديد"); step = S_AMOUNT; } else { step = S_SELECT; selTries = 0; } return; }
            String m = jobMeters.get(idx);
            if (chipExists(root, m, meterField)) {
                if (balMode && addTries == 0) {   // كان محفوظاً من قبل: نتأكد أنه محدد (لمسة، وإن نقص العدد لمسة ثانية)
                    int cnt = Math.max(0, selectedCount(root));
                    AccessibilityNodeInfo c = chip(root, m, meterField);
                    if (oldSel < 0 && c != null) { oldSel = cnt; if (!tap(c)) click(c); acted(); return; }
                    if (cnt < oldSel && c != null) { oldSel = cnt; if (!tap(c)) click(c); acted(); }
                    oldSel = -1;
                }
                log("أُضيف " + m);
                if (balMode && idx == 0 && m.equals(limMeter)) { balMax = limN; limMeter = null; log("حدّ ONEIC في هذا الجوال: " + balMax + " عداد"); }
                idx++; addTries = 0; addAt = 0; pendingAdd = false; typeTries = 0;
                if (balMode) jobStart = System.currentTimeMillis();
                return;
            }
            if (addTries > 0 && (anyLabel(root, ALREADY) || System.currentTimeMillis() - alreadyAt < 4000)) {
                alreadyAt = 0;
                log("ONEIC يقول " + m + " مضاف من قبل — أعتبره مضاف");
                setText(meterField, "");
                idx++; addTries = 0; addAt = 0; pendingAdd = false; typeTries = 0;
                return;
            }
            // بعد لمس Add ننتظر رد ONEIC (بحث عن العداد) ولا نكتب الرقم من جديد أثناء الانتظار
            if (addAt > 0) {
                if (System.currentTimeMillis() - addAt < 6000) return;
                addAt = 0;
            }
            if (!pendingAdd && addTries >= (balMode ? 2 : 3)) {
                if (balMode && idx > 0) {
                    // انضاف قبله غيره ثم رفض: غالباً وصلنا حدّ ONEIC — نقرأ ما انضاف ونرجّع الباقي للدفعة التالية
                    balLeft = new ArrayList<>(jobMeters.subList(idx, jobMeters.size()));
                    jobMeters = new ArrayList<>(jobMeters.subList(0, idx));
                    limMeter = m; limN = idx;
                    log("ONEIC لم يقبل " + m + " بعد " + idx + " عداد — أكمل بما انضاف، والباقي للدفعة التالية");
                    setText(meterField, "");
                    addTries = 0; acted();
                    return;
                }
                log("ما انضاف " + m + " بعد " + addTries + " محاولات — أتخطاه");
                if (balMode) {
                    jobMeters = new ArrayList<>(jobMeters); jobMeters.remove(idx);
                    balSkip.add(m); balNote = "ONEIC لم يقبل العداد " + m;
                    if (jobMeters.isEmpty()) { toBack(false); return; }
                } else idx++;
                addTries = 0;
                return;
            }
            if (pendingAdd) {
                // نتأكد أن الرقم ظهر فعلاً في الخانة قبل لمس Add (كانت أحياناً تبقى فارغة)
                CharSequence ft = meterField.getText();
                String typed = ft == null ? "" : ft.toString().replaceAll("\\D", "");
                if (!typed.equals(m) && typeTries < 4) {
                    typeTries++;
                    log("الخانة فيها \"" + typed + "\" بدل " + m + " — أعيد الكتابة " + typeTries);
                    if (typeTries % 2 == 0) tap(meterField);
                    setText(meterField, m);
                    lastAction = System.currentTimeMillis() - 300;
                    return;
                }
                pendingAdd = false; typeTries = 0;
                AccessibilityNodeInfo b2 = find(root, ADD);
                if (b2 != null) { log("ألمس زر Add"); if (!tap(b2)) click(b2); addAt = System.currentTimeMillis(); }
                else log("ما لقيت زر Add");
                acted();
                return;
            }
            addTries++;
            setText(meterField, m);
            pendingAdd = true;
            lastAction = System.currentTimeMillis() - 400;
            return;
        }

        if (step == S_SELECT) {
            if (!onRecharge) return;
            if (selTries == 0) { dump(root); log("حفظت شاشة العدادات"); }
            if (selTries++ > 60) { log("تحديد: وصلت الحد"); step = S_AMOUNT; return; }
            int count = Math.max(0, selectedCount(root));
            if (probeList == null) {
                probeList = new ArrayList<>();
                boolean allJob = true;
                int others = 0;
                for (AccessibilityNodeInfo c : allChips(root, meterField)) { String v = meterOf(c); if (v == null) continue; if (jobMeters.contains(norm(v))) probeList.add(v); else { probeList.add(others++, v); allJob = false; } }
                probeUnsure = false;
                log("كروت: " + probeList + " — المحدد " + count);
                if (allJob && count == probeList.size()) { log("التحديد صحيح"); step = S_AMOUNT; return; }
                probeIdx = 0; probePhase = 0;
            }
            if (probeIdx >= probeList.size()) { log("التحديد خلص — المحدد " + count); step = S_AMOUNT; return; }
            String m = probeList.get(probeIdx);
            AccessibilityNodeInfo c = chip(root, m, meterField);
            if (c == null) { probeIdx++; probePhase = 0; return; }
            boolean want = jobMeters.contains(norm(m));
            // انتهينا من غير المطلوبة والعدد مطابق: المختار محدد، فلا نلمسه
            if (want && probePhase == 0 && !probeUnsure && count == new java.util.HashSet<>(jobMeters).size()) { log("العداد المختار محدد — لا ألمسه"); step = S_AMOUNT; return; }
            if (probePhase == 0) {
                countBefore = count;
                c.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SHOW_ON_SCREEN.getId());
                if (!tap(c)) click(c);
                probePhase = 1; acted();
                return;
            }
            if (count == countBefore) { if (probePhase++ > 4) { probeUnsure = true; probeIdx++; probePhase = 0; } return; }
            boolean nowOn = count > countBefore;
            log(m + (nowOn ? " صار محدد" : " صار غير محدد") + (want ? " (مطلوب)" : " (مو مطلوب)"));
            if (nowOn != want) { if (!tap(c)) click(c); acted(); }
            probeIdx++; probePhase = 0;
            return;
        }

        if (step == S_AMOUNT) {
            if (TextUtils.isEmpty(jobAmount)) { step = S_CONT; return; }
            double target;
            try { target = Double.parseDouble(jobAmount); } catch (Exception e) { step = S_CONT; return; }
            AccessibilityNodeInfo val = amountValue(root);
            if (val == null) { finish("سداد: أضفت العدادات ✓ أدخل المبلغ يدوياً واضغط Proceed"); return; }
            double v;
            try { v = Double.parseDouble(label(val)); } catch (Exception e) { finish("سداد: أدخل المبلغ يدوياً واضغط Proceed"); return; }
            if (balMode) { if (v > 0.001) { log("المبلغ " + v + " (للفحص فقط، لن يُدفع) ✓"); step = S_CONT; return; } target = 1; }
            if (Math.abs(v - target) < 0.001) { log("المبلغ " + v + " ✓"); step = S_CONT; return; }
            if (stepperTaps > 80) { finish("سداد: ما قدرت أضبط المبلغ — عدّله يدوياً واضغط Proceed"); return; }
            if (label(val).equals(lastVal) && stepperTaps > 0 && System.currentTimeMillis() - lastAction < 1500) return;
            AccessibilityNodeInfo[] pm = stepper(root, val);
            if (pm == null) { finish("سداد: أدخل المبلغ يدوياً واضغط Proceed"); return; }
            boolean up = v < target;
            if (up && prevVal >= 0 && v > prevVal && v + (v - prevVal) > target + 0.001) {
                finish("سداد: المبلغ الأقرب " + v + " — عدّله يدوياً واضغط Proceed"); return;
            }
            prevVal = v;
            lastVal = label(val);
            stepperTaps++;
            log("المبلغ " + v + " → " + (up ? "+" : "−"));
            // بعض الجوالات لا تستجيب للمسة الإيماءة على زر (+): نبدّل بين ACTION_CLICK واللمس عند عدم تغيّر الرقم
            if (label(val).equals(lastValSeen)) amtSame++; else amtSame = 0;
            lastValSeen = label(val);
            AccessibilityNodeInfo btn = up ? pm[1] : pm[0];
            boolean done = false;
            if (amtSame % 3 == 0) done = btn.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            else if (amtSame % 3 == 1) done = tap(btn);
            else { AccessibilityNodeInfo pr = btn.getParent(); done = pr != null && pr.performAction(AccessibilityNodeInfo.ACTION_CLICK); if (!done) tap(btn); }
            log("ضغط " + (up ? "+" : "−") + " طريقة " + (amtSame % 3) + (done ? " ✓" : ""));
            lastAction = System.currentTimeMillis() - 500;
            return;
        }

        if (step == S_CONT) {
            int cnt = selectedCount(root);
            int want = new java.util.HashSet<>(jobMeters).size();
            if (!balMode && cnt >= 0 && cnt != want) {
                finish("سداد: ⚠️ المحدد " + cnt + " عداد والمطلوب " + want + " — راجع العدادات ثم اضغط Proceed");
                return;
            }
            if (balMode && isPayPopup(root)) { step = S_WAIT; return; }
            AccessibilityNodeInfo c = find(root, CONTINUE);
            if (c == null) { if (++contTries > 6) finish("سداد: اضغط استمرار"); return; }
            if (click(c)) { step = S_WAIT; acted(); }
            return;
        }

        if (step == S_BAL) { balStep(root); return; }

        if (step == S_WAIT) {
            if (balMode) { step = S_BAL; balSince = System.currentTimeMillis(); balScrolls = 0; balNoNew = 0; balProceed = 0; return; }
            // وصلنا مرحلة الدفع (ملخص أو نافذة طرق الدفع): نقف هنا، والدفع بيد المستخدم
            if (!onRecharge || isPayPage(root) || isPayPopup(root)) { finish("سداد: جاهز ✓ راجع المبلغ والعداد ثم ادفع بنفسك"); return; }
            // أول ضغطة على Proceed قد لا تُسجَّل: ننتظر ثم نعيدها (ضغط برمجي ثم لمس)، ما دمنا في صفحة العدادات
            if (System.currentTimeMillis() - lastAction < 5000) return;
            if (++contTries > 3) { dump(root); finish("سداد: العدادات والمبلغ جاهزة — اضغط Proceed بنفسك"); return; }
            AccessibilityNodeInfo again = find(root, CONTINUE);
            if (again == null) return;
            log("أعيد Proceed — محاولة " + contTries);
            if (contTries % 2 == 0 || !pressOnly(again, false)) tap(again);
            acted();
        }
    }


    // =====================================================================
    //  وضع فحص أرصدة عدّادات الدفع المسبق: يضيف العدادات ويحددها ويضغط Proceed
    //  ثم يقرأ "Balance" من شاشة Payment (Transaction Details). لا يضغط الدفع أبداً.
    // =====================================================================
    static boolean balMode = false, balDone = false, balOk = false;
    static int balSeq = 0;
    static String balNote = "";
    static String balStage = "";   // المرحلة الحالية، تظهر في سداد وفي الشريط العلوي
    String stageText() {
        if (step == S_BACK) return "يرجع للدفعة التالية";
        if (step == S_NAV) return "يفتح صفحة إعادة الشحن";
        if (step == S_ADD) return balCleaned ? "يضيف العداد " + Math.min(idx + 1, jobMeters.size()) + " من " + jobMeters.size() + " في هذه الدفعة" : "ينظف قائمة ONEIC القديمة";
        if (step == S_BAL) return "يقرأ الأرصدة";
        return "يفتح شاشة الرصيد";
    }
    static List<String> balLeft = new ArrayList<>();   // لم يقبلها ONEIC في هذه الدفعة
    static final java.util.LinkedHashMap<String, String[]> balRes = new java.util.LinkedHashMap<>(); // acct -> {name, balance}
    int balScrolls = 0, balNoNew = 0, balProceed = 0;
    long balSince = 0;
    static final Pattern BAL = Pattern.compile("(?:Balance|الرصيد|رصيد)\\s*[:：]?\\s*(-?\\d+(?:\\.\\d+)?)", Pattern.CASE_INSENSITIVE);
    static final Pattern NAMA = Pattern.compile("NAMASUPPLY\\s*[:：]?\\s*(\\d{6,12})", Pattern.CASE_INSENSITIVE);

    static List<String> balQueue = new ArrayList<>();                 // الدفعات التالية
    static final java.util.Set<String> balSkip = new java.util.HashSet<>(); // أُعيدت محاولتها أو رُفضت
    static int balMax = 9, balTotal = 0;
    String limMeter = null; int limN = 0;
    static int balBad = 0, balTry = 0, relaunch = 0;
    long lastIn = 0, backSince = 0, homeAt = 0; boolean balRetry = false; int homeTries = 0;

    /** كل العدادات مرة واحدة: الخدمة تقسمها دفعات وتنتقل بينها داخل ONEIC بدون الرجوع لسداد. */
    public static void startBalance(String metersCsv, int max) {
        start(metersCsv, "1");
        balMax = Math.max(1, Math.min(max, 20));
        List<String> all = jobMeters;
        balTotal = all.size();
        balQueue = new ArrayList<>(all.size() > balMax ? all.subList(balMax, all.size()) : new ArrayList<String>());
        jobMeters = new ArrayList<>(all.subList(0, Math.min(balMax, all.size())));
        balSkip.clear(); balPost.clear(); postRetried.clear(); balSplit.clear(); balSplits = 0; balBad = 0; balTry = 0; relaunch = 0;
        balDone = false; balOk = false; balNote = ""; balStage = "يفتح ONEIC"; balLeft = new ArrayList<>(); balSeq++;
        synchronized (balRes) { balRes.clear(); }
        balMode = true;
        log("وضع الأرصدة: " + balTotal + " عداد، الدفعة " + balMax);
    }

    public static void stopBalance() { jobMeters = null; balQueue = new ArrayList<>(); balDone = true; if (balNote.isEmpty()) balNote = "أُوقف يدوياً"; log("الأرصدة: أُوقف يدوياً"); }

    static final String[] PAY_MARK = {"Transaction Details", "Transaction Number", "Net payable", "Meter Credit", "تفاصيل المعاملة", "رقم المعاملة", "المبلغ الصافي", "صافي المبلغ", "رصيد العداد"};
    static boolean isPayPage(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(root, l);
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser()) continue;
            String t = label(n);
            if (BAL.matcher(t).find()) return true;
            for (String k : PAY_MARK) if (t.contains(k)) return true;
        }
        return false;
    }
    /*
     * نافذة طرق الدفع قد تعرض بطاقات بنكية محفوظة (اسم البنك ورقم مثل 1234******5678).
     * قاعدة أمان: لا نلمس بطاقة محفوظة أبداً. نختار فقط "Pay using Card" أو "Pay with different Card" (بطاقة جديدة بلا بيانات)،
     * وإن لم نجد هذا الخيار نلغي النافذة ونوقف الفحص.
     */
    static final Pattern SAVED = Pattern.compile("[*•xX]{3,}|\\d{4,}");
    static boolean isPayPopup(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(root, l);
        boolean cancel = false, pay = false;
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser()) continue;
            String t = label(n).trim(), lo = t.toLowerCase(Locale.ROOT);
            if (lo.contains("available payment") || lo.contains("payment method") || t.contains("طرق الدفع") || t.contains("وسائل الدفع") || t.contains("طريقة الدفع")) return true;
            if (lo.equals("cancel") || t.equals("إلغاء") || t.equals("الغاء")) cancel = true;
            if (isNewCard(n) || t.matches(".*\\d{4,6}[*•xX]{3,}\\d{2,4}.*")) pay = true;
        }
        return cancel && pay;
    }
    static boolean newCard(String t) {
        if (t.isEmpty() || t.length() > 60 || SAVED.matcher(t).find()) return false;
        String lo = t.toLowerCase(Locale.ROOT);
        if (lo.contains("bank") || lo.contains("visa") || lo.contains("mastercard") || lo.contains("delete") || lo.contains("remove") || lo.contains("saved") || t.contains("بنك") || t.contains("حذف") || t.contains("محفوظ")) return false;
        if (lo.contains("card") && (lo.startsWith("pay") || lo.contains("new card") || lo.contains("different card") || lo.contains("another card"))) return true;
        return (t.contains("بطاقة") || t.contains("بطاقه") || t.contains("بالبطاق")) && (t.contains("دفع") || t.contains("أخرى") || t.contains("اخرى") || t.contains("مختلف") || t.contains("جديد"));
    }
    /** نفحص النص والوصف كلٌّ لوحده: دمجهما يكرر العبارة فيطول ويُرفض الزر. */
    static boolean isNewCard(AccessibilityNodeInfo n) {
        if (SAVED.matcher(label(n)).find()) return false;
        for (CharSequence c : new CharSequence[]{n.getText(), n.getContentDescription()})
            if (c != null && newCard(clean(c.toString()))) return true;
        return false;
    }
    /** نصوص نافذة الدفع (بدون أرقام) لتظهر في رسالة التوقف ونعرف الخيار الناقص. */
    static String seenOptions(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(root, l);
        List<String> out = new ArrayList<>();
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser()) continue;
            String t = label(n).replaceAll("\\d{3,}", "…");
            if (!t.isEmpty() && t.length() <= 60 && !out.contains(t)) out.add(t);
        }
        return TextUtils.join(" | ", out.subList(Math.max(0, out.size() - 10), out.size()));
    }
    /** قد يكون خيار البطاقة الجديدة أسفل البطاقات المحفوظة: نمرّر القائمة بدون أي لمسة. */
    static boolean scrollDown(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(root, l);
        for (int i = l.size() - 1; i >= 0; i--) {
            AccessibilityNodeInfo n = l.get(i);
            if (n.isVisibleToUser() && n.isScrollable() && n.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)) return true;
        }
        return false;
    }
    static AccessibilityNodeInfo cardOption(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(root, l);
        AccessibilityNodeInfo card = null;
        for (AccessibilityNodeInfo n : l) if (n.isVisibleToUser() && isNewCard(n)) card = n;
        return card;
    }
    /** هل تحت هذا العنصر بطاقة محفوظة؟ (لا نضغط عنصراً أباً يضمّها) */
    static boolean hasSaved(AccessibilityNodeInfo n) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(); all(n, l);
        for (AccessibilityNodeInfo x : l) if (SAVED.matcher(label(x)).find()) return true;
        return false;
    }
    /** ضغط العنصر نفسه دون لمس إحداثيات الشاشة (حتى لا تقع اللمسة على نافذة ظهرت فوقه). */
    boolean pressOnly(AccessibilityNodeInfo n, boolean safe) {
        AccessibilityNodeInfo p = n;
        for (int i = 0; i < 6 && p != null; i++) {
            if (safe && hasSaved(p)) return false;
            if (p.isClickable() && p.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
            p = p.getParent();
        }
        return false;
    }

    static final String[] POSTPAID = {"postpaid", "post paid", "post-paid", "الدفع الآجل", "آجل الدفع", "الدفع الاجل", "مؤجل الدفع", "لاحق الدفع"};
    static boolean isPostpaid(String t) { String lo = t.toLowerCase(Locale.ROOT); for (String k : POSTPAID) if (lo.contains(k)) return true; return false; }
    static final List<String> balPost = java.util.Collections.synchronizedList(new ArrayList<String>());   // حسابات آجلة لا تُشحن
    static final List<List<String>> balSplit = new ArrayList<>();
    static int balSplits = 0;
    static final java.util.Set<String> postRetried = new java.util.HashSet<>(); // دفعات أُعيدت للتأكد من رسالة الآجل
    long postAt = 0, popSince = 0; String popAt = ""; int popScrolls = 0;

    /** ONEIC يرفض الدفعة كلها إذا فيها حساب واحد آجل (Postpaid): نقسمها نصفين حتى نعرفه ونستثنيه ونقرأ الباقي. */
    void splitBatch(boolean post) {
        List<String> j = jobMeters;
        if (j.size() <= 1) {
            for (String m : j) { balSkip.add(m); if (post && !balPost.contains(m)) balPost.add(m); }
            log((post ? "حساب آجل (Postpaid)، يُستثنى: " : "تعذّر: ") + j);
        } else {
            int n = (j.size() + 1) / 2;
            balSplit.add(0, new ArrayList<>(j.subList(n, j.size())));
            balSplit.add(0, new ArrayList<>(j.subList(0, n)));
            log("أقسم الدفعة: " + balSplit.get(0) + " ثم " + balSplit.get(1));
        }
        jobMeters = new ArrayList<>(); balTry = 0;
        toBack(false);
    }

    /** الخروج من شاشة الدفع أو نافذة الطرق بدون أي دفع. */
    void leavePay(AccessibilityNodeInfo root) {
        if (System.currentTimeMillis() - lastAction < 1300) return;
        if (!isPayPage(root) && isPayPopup(root)) {
            AccessibilityNodeInfo c = find(root, new String[]{"Cancel", "إلغاء", "الغاء"});
            if (c != null) { log("إلغاء نافذة طرق الدفع"); if (!click(c)) tap(c); acted(); return; }
        }
        log("رجوع من شاشة الدفع"); wBack();
    }

    void toBack(boolean retry) {
        balRetry = retry; step = S_BACK; backSince = System.currentTimeMillis(); jobStart = backSince;
        lastAction = backSince - 900;
    }

    /** بعد كل دفعة: نرجع لصفحة العدادات ثم ندخل الدفعة التالية مباشرة. */
    void backStep(AccessibilityNodeInfo root) {
        long now = System.currentTimeMillis(), age = now - backSince;
        boolean pay = root != null && (isPayPage(root) || isPayPopup(root));
        if (pay && age < 15000) { leavePay(root); return; }
        if (root != null && now - lastAction < 1000) return;
        boolean ready = root != null && find(root, ADD) != null && meterField(root) != null;
        if (!ready && age < 4000) return;
        jobStart = now;
        if (balRetry && jobMeters != null && !jobMeters.isEmpty()) { log("أعيد نفس الدفعة"); reset = true; return; }
        List<String> next = new ArrayList<>(balLeft);
        next.addAll(balQueue);
        balLeft = new ArrayList<>();
        if (jobMeters != null) for (String m : jobMeters) {
            boolean got; synchronized (balRes) { got = balRes.containsKey(m); }
            if (!got && balSkip.add(m)) next.add(m);   // محاولة ثانية واحدة في الآخر
        }
        if (!balSplit.isEmpty() && balBad < 2) {
            balQueue = next; jobMeters = balSplit.remove(0); balTry = 0;
            log("جزء من الدفعة: " + jobMeters); reset = true; return;
        }
        if (next.isEmpty() || balBad >= 2) { endBalance(); return; }
        int n = Math.min(balMax, next.size());
        jobMeters = new ArrayList<>(next.subList(0, n));
        balQueue = new ArrayList<>(next.subList(n, next.size()));
        balTry = 0;
        log("الدفعة التالية: " + jobMeters);
        reset = true;
    }

    void endBalance() {
        int got; synchronized (balRes) { got = balRes.size(); }
        balOk = got > 0; balDone = true; jobMeters = null; jobAmount = null; step = S_NAV;
        log("انتهى فحص الأرصدة: " + got + " من " + balTotal);
        Toast.makeText(this, "سداد: قُرئ رصيد " + got + " من " + balTotal + " عداد", Toast.LENGTH_LONG).show();
        homeTries = 6; homeAt = 0;
    }

    /** يرجع لتطبيق سداد من نفسه، ويعيد المحاولة حتى يظهر فعلاً. */
    void goHome() {
        if ((balDone || !balMode) && waterAcc == null) banner(null);
        if (homeTries <= 0) return;
        if (MainActivity.front) { homeTries = 0; return; }
        long now = System.currentTimeMillis();
        if (now - homeAt < 1500) return;
        homeAt = now; homeTries--;
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(i);
        } catch (Exception e) { log("تعذّر الرجوع لسداد: " + e); }
    }

    /** شريط صغير أعلى الشاشة أثناء الفحص: يبيّن التقدم ويمنع انطفاء الشاشة، ولا يستقبل اللمس. */
    android.widget.TextView bar = null;
    void banner(String t) {
        try {
            android.view.WindowManager wm = (android.view.WindowManager) getSystemService(WINDOW_SERVICE);
            if (t == null) { if (bar != null) { wm.removeView(bar); bar = null; } return; }
            if (bar == null) {
                bar = new android.widget.TextView(this);
                bar.setTextColor(0xFFFFFFFF); bar.setBackgroundColor(0xE61D6F72); bar.setTextSize(13);
                bar.setGravity(android.view.Gravity.CENTER); bar.setPadding(20, 8, 20, 8);
                bar.setImportantForAccessibility(android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                android.view.WindowManager.LayoutParams lp = new android.view.WindowManager.LayoutParams(
                        android.view.WindowManager.LayoutParams.MATCH_PARENT, android.view.WindowManager.LayoutParams.WRAP_CONTENT,
                        android.view.WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                        android.view.WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | android.view.WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                | android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                        android.graphics.PixelFormat.TRANSLUCENT);
                lp.gravity = android.view.Gravity.TOP;
                wm.addView(bar, lp);
            }
            if (!t.contentEquals(bar.getText())) bar.setText(t);
        } catch (Exception e) { bar = null; }
    }

    public static synchronized String balJson() {
        StringBuilder b = new StringBuilder("{\"running\":").append(balMode && !balDone && jobMeters != null)
                .append(",\"seq\":").append(balSeq).append(",\"done\":").append(balDone).append(",\"ok\":").append(balOk)
                .append(",\"note\":\"").append(balNote.replace("\\", "/").replace("\"", "'")).append("\",\"stage\":\"").append(balStage).append("\",\"rows\":[");
        synchronized (balRes) {
            int i = 0;
            for (java.util.Map.Entry<String, String[]> e : balRes.entrySet()) {
                if (i++ > 0) b.append(',');
                b.append("[\"").append(e.getKey()).append("\",\"").append(e.getValue()[0].replace("\\", "/").replace("\"", "'"))
                        .append("\",\"").append(e.getValue()[1]).append("\"]");
            }
        }
        b.append("],\"max\":").append(balMax).append(",\"left\":[");
        List<String> lf = balLeft;
        for (int i = 0; i < lf.size(); i++) { if (i > 0) b.append(','); b.append('"').append(lf.get(i)).append('"'); }
        b.append("],\"post\":[");
        String[] ps = balPost.toArray(new String[0]);
        for (int i = 0; i < ps.length; i++) { if (i > 0) b.append(','); b.append('"').append(ps[i]).append('"'); }
        return b.append("]}").toString();
    }

    void balFail(String why) {
        balNote = why;
        log("الأرصدة: " + why);
        try { AccessibilityNodeInfo r = getRootInActiveWindow(); if (r != null) dump(r); } catch (Exception e) { }
        if (jobMeters == null) return;
        if (balTry++ < 1) toBack(true);
        else if (jobMeters.size() > 1 && balSplits < 3) { balSplits++; splitBatch(false); }
        else { balBad++; toBack(false); }
    }

    long lastPayPick = 0; boolean balCleaned = false; int balCleanTaps = 0; long cleanTapAt = 0; int cleanMiss = 0, cleanSame = 0, cleanLeft = 999, oldSel = -1, payPicks = 0;
    void balStep(AccessibilityNodeInfo root) {
        long now = System.currentTimeMillis();
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        if (postAt == 0) for (AccessibilityNodeInfo n : l) if (n.isVisibleToUser() && isPostpaid(label(n)) && label(n).matches("(?is).*(top.?up|can.?not|لا يمكن).*")) { postAt = now; break; }
        if (postAt > 0) {
            postAt = 0;
            // لا نصدّق الرفض من أول مرة: الدفعة الأولى والحساب المنفرد يُعاد كل منهما مرة قبل الحكم
            if ((jobMeters.size() == 1 || balSplit.isEmpty()) && postRetried.add(jobMeters.toString())) { log("رسالة آجل — أعيد المحاولة للتأكد: " + jobMeters); toBack(true); }
            else splitBatch(true);
            return;
        }
        if (!isPayPage(root)) {
            if (isPayPopup(root)) {
                AccessibilityNodeInfo card = cardOption(root);
                if (card == null) {
                    if (popSince == 0) popSince = now;
                    if (now - popSince < 2500) return;
                    if (popScrolls < 3 && scrollDown(root)) { popScrolls++; popSince = now; log("أمرر نافذة الدفع بحثاً عن البطاقة الجديدة"); return; }
                    log("لا يوجد خيار بطاقة جديدة في النافذة — ألغيها وأوقف الفحص (لا ألمس البطاقات المحفوظة)"); dump(root);
                    balNote = "نافذة الدفع لا تعرض خيار بطاقة جديدة، فتوقف الفحص حفاظاً على البطاقات المحفوظة (الظاهر: " + seenOptions(root) + ")";
                    log(balNote);
                    balQueue = new ArrayList<>(); balSplit.clear(); balLeft = new ArrayList<>(); jobMeters = new ArrayList<>();
                    toBack(false); return;
                }
                // شاشة الرصيد لا تظهر إلا بعد اختيار بطاقة جديدة من هذه النافذة. هذا انتقال فقط؛ لا نضغط أي زر دفع/تأكيد بعدها.
                Rect cr = new Rect(); card.getBoundsInScreen(cr);
                if (!cr.toShortString().equals(popAt)) { popAt = cr.toShortString(); popSince = now; return; }   // النافذة ما زالت تتحرك
                if (now - popSince < 700 || now - lastPayPick < 5000) return;
                if (payPicks >= 4) { balFail("نافذة طرق الدفع تتكرر"); return; }
                boolean ok = payPicks % 2 == 0 && pressOnly(card, true);
                if (!ok) tap(card);   // وسط زر البطاقة الجديدة نفسه، بعد ثبات النافذة
                lastPayPick = now; payPicks++; acted(); balSince = now;
                log("اختيار بطاقة جديدة للوصول لشاشة الرصيد (قراءة فقط) — محاولة " + payPicks);
                return;
            }
            popAt = ""; popSince = 0;
            // لا نعيد Proceed إلا إذا كانت النافذة مغلقة فعلاً
            if (now - balSince > 9000 && balProceed < 3) {
                AccessibilityNodeInfo c = find(root, CONTINUE);
                if (c != null) { log("أعيد Proceed"); pressOnly(c, false); acted(); balProceed++; balSince = now; return; }
            }
            if (now - balSince > 45000) balFail("ما وصلت لشاشة الدفع (Transaction Details)");
            return;
        }
        // شاشة Payment: اقرأ كل بطاقة (NAMASUPPLY رقم ← الاسم؛ Balance)
        String cur = null; boolean expectNum = false; int before;
        synchronized (balRes) { before = balRes.size(); }
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser()) continue;
            String t = label(n);
            Matcher m = NAMA.matcher(t);
            if (m.find()) { cur = m.group(1); expectNum = false; }
            else if (t.toUpperCase(Locale.ROOT).contains("NAMASUPPLY")) expectNum = true;
            else if (expectNum && t.trim().matches("\\d{6,12}")) { cur = t.trim(); expectNum = false; }
            else { Matcher k = METER.matcher(t); if (k.find() && jobMeters.contains(norm(k.group()))) { cur = k.group(); expectNum = false; } }
            cur = norm(cur);
            Matcher b = BAL.matcher(t);
            if (b.find() && cur != null) {
                String nm = t.substring(0, b.start()).replaceAll("[;؛:\\s]+$", "").trim();
                synchronized (balRes) { if (!balRes.containsKey(cur)) { balRes.put(cur, new String[]{nm, b.group(1)}); log("رصيد " + cur + " = " + b.group(1)); } }
                cur = null;
            }
        }
        int have = 0; synchronized (balRes) { for (String k : balRes.keySet()) if (jobMeters.contains(k)) have++; }
        int want = new java.util.HashSet<>(jobMeters).size();
        if (have >= want || balScrolls > 30 || balNoNew >= 3) {
            if (have < want) balNote = "قُرئ " + have + " من " + want + " عداد";
            else balBad = 0;
            log("قراءة الدفعة: " + have + " من " + want);
            toBack(false);
            return;
        }
        balNoNew = have == before ? balNoNew + 1 : 0;
        balScrolls++;
        // مرّر لأسفل بمقدار ~30% من الشاشة حتى يظهر اسم البطاقة ورصيدها معاً
        DisplayMetrics dm = getResources().getDisplayMetrics();
        Path path = new Path();
        path.moveTo(dm.widthPixels * 0.5f, dm.heightPixels * 0.68f);
        path.lineTo(dm.widthPixels * 0.5f, dm.heightPixels * 0.40f);
        dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(path, 0, 450)).build(), null, null);
        lastAction = now + 700;
    }

    // =====================================================================
    //  وضع فحص الماء: لكل حساب → كتابة الرقم في خانة البحث → السجل (آخر دفع)
    //  → إجمالي المستحق → أحدث فاتورة. للقراءة فقط، ولا يضغط زر الدفع أبداً.
    // =====================================================================
    static List<String> waterAcc = null;
    static final List<String[]> waterRes = new ArrayList<>();   // acct,status,due,lastDate,lastAmt,invoice,note
    static int wIdx = 0, wSt = 0, wTries = 0;
    static boolean wReset = false;
    static long wAccStart = 0, wStateSince = 0;
    static String wDue = "", wDate = "", wAmt = "", wInv = "", wNote = "";

    static final String[] HIST = {"السجل", "History", "Payment History"};
    static final String[] INV = {"أحدث فاتورة", "Latest Bill", "Latest Invoice", "Last Bill", "Last Invoice"};
    static final String[] DUE = {"إجمالي المبلغ المستحق للدفع", "اجمالي المبلغ المستحق للدفع", "Total Amount Due", "Total Due", "Total Outstanding"};
    static final String[] BAD_ACC = {"غير صحيح", "غير موجود", "invalid", "not found", "no bill", "لا توجد فاتورة", "لا يوجد"};
    static final Pattern DATE = Pattern.compile("(\\d{2})-(\\d{2})-(\\d{4})");
    static final Pattern MONEY = Pattern.compile("([-\\u2212\\u2013\\u2012]?\\(?\\d+\\.\\d{2,4}\\)?-?)");
    /** يحافظ على إشارة السالب (مستحق سالب = رصيد دائن): '-77.063' أو '77.063-' أو '(77.063)' */
    static String signedMoney(String raw) {
        boolean neg = raw.indexOf('-') >= 0 || raw.indexOf('\u2212') >= 0 || raw.indexOf('\u2013') >= 0 || raw.indexOf('\u2012') >= 0 || raw.indexOf('(') >= 0;
        String d = raw.replaceAll("[^0-9.]", "");
        return neg ? "-" + d : d;
    }

    static final int W_NAV = 0, W_TYPE = 1, W_HIST = 2, W_HREAD = 3, W_HBACK = 4, W_DUE = 5, W_DREAD = 6, W_DBACK = 7, W_INV = 8, W_IWAIT = 9, W_IBACK = 10, W_NEXT = 11;

    static boolean wElec = false;
    public static void startElec(String accCsv) { startJob(accCsv, true); }
    public static void startWater(String accCsv) { startJob(accCsv, false); }
    static void startJob(String accCsv, boolean elec) {
        wElec = elec;
        List<String> l = new ArrayList<>();
        for (String m : accCsv.split("[,\\s]+")) if (m.trim().matches("\\d{6,12}") && !l.contains(m.trim())) l.add(m.trim());
        synchronized (waterRes) { waterRes.clear(); }
        jobMeters = null;
        waterAcc = l;
        wIdx = 0; wReset = true; wInvSkip = false; wNoInv = false; invPendAt = 0;
        log((elec ? "فحص الكهرباء" : "فحص الماء") + ": بدء " + l.size() + " حساب");
    }

    static boolean wNoInv = false;
    /** فحص الكهرباء السريع: المستحق وآخر دفع فقط، بدون محاولة فتح الفواتير. */
    public static void startElecQuick(String accCsv) { startJob(accCsv, true); wInvSkip = true; wNoInv = true; log("بدون فواتير"); }

    public static void stopWater() { waterAcc = null; log("فحص الماء: أُوقف يدوياً"); }

    public static synchronized String waterJson() {
        StringBuilder b = new StringBuilder("{\"running\":").append(waterAcc != null)
                .append(",\"idx\":").append(wIdx).append(",\"total\":").append(waterAcc == null ? waterRes.size() : waterAcc.size())
                .append(",\"state\":").append(wSt).append(",\"rows\":[");
        synchronized (waterRes) {
            for (int i = 0; i < waterRes.size(); i++) {
                if (i > 0) b.append(',');
                b.append('[');
                String[] r = waterRes.get(i);
                for (int k = 0; k < r.length; k++) { if (k > 0) b.append(','); b.append('"').append(r[k].replace("\\", "\\\\").replace("\"", "'")).append('"'); }
                b.append(']');
            }
        }
        return b.append("]}").toString();
    }

    static boolean wSawBusy = false;
    void wSet(int st) { wSt = st; wStateSince = System.currentTimeMillis(); wTries = 0; wSawBusy = false; }

    boolean onQuick(AccessibilityNodeInfo root) {
        return find(root, HIST) != null && find(root, INV) != null && meterField(root) != null;
    }

    void wRecord(String status) {
        String acct = waterAcc.get(wIdx);
        synchronized (waterRes) { waterRes.add(new String[]{acct, status, wDue, wDate, wAmt, wInv, wNote}); }
        log("نتيجة " + acct + ": " + status + " | مستحق " + wDue + " | آخر دفع " + wDate + " " + wAmt + " | فاتورة " + wInv + " " + wNote);
        wIdx++;
        wDue = ""; wDate = ""; wAmt = ""; wInv = ""; wNote = "";
        wAccStart = System.currentTimeMillis();
        if (wIdx >= waterAcc.size()) {
            finishWater();
        } else wSet(W_TYPE);
    }

    void finishWater() {
        int n = waterAcc == null ? 0 : waterAcc.size();
        waterAcc = null;
        log("فحص الماء: انتهى (" + n + " حساب)");
        Toast.makeText(this, "سداد: انتهى فحص " + (wElec ? "الكهرباء" : "الماء") + " ✓", Toast.LENGTH_LONG).show();
        try {
            Intent i = new Intent(this, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(i);
        } catch (Exception e) { log("تعذّر الرجوع لسداد: " + e); }
    }

    void launchOneic() {
        try {
            Intent i = getPackageManager().getLaunchIntentForPackage("com.oneic.om");
            if (i != null) { i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); startActivity(i); log("أعدت فتح ONEIC"); }
        } catch (Exception e) { log("تعذّر فتح ONEIC: " + e); }
    }

    void wBack() { performGlobalAction(GLOBAL_ACTION_BACK); acted(); }

    void runWater() {
        if (wReset) { wReset = false; wSet(W_NAV); wAccStart = System.currentTimeMillis(); wDue = ""; wDate = ""; wAmt = ""; wInv = ""; wNote = ""; }
        if (waterAcc == null || wIdx >= waterAcc.size()) return;
        banner("سداد يفحص " + (wElec ? "الكهرباء" : "الماء") + ": " + wIdx + " من " + waterAcc.size() + " — لا تلمس الجوال");
        long now = System.currentTimeMillis();
        AccessibilityNodeInfo root = getRootInActiveWindow();
        boolean inOneic = root != null && root.getPackageName() != null && "com.oneic.om".contentEquals(root.getPackageName());

        // الفاتورة قد تفتح خارج ONEIC: ننتظر ثم نرجع
        if (!inOneic) {
            if (wSt == W_IWAIT && now - wStateSince > (wElec ? 9000 : 4000)) { wSt = W_IBACK; wStateSince = now; wTries = 0; wBack(); return; }
            if (wSt == W_IBACK && now - lastAction > 2500) {
                wTries++;
                if (wTries > 3) { launchOneic(); wTries = 0; } else wBack();
                acted();
            }
            return;
        }
        if (now - lastAction < 900) return;

        // مهلة لكل حساب
        if (wSt != W_NAV && now - wAccStart > (wElec ? 110000 : 70000)) {
            dump(root);
            wNote = "انتهت المهلة عند الخطوة " + wSt;
            log("مهلة الحساب " + waterAcc.get(wIdx) + " عند الخطوة " + wSt);
            wRecord("تعذّر");
            if (!onQuick(root)) wBack();
            return;
        }
        if (wSt == W_NAV && now - wAccStart > 60000) {
            dump(root);
            Toast.makeText(this, "سداد: ما وصلت لصفحة الدفع السريع", Toast.LENGTH_LONG).show();
            waterAcc = null; log("فحص الماء: فشل التنقل"); return;
        }

        String acct = waterAcc.get(wIdx);
        boolean quick = onQuick(root);

        switch (wSt) {
            case W_NAV: {
                if (quick) { selectWaterTab(root); wSet(W_TYPE); return; }
                AccessibilityNodeInfo qp = findWide(root, QUICK_PAY);
                if (qp != null) { if (tap(qp) || click(qp)) acted(); return; }
                AccessibilityNodeInfo wt = find(root, wElec ? ELECTRICITY : WATER);
                if (wt != null) { if (click(wt)) acted(); }
                return;
            }
            case W_TYPE: {
                if (!quick) { if (now - wStateSince > 4000) wBack(); return; }
                AccessibilityNodeInfo f = meterField(root);
                if (f.getText() != null && f.getText().toString().replaceAll("\\D", "").equals(acct)) { wSet(W_HIST); return; }
                if (wTries++ > 5) { wNote = "تعذّرت كتابة الرقم"; wRecord("تعذّر"); return; }
                setText(f, acct);
                acted();
                return;
            }
            case W_HIST: {
                AccessibilityNodeInfo b = find(root, HIST);
                if (!quick || b == null) return;
                if (click(b)) { acted(); wSet(W_HREAD); }
                return;
            }
            case W_HREAD: {
                List<AccessibilityNodeInfo> l = new ArrayList<>();
                all(root, l);
                String bestDate = null; long bestKey = -1; String bestAmt = "";
                List<Object[]> dates = new ArrayList<>();
                for (AccessibilityNodeInfo n : l) {
                    if (!n.isVisibleToUser()) continue;
                    Matcher m = DATE.matcher(label(n));
                    if (m.find()) { Rect r = new Rect(); n.getBoundsInScreen(r); dates.add(new Object[]{m.group(), r, Long.parseLong(m.group(3) + m.group(2) + m.group(1))}); }
                }
                if (!dates.isEmpty()) {
                    for (Object[] d : dates) if ((Long) d[2] > bestKey) { bestKey = (Long) d[2]; bestDate = (String) d[0];
                        Rect dr = (Rect) d[1]; bestAmt = "";
                        for (AccessibilityNodeInfo n : l) {
                            if (!n.isVisibleToUser()) continue;
                            String lb = label(n);
                            if (!lb.matches("\\d+\\.\\d{3}")) continue;
                            Rect r = new Rect(); n.getBoundsInScreen(r);
                            if (Math.abs(r.centerY() - dr.centerY()) < Math.max(20, dr.height())) { bestAmt = lb; break; }
                        }
                    }
                    wDate = bestDate.replace('-', '/'); wAmt = bestAmt;
                    wSet(W_HBACK); wBack(); return;
                }
                if (anyLabel(root, BAD_ACC) || now - wStateSince > 12000) {
                    if (wTries == 0) dump(root);
                    wNote = anyLabel(root, BAD_ACC) ? "الحساب غير موجود أو بلا بيانات" : "لا يوجد سجل دفعات";
                    wDate = "—";
                    wSet(W_HBACK); wBack();
                }
                return;
            }
            case W_HBACK: {
                if (quick) { wSet(W_DUE); return; }
                if (now - wStateSince > 3500) { wBack(); wStateSince = now; }
                return;
            }
            case W_DUE: {
                if (!quick) return;
                AccessibilityNodeInfo b = find(root, DUE);
                if (b == null) return;
                if (click(b)) { acted(); wSet(W_DREAD); }
                return;
            }
            case W_DREAD: {
                String v = readDue(root);
                if (v != null) { wDue = v; wSet(W_DBACK); wBack(); return; }
                if (now - wStateSince > 9000) {
                    dump(root);
                    wNote = (wNote.isEmpty() ? "" : wNote + "؛ ") + "تعذّرت قراءة المستحق";
                    wSet(W_DBACK); wBack();
                }
                return;
            }
            case W_DBACK: {
                if (quick) { if (wElec && wInvSkip) { wInv = wNoInv ? "بدون" : "لم تنزل بعد"; wSet(W_NEXT); } else wSet(W_INV); return; }
                if (now - wStateSince > 3500) { wBack(); wStateSince = now; }
                return;
            }
            case W_INV: {
                if (!quick) return;
                AccessibilityNodeInfo b = find(root, INV);
                if (b == null) return;
                if (click(b)) { acted(); wInv = "فُتحت"; wSet(W_IWAIT); }
                return;
            }
            case W_IWAIT: {
                if (wElec) {
                    // الفاتورة قد لا تكون صدرت: ONEIC يدور ~25 ثانية ثم يقول "الفاتورة في صدد الإصدار"
                    // أثناء الدوران قد تختفي أزرار الصفحة (quick=false): لا نضغط رجوع، وننتظر.
                    boolean pend = invPendAt > wStateSince - 1000 || anyLabel(root, PENDING);
                    if (!quick) wSawBusy = true;
                    if (pend || (quick && wSawBusy && now - wStateSince > 3000) || (quick && now - wStateSince > 45000)) {
                        wInv = "لم تنزل بعد"; wInvSkip = true;
                        log("الفاتورة لم تنزل بعد — أكمل البيانات بدون الفواتير لباقي الملف");
                        wSet(quick ? W_NEXT : W_IBACK);
                        return;
                    }
                    // ما زالت خارج الصفحة بعد 40 ثانية: غالبًا فُتحت الفاتورة نفسها، نرجع
                    if (!quick && now - wStateSince > 40000) { wBack(); wSet(W_IBACK); }
                    return;
                }
                if (quick && (invPendAt > wStateSince - 1000 || anyLabel(root, PENDING))) { wInv = "لم تنزل بعد"; wSet(W_NEXT); return; }
                if (quick && now - wStateSince > 9000) { wInv = "لم تُفتح"; wSet(W_NEXT); return; }
                if (!quick && now - wStateSince > 6000) { wBack(); wSet(W_IBACK); }
                return;
            }
            case W_IBACK: {
                if (quick) { wSet(W_NEXT); return; }
                if (now - wStateSince > 3500) { wBack(); wStateSince = now; }
                return;
            }
            case W_NEXT: {
                String st = !wDue.isEmpty() ? "تم" : "ناقص";
                wRecord(st);
                return;
            }
        }
    }

    /** اختيار تبويب المياه في صفحة الدفع السريع إن لم يكن مختاراً. */
    void selectWaterTab(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser() || !matches(label(n), wElec ? ELECTRICITY : WATER)) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (r.top < screenW() * 0.7 && !isOn(n)) { click(n); acted(); return; }
        }
    }

    /** إجمالي المبلغ المستحق من نافذة "التفاصيل": الرقم بجانب عبارة "إجمالي المبلغ المستحق للدفع". */
    String readDue(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        boolean dialog = false;
        for (AccessibilityNodeInfo n : l) { String t = label(n); if (n.isVisibleToUser() && (t.equals("التفاصيل") || t.equalsIgnoreCase("Details"))) dialog = true; }
        if (!dialog) return null;
        AccessibilityNodeInfo key = null;
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser()) continue;
            String t = label(n);
            if (matchesLoose(t, DUE) && !n.isClickable()) {
                Matcher m = MONEY.matcher(t);
                if (m.find()) return signedMoney(m.group(1));
                key = n;
            }
        }
        if (key == null) return null;
        Rect kr = new Rect(); key.getBoundsInScreen(kr);
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser() || n == key) continue;
            Matcher m = MONEY.matcher(label(n));
            if (!m.find()) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (Math.abs(r.centerY() - kr.centerY()) < Math.max(30, kr.height())) return signedMoney(m.group(1));
        }
        return null;
    }

    static boolean matchesLoose(String t, String[] keys) {
        String x = t.toLowerCase(Locale.ROOT);
        for (String k : keys) if (x.contains(k.toLowerCase(Locale.ROOT))) return true;
        return false;
    }

    void acted() { lastAction = System.currentTimeMillis(); }

    /** Any node (toast/snackbar/dialog text) containing one of the keys. */
    static boolean anyLabel(AccessibilityNodeInfo root, String[] keys) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            String t = label(n).toLowerCase(Locale.ROOT);
            if (t.isEmpty() || t.length() > 200) continue;
            for (String k : keys) if (t.contains(k.toLowerCase(Locale.ROOT))) return true;
        }
        return false;
    }

    // ---------- screen helpers ----------

    static String label(AccessibilityNodeInfo n) {
        StringBuilder b = new StringBuilder();
        if (n.getText() != null) b.append(n.getText()).append(' ');
        if (n.getContentDescription() != null) b.append(n.getContentDescription()).append(' ');
        if (android.os.Build.VERSION.SDK_INT >= 26 && n.getHintText() != null) b.append(n.getHintText());
        return clean(b.toString());
    }

    static String clean(String s) {
        return s.replaceAll("[\\u200B-\\u200F\\u2060\\uFEFF\\u061C\\u202A-\\u202E]", "").replaceAll("\\s+", " ").trim();
    }

    static boolean matches(String txt, String[] keys) {
        if (txt.isEmpty()) return false;
        String t = txt.toLowerCase(Locale.ROOT);
        for (String k : keys) {
            String kk = k.toLowerCase(Locale.ROOT);
            if (t.equals(kk) || t.startsWith(kk + " ") || (t.contains(kk) && t.length() < kk.length() + 25)) return true;
        }
        return false;
    }

    static void all(AccessibilityNodeInfo n, List<AccessibilityNodeInfo> out) {
        if (n == null) return;
        out.add(n);
        for (int i = 0; i < n.getChildCount(); i++) all(n.getChild(i), out);
    }

    static AccessibilityNodeInfo find(AccessibilityNodeInfo root, String[] keys) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) if (n.isVisibleToUser() && matches(label(n), keys)) return n;
        return null;
    }

    int screenW() {
        DisplayMetrics dm = getResources().getDisplayMetrics();
        return dm.widthPixels;
    }

    /** Rows of the bottom sheet span almost the whole width (unlike the side drawer). */
    AccessibilityNodeInfo findWide(AccessibilityNodeInfo root, String[] keys) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        int w = screenW();
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser() || !matches(label(n), keys)) continue;
            AccessibilityNodeInfo p = n;
            for (int i = 0; i < 4 && p != null; i++) {
                Rect r = new Rect(); p.getBoundsInScreen(r);
                if (r.width() > w * 0.8 && r.height() < w * 0.5) return p;
                p = p.getParent();
            }
        }
        return null;
    }

    static List<AccessibilityNodeInfo> edits(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>(), out = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            CharSequence c = n.getClassName();
            if (n.isVisibleToUser() && (n.isEditable() || (c != null && c.toString().contains("EditText")))) out.add(n);
        }
        return out;
    }

    /** The meter field is the top-most text field on the recharge screen. */
    static AccessibilityNodeInfo meterField(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> e = edits(root);
        AccessibilityNodeInfo best = null; int top = Integer.MAX_VALUE;
        for (AccessibilityNodeInfo n : e) {
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (r.top < top) { top = r.top; best = n; }
        }
        return best;
    }

    static AccessibilityNodeInfo amountField(AccessibilityNodeInfo root, AccessibilityNodeInfo meter) {
        Rect mr = new Rect(); if (meter != null) meter.getBoundsInScreen(mr);
        for (AccessibilityNodeInfo n : edits(root)) {
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (meter != null && r.equals(mr)) continue;
            return n;
        }
        return null;
    }

    /** A short number (the amount) in the middle of the screen, below the meter field. */
    static AccessibilityNodeInfo amountTapTarget(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            String lb = label(n);
            if (n.isVisibleToUser() && lb.matches("\\d{1,4}(\\.\\d+)?")) return n;
        }
        return null;
    }

    static final Pattern METER = Pattern.compile("\\d{8,12}");

    static boolean chipExists(AccessibilityNodeInfo root, String m, AccessibilityNodeInfo field) {
        Rect fr = new Rect(); if (field != null) field.getBoundsInScreen(fr);
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            if (n.isEditable()) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (field != null && Rect.intersects(r, fr) && r.height() < fr.height() * 2) continue;
            String lb = label(n);
            if (lb.contains(m)) return true;
            Matcher mt = METER.matcher(lb);
            if (mt.find() && m.equals(norm(mt.group()))) return true;
        }
        return false;
    }

    List<String> extraChips(AccessibilityNodeInfo root, AccessibilityNodeInfo field) {
        List<String> out = new ArrayList<>();
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            if (n.isEditable()) continue;
            Matcher mt = METER.matcher(label(n));
            while (mt.find()) {
                String v = mt.group();
                if (jobMeters != null && !jobMeters.contains(v) && !out.contains(v)) out.add(v);
            }
        }
        return out;
    }




    /** "( 3 Prepaid IDs has been selected )" → 3 ; -1 if not found. */
    static int selectedCount(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        AccessibilityNodeInfo sel = null;
        for (AccessibilityNodeInfo n : l) {
            String t = label(n).toLowerCase(Locale.ROOT);
            if (t.length() < 80 && (t.contains("selected") || t.contains("تم تحديد") || t.contains("محدد"))) {
                if (METER.matcher(t).find()) continue;
                Matcher mt = Pattern.compile("(\\d+)").matcher(t);
                if (mt.find()) return Integer.parseInt(mt.group(1));
                sel = n;
                break;
            }
        }
        if (sel == null) return -1;
        Rect sr = new Rect(); sel.getBoundsInScreen(sr);
        for (AccessibilityNodeInfo n : l) {
            String lb = label(n);
            if (!lb.matches("\\d{1,3}")) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (Math.abs(r.centerY() - sr.centerY()) < sr.height()) return Integer.parseInt(lb);
        }
        return -1;
    }

    // ---------- amount stepper ----------

    /** The amount: a plain number shown between two image buttons (− and +). */
    static AccessibilityNodeInfo amountValue(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser() || n.isEditable()) continue;
            String lb = label(n);
            if (!lb.matches("\\d{1,4}(\\.\\d+)?")) continue;
            if (stepper(root, n) != null) return n;
        }
        return null;
    }

    /** [minus, plus]: clickable icons on the same row, left and right of the value. */
    static AccessibilityNodeInfo[] stepper(AccessibilityNodeInfo root, AccessibilityNodeInfo val) {
        Rect vr = new Rect(); val.getBoundsInScreen(vr);
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        AccessibilityNodeInfo left = null, right = null;
        for (AccessibilityNodeInfo n : l) {
            if (!n.isVisibleToUser() || !n.isClickable() || n == val) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (Math.abs(r.centerY() - vr.centerY()) > vr.height() / 2) continue;
            if (r.width() > vr.width() * 2) continue;
            if (r.right <= vr.left + 5 && (left == null || r.right > boundsRight(left))) left = n;
            if (r.left >= vr.right - 5 && (right == null || r.left < boundsLeft(right))) right = n;
        }
        if (left == null || right == null) return null;
        return new AccessibilityNodeInfo[]{left, right};
    }

    static int boundsRight(AccessibilityNodeInfo n) { Rect r = new Rect(); n.getBoundsInScreen(r); return r.right; }
    static int boundsLeft(AccessibilityNodeInfo n) { Rect r = new Rect(); n.getBoundsInScreen(r); return r.left; }

    // ---------- chips ----------

    static String meterOf(AccessibilityNodeInfo n) {
        Matcher mt = METER.matcher(label(n));
        return mt.find() ? mt.group() : null;
    }

    /** Smallest non-editable node that shows the meter number (the chip), lifted to its clickable container. */
    static AccessibilityNodeInfo chip(AccessibilityNodeInfo root, String m, AccessibilityNodeInfo field) {
        for (AccessibilityNodeInfo c : allChips(root, field)) { String v = meterOf(c); if (m.equals(v) || m.equals(norm(v))) return c; }
        return null;
    }

    static List<AccessibilityNodeInfo> allChips(AccessibilityNodeInfo root, AccessibilityNodeInfo field) {
        Rect fr = new Rect(); if (field != null) field.getBoundsInScreen(fr);
        List<AccessibilityNodeInfo> l = new ArrayList<>(), out = new ArrayList<>();
        all(root, l);
        List<String> seen = new ArrayList<>();
        for (AccessibilityNodeInfo n : l) {
            if (n.isEditable()) continue;
            String lb = label(n);
            Matcher mt = METER.matcher(lb);
            if (!mt.find()) continue;
            if (lb.length() > 120) continue; // container listing many chips
            Rect r = new Rect(); n.getBoundsInScreen(r);
            if (field != null && Rect.intersects(r, fr) && r.height() < fr.height() * 2) continue;
            String v = mt.group();
            if (seen.contains(v)) continue;
            seen.add(v);
            AccessibilityNodeInfo p = n;
            for (int i = 0; i < 3 && p != null && !p.isClickable() && !p.isCheckable(); i++) p = p.getParent();
            out.add(p != null && (p.isClickable() || p.isCheckable()) ? p : n);
        }
        return out;
    }

    static boolean isOn(AccessibilityNodeInfo c) {
        if (c.isChecked() || c.isSelected()) return true;
        String lb = label(c).toLowerCase(Locale.ROOT);
        if (lb.contains("selected") && !lb.contains("not selected") && !lb.contains("unselected")) return true;
        if (lb.contains("محدد") && !lb.contains("غير محدد")) return true;
        for (int i = 0; i < c.getChildCount(); i++) {
            AccessibilityNodeInfo k = c.getChild(i);
            if (k != null && (k.isChecked() || k.isSelected())) return true;
        }
        return false;
    }

    static void dump(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> l = new ArrayList<>();
        all(root, l);
        StringBuilder b = new StringBuilder();
        int k = 0;
        for (AccessibilityNodeInfo n : l) {
            String lb = label(n);
            CharSequence c = n.getClassName();
            boolean ed = n.isEditable();
            if (lb.isEmpty() && !ed && !n.isClickable()) continue;
            Rect r = new Rect(); n.getBoundsInScreen(r);
            b.append(c == null ? "?" : c.toString().replace("android.widget.", "").replace("android.view.", ""))
                    .append(n.isClickable() ? " [click]" : "").append(ed ? " [edit]" : "").append(n.isCheckable() ? " [checkable]" : "").append(n.isChecked() ? " [checked]" : "").append(n.isSelected() ? " [selected]" : "")
                    .append(n.isVisibleToUser() ? "" : " [hidden]")
                    .append(" \"").append(lb.length() > 60 ? lb.substring(0, 60) : lb).append("\" ")
                    .append(r.toShortString()).append('\n');
            if (++k > 200) break;
        }
        lastDump = b.toString();
    }

    // ---------- actions ----------

    boolean setText(AccessibilityNodeInfo n, String text) {
        n.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
        n.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        Bundle a = new Bundle();
        a.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
        boolean ok = n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, a);
        log("كتابة \"" + text + "\": " + (ok ? "نجح" : "فشل"));
        return ok;
    }

    boolean tap(AccessibilityNodeInfo n) {
        Rect r = new Rect();
        n.getBoundsInScreen(r);
        if (r.isEmpty()) return false;
        log("لمس \"" + label(n) + "\" عند " + r.centerX() + "," + r.centerY());
        Path path = new Path();
        path.moveTo(r.centerX(), r.centerY());
        GestureDescription g = new GestureDescription.Builder()
                .addStroke(new GestureDescription.StrokeDescription(path, 0, 60)).build();
        return dispatchGesture(g, null, null);
    }

    boolean longPress(AccessibilityNodeInfo n) {
        Rect r = new Rect();
        n.getBoundsInScreen(r);
        if (r.isEmpty()) return false;
        log("ضغط مطوّل \"" + label(n) + "\"");
        Path path = new Path();
        path.moveTo(r.centerX(), r.centerY());
        return dispatchGesture(new GestureDescription.Builder().addStroke(new GestureDescription.StrokeDescription(path, 0, 900)).build(), null, null);
    }

    boolean longClick(AccessibilityNodeInfo n) {
        AccessibilityNodeInfo p = n;
        for (int i = 0; i < 6 && p != null; i++) {
            if (p.isLongClickable() && p.performAction(AccessibilityNodeInfo.ACTION_LONG_CLICK)) return true;
            p = p.getParent();
        }
        return false;
    }

    boolean click(AccessibilityNodeInfo n) {
        log("ضغط: \"" + label(n) + "\"");
        AccessibilityNodeInfo p = n;
        for (int i = 0; i < 6 && p != null; i++) {
            if (p.isClickable() && p.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
            p = p.getParent();
        }
        return tap(n);
    }
}

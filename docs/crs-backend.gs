/* ملف مولَّد — عدّل crs-rules.js و docs/crs-backend-main.gs ثم أعد البناء */
/* مركز الحجوزات وخدمة العملاء — القواعد (بدون واجهة)
   هذا الملف نفسه يُنسخ داخل الخادم (docs/crs-backend.gs) حتى تكون القواعد واحدة في المتصفح والخادم. */
var CRSR = (function () {
  'use strict';

  /* ---------- التواريخ (بتوقيت الجهاز، أي مسقط) ---------- */
  function pd(s) { var p = String(s).split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fd(ms) { return new Date(ms).toISOString().slice(0, 10); }
  function add(s, n) { return fd(pd(s) + n * 864e5); }
  function today(ms) { var d = new Date(ms == null ? Date.now() : ms); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function nights(a, b) { var o = [], x = pd(a), y = pd(b); for (; x < y; x += 864e5) o.push(fd(x)); return o; }
  function nn(a, b) { return Math.max(0, Math.round((pd(b) - pd(a)) / 864e5)); }
  function r3(n) { return Math.round((+n || 0) * 1000) / 1000; }

  /* ---------- الإعدادات الافتراضية ---------- */
  var STATUS = {
    hold: 'مؤقت — بانتظار العربون', confirmed: 'مؤكد', 'in': 'مقيم', out: 'غادر',
    cancelled: 'ملغى', noshow: 'لم يحضر', expired: 'انتهت مهلة العربون'
  };
  var ACTIVE = ['hold', 'confirmed', 'in'];
  var CHANNELS = { whatsapp: 'واتساب', chatbot: 'الشات بوت', call: 'اتصال', booking: 'Booking.com', web: 'الموقع', walkin: 'حضور مباشر', agency: 'مكتب سفريات', corporate: 'شركة / جهة' };
  var ROLES = { gm: 'المدير العام', admin: 'مدير النظام', cc: 'الكول سنتر', rcp: 'الاستقبال', acc: 'الحسابات', sup: 'المشرف' };

  function defaults() {
    return {
      demo: false,
      company: { name: 'نسائم صلالة للشقق المفروشة', slogan: 'حيث تسكن الراحة', site: 'nassayem.com', phone: '99551237' },
      branches: [],            /* [{id,n,en,phone,map,types:[{id,n,en,units:['101',..],photos:[url]}]}] */
      rates: [],               /* [{id,b:'*'|branchId,t:'*'|typeId,from,to,rate,min,label}] */
      depositPct: 30, holdHours: 24, escSupHours: 1, escalateHours: 3, leadSlaMin: 30, remindBeforeHoldEnd: 2, remind1H: 1, remind2H: 6,
      cancelGraceHours: 24, cancelPolicy: [{ d: 7, p: 0 }, { d: 3, p: 25 }, { d: 1, p: 50 }, { d: 0, p: 100 }],
      season: { from: '', to: '' },
      lostReasons: ['السعر مرتفع', 'لا توجد وحدات متاحة', 'يريد إيجاراً شهرياً أو سنوياً', 'وجد مكاناً آخر', 'الموقع غير مناسب', 'أجّل السفر', 'لم يرد على المتابعة', 'لم يثق في الدفع', 'أخرى'],
      complaintCats: [
        { n: 'تكييف', urgent: true }, { n: 'ماء', urgent: true }, { n: 'كهرباء', urgent: true },
        { n: 'نظافة' }, { n: 'إنترنت' }, { n: 'أثاث وأجهزة' }, { n: 'إزعاج' }, { n: 'دفع وفواتير' }, { n: 'تعامل موظف' }, { n: 'الشقة غير الصور' }, { n: 'أخرى' }
      ],
      loyalty: { pointPerNight: 1, pointValue: 0.5, referralPerNight: 0.5, brokerPct: 10 },
      payLink: '',             /* مثال: https://pay.example.com/?amount={amount}&ref={code} */
      waNumbers: [{ id: 'bot', n: 'رقم الشات بوت' }, { id: 'admin', n: 'رقم الإدارة' }],
      users: {},               /* {"اسم المستخدم":"cc"} لتحديد دور المستخدم داخل النظام */
      replies: null
    };
  }

  /* ---------- الوحدات والسعة ---------- */
  function branch(S, id) { for (var i = 0; i < S.settings.branches.length; i++) if (S.settings.branches[i].id === id) return S.settings.branches[i]; return null; }
  function type(S, b, t) { var B = branch(S, b); if (!B) return null; for (var i = 0; i < B.types.length; i++) if (B.types[i].id === t) return B.types[i]; return null; }
  function unitState(S, b, u) { return ((S.units || {})[b] || {})[u] || 'ready'; }
  function capacity(S, b, t) {
    var T = type(S, b, t); if (!T) return 0;
    return (T.units || []).filter(function (u) { return unitState(S, b, u) !== 'blocked'; }).length;
  }
  function used(S, b, t, night, exceptId) {
    var n = 0;
    (S.bookings || []).forEach(function (k) {
      if (k.id === exceptId || k.branch !== b || k.type !== t || ACTIVE.indexOf(k.status) < 0) return;
      if (k.from <= night && night < k.to) n++;
    });
    return n;
  }
  /* أقل عدد وحدات فاضية خلال كل الليالي */
  function free(S, b, t, from, to, exceptId) {
    var cap = capacity(S, b, t), ns = nights(from, to), min = cap, per = [];
    ns.forEach(function (d) { var f = cap - used(S, b, t, d, exceptId); per.push({ d: d, f: f }); if (f < min) min = f; });
    return { cap: cap, min: ns.length ? min : cap, per: per };
  }

  /* ---------- الأسعار ---------- */
  function pick(S, b, t, d) {
    var best = null;
    (S.settings.rates || []).forEach(function (r) {
      if ((r.b !== '*' && r.b !== b) || (r.t !== '*' && r.t !== t) || d < r.from || d > r.to) return;
      var sc = (r.b !== '*' ? 100 : 0) + (r.t !== '*' ? 10 : 0) - (pd(r.to) - pd(r.from)) / 864e5 / 10000;
      if (!best || sc > best.sc) best = { r: r, sc: sc };
    });
    return best && best.r;
  }
  function price(S, b, t, from, to) {
    var ns = nights(from, to); if (!ns.length) return { err: 'تاريخ المغادرة يجب أن يكون بعد تاريخ الوصول' };
    var miss = [], sub = 0, min = 0, groups = [];
    ns.forEach(function (d) {
      var r = pick(S, b, t, d); if (!r) { miss.push(d); return; }
      sub += +r.rate; min += +(r.min || r.rate);
      var g = groups[groups.length - 1];
      if (g && g.rate === +r.rate && pd(d) - pd(g.to) === 864e5) { g.to = d; g.n++; } else groups.push({ from: d, to: d, rate: +r.rate, n: 1 });
    });
    if (miss.length) return { err: 'لا يوجد سعر لهذه الليالي: ' + miss.slice(0, 4).join('، ') + (miss.length > 4 ? ' …' : '') + ' — تُضاف من الإعدادات ← الأسعار' };
    return { n: ns.length, sub: r3(sub), min: r3(min), groups: groups, avg: r3(sub / ns.length) };
  }
  function deposit(S, total) { return r3(total * (+S.settings.depositPct || 0) / 100); }
  function paid(k) { return r3((k.pays || []).reduce(function (a, p) { return a + (+p.amt || 0); }, 0)); }
  function due(k) { return r3((+k.total || 0) - paid(k)); }

  /* ---------- فحص الحجز قبل حفظه (المتصفح والخادم) ---------- */
  function check(S, k) {
    if (!k.name || !k.phone) return 'اسم العميل ورقمه مطلوبان';
    if (!branch(S, k.branch)) return 'اختر الفرع';
    if (!type(S, k.branch, k.type)) return 'اختر نوع الوحدة';
    if (!k.from || !k.to || k.to <= k.from) return 'تواريخ غير صحيحة';
    if (ACTIVE.indexOf(k.status) >= 0) {
      var f = free(S, k.branch, k.type, k.from, k.to, k.id);
      if (f.min < 1) {
        var full = f.per.filter(function (x) { return x.f < 1; }).map(function (x) { return x.d; });
        return 'لا توجد وحدة فاضية من هذا النوع في: ' + full.slice(0, 5).join('، ') + ' — الحجز سيسبب تداخلاً';
      }
    }
    if (k.status === 'in' && k.unit) {
      var clash = (S.bookings || []).filter(function (o) { return o.id !== k.id && o.status === 'in' && o.branch === k.branch && o.unit === k.unit; })[0];
      if (clash) return 'الوحدة ' + k.unit + ' مسكونة الآن بالحجز ' + clash.code;
    }
    return null;
  }

  /* ---------- انتهاء مهلة العربون ---------- */
  function expire(S, now) {
    var ch = [];
    (S.bookings || []).forEach(function (k) {
      if (k.status === 'hold' && k.holdUntil && now > k.holdUntil && paid(k) <= 0) {
        k.status = 'expired'; k.upd = now; (k.log = k.log || []).push({ at: now, by: 'النظام', a: 'انتهت مهلة العربون وأُلغي الحجز تلقائياً' }); ch.push(k);
      }
    });
    return ch;
  }

  /* ---------- الشكاوى والمتابعة ---------- */
  function endOfDay(ms) { var d = new Date(ms); d.setHours(23, 59, 59, 0); return d.getTime(); }
  /* مستوى التصعيد: 0 عادي، 1 تنبيه المشرف، 2 تصعيد للمدير العام. العاجلة وشكاوى الدفع أسرع من غيرها */
  function escLevel(S, x, now) {
    if (x.status === 'resolved' || x.status === 'closed') return 0;
    if (x.escalated) return 2;
    var st = S.settings, fast = x.urgent || x.cat === 'دفع وفواتير', age = now - x.at;
    var sup = fast ? (+st.escSupHours || 1) * 36e5 : 8 * 36e5, gm = fast ? (+st.escalateHours || 3) * 36e5 : 24 * 36e5;
    return age > gm ? 2 : age > sup ? 1 : 0;
  }
  function escalated(S, x, now) { return escLevel(S, x, now) === 2; }

  /* ---------- سياسة الإلغاء المتدرجة ---------- */
  function cancelRules(S) {
    var r = (S.settings.cancelPolicy || []).filter(function (x) { return x && x.d >= 0 && x.p >= 0; }).map(function (x) { return { d: +x.d, p: +x.p }; });
    r.sort(function (a, b) { return b.d - a.d; }); return r.length ? r : [{ d: 0, p: 100 }];
  }
  /* الخصم = نسبة من إجمالي الحجز، ولا يتجاوز ما دفعه العميل. فترة السماح: إلغاء مجاني خلال س ساعة من إنشاء الحجز إن بقي يوم على الوصول */
  function cancelFee(S, k, now, noshow) {
    now = now || Date.now();
    var pd0 = paid(k), total = +k.total || 0, days = nn(today(now), k.from), rules = cancelRules(S), pct = rules[rules.length - 1].p;
    for (var i = 0; i < rules.length; i++) { if (days >= rules[i].d) { pct = rules[i].p; break; } }
    var g = +S.settings.cancelGraceHours || 0, grace = !noshow && g > 0 && days >= 1 && (now - (k.at || now)) < g * 36e5;
    if (noshow) pct = 100; if (grace) pct = 0;
    var fee = Math.min(pd0, r3(total * pct / 100));
    return { days: days, pct: pct, fee: fee, refund: r3(pd0 - fee), paid: pd0, grace: grace };
  }
  function policyText(S) {
    var r = cancelRules(S), out = [];
    r.forEach(function (x, i) {
      var hi = i ? r[i - 1].d - 1 : null, lab = !i ? x.d + ' أيام فأكثر قبل الوصول' : (x.d === hi ? (x.d === 0 ? 'يوم الوصول' : x.d + ' يوم') : x.d + '–' + hi + ' أيام');
      out.push(lab + ': ' + (x.p ? 'خصم ' + x.p + '%' : 'بدون خصم'));
    });
    var g = +S.settings.cancelGraceHours; return 'سياسة الإلغاء: ' + out.join(' | ') + (g ? ' | إلغاء مجاني خلال ' + g + ' ساعة من الحجز' : '') + '.';
  }
  /* تاريخ بدء متابعة الإيجار الشهري: اليوم التالي لنهاية الموسم، وإن لم يُحدد فبعد 30 يوماً */
  function afterSeason(S) { var s = S.settings.season || {}; return s.to ? add(s.to, 1) : add(today(), 30); }
  function leadLate(S, l, now) {
    if (l.status === 'won' || l.status === 'lost') return false;
    if (l.status === 'new') return now - l.at > (+S.settings.leadSlaMin || 30) * 6e4;
    return !!(l.next && now > l.next);
  }

  /* ---------- العملاء والولاء ---------- */
  function normPhone(p) { p = String(p || '').replace(/[^\d]/g, ''); if (p.indexOf('00') === 0) p = p.slice(2); if (p.length === 8) p = '968' + p; return p; }
  function customers(S) {
    var m = {};
    (S.bookings || []).forEach(function (k) {
      var p = normPhone(k.phone); if (!p) return;
      var c = m[p] || (m[p] = { phone: p, name: k.name, nat: k.nat, stays: 0, nights: 0, spend: 0, last: '', branches: {}, bookings: [] });
      c.bookings.push(k); if (k.name) c.name = k.name;
      if (k.status === 'out' || k.status === 'in') { c.stays++; c.nights += nn(k.from, k.to); c.spend = r3(c.spend + (+k.total || 0)); if (k.to > c.last) c.last = k.to; c.branches[k.branch] = 1; }
    });
    var L = S.settings.loyalty || {};
    Object.keys(m).forEach(function (p) {
      var c = m[p], red = (S.redeem || []).filter(function (x) { return x.phone === p; }).reduce(function (a, x) { return a + (+x.pts || 0); }, 0);
      c.points = c.nights * (+L.pointPerNight || 0) - red; c.value = r3(c.points * (+L.pointValue || 0));
      c.refEarn = 0;
    });
    /* إحالة زبون لزبون: كاش باك لكل ليلة يقيمها الصديق */
    (S.bookings || []).forEach(function (k) {
      if (k.status !== 'out' || !k.ref || k.refType !== 'friend') return;
      var p = normPhone(k.ref); if (m[p]) m[p].refEarn = r3(m[p].refEarn + nn(k.from, k.to) * (+L.referralPerNight || 0));
    });
    return m;
  }
  function brokerDue(S) {
    var m = {}, pct = +(S.settings.loyalty || {}).brokerPct || 0;
    (S.bookings || []).forEach(function (k) {
      if (k.status !== 'out' || !k.ref || k.refType !== 'broker') return;
      var p = normPhone(k.ref), x = m[p] || (m[p] = { phone: p, n: 0, amt: 0, list: [] });
      x.n++; x.amt = r3(x.amt + (+k.total || 0) * pct / 100); x.list.push(k.code);
    });
    return m;
  }

  /* ---------- اقتراح السعر حسب الإشغال ---------- */
  function occ(S, b, t, d) { var c = capacity(S, b, t); return c ? used(S, b, t, d) / c : 0; }
  function suggest(S, b, t, d) {
    var o = occ(S, b, t, d), days = nn(today(), d);
    if (o >= 0.9) return { o: o, pct: 15, why: 'الإشغال ' + Math.round(o * 100) + '% — ارفع السعر' };
    if (o >= 0.75) return { o: o, pct: 8, why: 'الإشغال مرتفع' };
    if (o < 0.4 && days <= 7 && days >= 0) return { o: o, pct: -10, why: 'إشغال ضعيف وباقي أقل من أسبوع' };
    return { o: o, pct: 0, why: '' };
  }

  function code(prefix, now) { var d = new Date(now); return prefix + '-' + String(d.getFullYear()).slice(2) + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); }

  return {
    pd: pd, fd: fd, add: add, today: today, nights: nights, nn: nn, r3: r3,
    STATUS: STATUS, ACTIVE: ACTIVE, CHANNELS: CHANNELS, ROLES: ROLES, defaults: defaults,
    branch: branch, type: type, unitState: unitState, capacity: capacity, used: used, free: free,
    pick: pick, price: price, deposit: deposit, paid: paid, due: due, check: check, expire: expire,
    escalated: escalated, escLevel: escLevel, cancelFee: cancelFee, policyText: policyText, afterSeason: afterSeason, leadLate: leadLate, normPhone: normPhone, customers: customers, brokerDue: brokerDue,
    occ: occ, suggest: suggest, code: code
  };
})();

/* ===================== مركز الحجوزات — الخادم =====================
   يُبنى الملف النهائي docs/crs-backend.gs = crs-rules.js + هذا الملف (بالأمر: node docs/build-crs-backend.js)
   الإعداد مرة واحدة:
   1) أنشئ Google Sheet فارغاً باسم "CRS-DB" وانسخ رقمه (ID) من الرابط.
   2) Extensions ← Apps Script، الصق محتوى docs/crs-backend.gs، وضع الرقم في SHEET_ID بالأسفل.
   3) شغّل الدالة setup مرة واحدة (تنشئ الأوراق وتطلب الصلاحيات).
   4) Deploy ← New deployment ← Web app: Execute as = Me، Who has access = Anyone.
   5) انسخ رابط Web app وضعه في crs-config.js في مرسى.
   6) (اختياري) Triggers ← أضف تشغيل الدالة everyTenMinutes كل 10 دقائق (إلغاء الحجوزات المنتهية والرسائل التلقائية).
================================================================== */
var SHEET_ID = 'ضع-رقم-الشيت-هنا';
var HR_API = 'https://script.google.com/macros/s/AKfycby9M9wxpaTNqFKvQ_1pOi3KSoAhhw6yILP21KpqLuHrFrcqGC-BVObim9yeCHuB3WiqLA/exec';
var KINDS = ['bookings', 'leads', 'calls', 'tickets', 'convs', 'reviews', 'redeem', 'outbox'];
var ROLEMAP = { gm: 'gm', hr: 'admin', acc: 'acc', rcp: 'rcp', sup: 'sup', sub: 'sup' };
var WRITE = { bookings: 'gm admin cc rcp acc', leads: 'gm admin cc rcp', calls: 'gm admin cc rcp', tickets: 'gm admin cc rcp acc sup', convs: 'gm admin cc', reviews: 'gm admin cc', redeem: 'gm admin cc rcp', outbox: 'gm admin cc rcp' };

function ss() { return SpreadsheetApp.openById(SHEET_ID); }
function sheet(name) { var s = ss().getSheetByName(name); if (!s) { s = ss().insertSheet(name); s.appendRow(['id', 'json', 'upd']); } return s; }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function has(list, role) { return (' ' + list + ' ').indexOf(' ' + role + ' ') >= 0; }

function setup() { KINDS.concat(['settings', 'units']).forEach(sheet); if (!readKV('settings')) writeKV('settings', CRSR.defaults()); if (!readKV('units')) writeKV('units', {}); bump(); }

/* ---------- التخزين ---------- */
function readKV(name) { var v = sheet(name).getRange(2, 2).getValue(); return v ? JSON.parse(v) : null; }
function writeKV(name, obj) { var s = sheet(name); s.getRange(2, 1, 1, 3).setValues([[name, JSON.stringify(obj), new Date()]]); }
function readAll(kind) { var s = sheet(kind), n = s.getLastRow(); if (n < 2) return []; return s.getRange(2, 2, n - 1, 1).getValues().map(function (r) { return r[0] ? JSON.parse(r[0]) : null; }).filter(Boolean); }
function upsertRow(kind, o) {
  var s = sheet(kind), n = s.getLastRow(), ids = n > 1 ? s.getRange(2, 1, n - 1, 1).getValues() : [], json = JSON.stringify(o);
  if (json.length > 49000) throw new Error('السجل كبير جداً');
  for (var i = 0; i < ids.length; i++) if (ids[i][0] === o.id) { s.getRange(i + 2, 1, 1, 3).setValues([[o.id, json, new Date()]]); return; }
  s.appendRow([o.id, json, new Date()]);
}
function state() { var S = { settings: Object.assign(CRSR.defaults(), readKV('settings') || {}), units: readKV('units') || {}, rev: rev() }; KINDS.forEach(function (k) { S[k] = readAll(k); }); return S; }
function rev() { return +(PropertiesService.getScriptProperties().getProperty('rev') || 0); }
function bump() { var r = rev() + 1; PropertiesService.getScriptProperties().setProperty('rev', String(r)); return r; }
function withLock(fn) { var l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

/* ---------- التحقق من موظف مرسى ---------- */
function me(token, S) {
  if (!token) throw new Error('auth');
  var c = CacheService.getScriptCache(), k = 'u_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)), hit = c.get(k), u;
  if (hit) u = JSON.parse(hit);
  else {
    var r = JSON.parse(UrlFetchApp.fetch(HR_API, { method: 'post', contentType: 'text/plain', payload: JSON.stringify({ action: 'me', t: token }), muteHttpExceptions: true }).getContentText());
    if (!r || !r.ok) throw new Error('auth'); u = r.user; c.put(k, JSON.stringify(u), 600);
  }
  var map = (S.settings.users || {}); u.crsRole = map[u.username] || map[u.name] || ROLEMAP[u.role] || '';
  if (!u.crsRole) throw new Error('هذا النظام لموظفي الحجوزات وخدمة العملاء');
  return u;
}

/* ---------- الطلبات ---------- */
function doGet() { return out({ ok: true, service: 'crs', rev: rev() }); }
function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents || '{}'), a = b.action;
    if (a.indexOf('pub_') === 0) return out(publicApi(a, b));
    var S = state(), u = me(b.t, S);
    if (a === 'crs_get') { var ex = CRSR.expire(S, Date.now()); if (ex.length) withLock(function () { ex.forEach(function (k) { upsertRow('bookings', k); }); bump(); }); return out({ ok: true, state: S, me: u }); }
    if (a === 'crs_put') return out(withLock(function () {
      var kind = b.kind, o = b.obj; if (KINDS.indexOf(kind) < 0 || !has(WRITE[kind], u.crsRole)) throw new Error('لا تملك صلاحية الحفظ');
      var S2 = state(); o.upd = Date.now(); if (!o.id) o.id = uid();
      if (kind === 'bookings') {
        var old = S2.bookings.filter(function (x) { return x.id === o.id; })[0];
        if (old && old.approval !== o.approval && (o.approval === 'approved' || o.approval === 'rejected') && u.crsRole !== 'gm') throw new Error('اعتماد السعر للمدير العام فقط');
        if (old && old.depDecision === 'pending' && o.depDecision === 'done' && u.crsRole !== 'gm') throw new Error('قرار العربون للمدير العام فقط');
        var err = CRSR.check(S2, o); if (err) throw new Error(err);
      }
      upsertRow(kind, o); return { ok: true, obj: o, rev: bump() };
    }));
    if (a === 'crs_unit') return out(withLock(function () { if (!has('gm admin rcp sup', u.crsRole)) throw new Error('لا تملك صلاحية'); var U = readKV('units') || {}; U[b.b] = U[b.b] || {}; if (b.st === 'ready') delete U[b.b][b.u]; else U[b.b][b.u] = b.st; writeKV('units', U); bump(); return { ok: true, units: U }; }));
    if (a === 'crs_settings') return out(withLock(function () { if (!has('gm admin', u.crsRole)) throw new Error('الإعدادات للمدير ومدير النظام'); writeKV('settings', b.settings); bump(); return { ok: true, settings: b.settings }; }));
    throw new Error('طلب غير معروف');
  } catch (err) { return out({ ok: false, error: String(err.message || err) }); }
}

/* ---------- صفحة العميل (بدون تسجيل دخول) ---------- */
function publicApi(a, b) {
  var S = state(), st = S.settings;
  if (a === 'pub_info') return { ok: true, info: { branches: st.branches.map(function (x) { return { id: x.id, n: x.n, en: x.en, map: x.map, types: x.types.map(function (t) { return { id: t.id, n: t.n, en: t.en, photos: t.photos || [], count: t.units.length }; }) }; }), depositPct: st.depositPct, holdHours: st.holdHours, payLink: st.payLink, cats: st.complaintCats.map(function (c) { return c.n; }) } };
  if (a === 'pub_avail') {
    if (!b.from || !b.to || b.to <= b.from || CRSR.nn(b.from, b.to) > 60) throw new Error('تواريخ غير صحيحة');
    var rows = []; st.branches.filter(function (x) { return !b.b || x.id === b.b; }).forEach(function (br) { br.types.forEach(function (t) { var f = CRSR.free(S, br.id, t.id, b.from, b.to), q = CRSR.price(S, br.id, t.id, b.from, b.to); rows.push({ b: br.id, t: t.id, free: Math.max(0, Math.min(f.min, 5)), total: q.err ? null : q.sub, n: CRSR.nn(b.from, b.to) }); }); });
    return { ok: true, rows: rows };
  }
  if (a === 'pub_book') return withLock(function () {
    var S2 = state(), phone = CRSR.normPhone(b.phone);
    if (!b.name || phone.length < 11) throw new Error('الاسم ورقم الجوال مطلوبان');
    if (S2.bookings.filter(function (k) { return k.phone === phone && k.status === 'hold'; }).length >= 2) throw new Error('لديك حجوزات مؤقتة بانتظار الدفع، تواصل معنا على 99551237');
    var q = CRSR.price(S2, b.b, b.t, b.from, b.to); if (q.err) throw new Error('السعر غير متاح لهذه الفترة، تواصل معنا');
    var now = Date.now(), k = { id: uid(), code: CRSR.code('NS', now), name: String(b.name).slice(0, 80), phone: phone, nat: String(b.nat || '').slice(0, 40), guests: +b.guests || 1, ad: String(b.ad || '').slice(0, 60), branch: b.b, type: b.t, from: b.from, to: b.to, sub: q.sub, minTotal: q.min, total: q.sub, dep: CRSR.deposit(S2, q.sub), status: 'hold', channel: 'web', pays: [], holdUntil: now + (+st.holdHours || 24) * 36e5, at: now, upd: now, by: 'الموقع', log: [{ at: now, by: 'الموقع', a: 'حجز من الموقع بانتظار العربون' }] };
    var err = CRSR.check(S2, k); if (err) throw new Error('عذراً، لم تعد هناك وحدة متاحة لهذه التواريخ');
    upsertRow('bookings', k); bump();
    return { ok: true, booking: { code: k.code, dep: k.dep, total: k.total, holdUntil: k.holdUntil } };
  });
  if (a === 'pub_ticket') return withLock(function () {
    var q = CRSR.normPhone(b.q) || b.q, k = state().bookings.filter(function (x) { return x.code === b.q || x.phone === q; }).sort(function (x, y) { return (y.status === 'in') - (x.status === 'in'); })[0];
    if (!b.desc) throw new Error('اكتب الوصف');
    var c = st.complaintCats.filter(function (x) { return x.n === b.cat; })[0] || {}, now = Date.now();
    var x = { id: uid(), code: CRSR.code('TK', now), name: k ? k.name : '', phone: k ? k.phone : CRSR.normPhone(b.q), bcode: k && k.code, branch: k ? k.branch : '', unit: k ? k.unit : '', cat: b.cat, urgent: !!c.urgent, desc: String(b.desc).slice(0, 1000), status: 'open', to: 'الكول سنتر', src: 'web', at: now, upd: now, by: 'الموقع', log: [] };
    upsertRow('tickets', x); bump(); return { ok: true, ticket: { code: x.code } };
  });
  if (a === 'pub_review') return withLock(function () {
    var k = state().bookings.filter(function (x) { return x.code === b.code; })[0]; if (!k) throw new Error('رمز الحجز غير صحيح');
    var now = Date.now(); upsertRow('reviews', { id: uid(), bcode: k.code, phone: k.phone, branch: k.branch, score: +b.score, clean: +b.clean, staff: +b.staff, value: +b.value, comment: String(b.comment || '').slice(0, 1000), at: now, upd: now }); bump(); return { ok: true };
  });
  throw new Error('طلب غير معروف');
}

/* ---------- كل 10 دقائق: إلغاء الحجوزات المنتهية + الرسائل التلقائية ---------- */
function everyTenMinutes() {
  withLock(function () { var S = state(), ex = CRSR.expire(S, Date.now()); ex.forEach(function (k) { upsertRow('bookings', k); }); if (ex.length) bump(); });
  /* عند تفعيل WhatsApp Business API: تُرسل هنا رسائل التأكيد والتذكير والموقع والتقييم عبر sendWhatsApp() */
}
function sendWhatsApp(phone, text) {
  /* يُكمل بعد الاشتراك: رابط المزوّد ورمز الوصول يوضعان في Script Properties (WA_URL, WA_TOKEN) */
  var p = PropertiesService.getScriptProperties(), url = p.getProperty('WA_URL'), tok = p.getProperty('WA_TOKEN');
  if (!url || !tok) return false;
  UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + tok }, payload: JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: text } }), muteHttpExceptions: true });
  return true;
}

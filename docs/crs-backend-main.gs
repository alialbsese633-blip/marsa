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

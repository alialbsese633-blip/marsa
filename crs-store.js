/* مركز الحجوزات — طبقة البيانات
   وضعان: تجريبي (البيانات على هذا الجهاز فقط) أو مباشر (الخادم في crs-config.js، والكل يرى نفس البيانات). */
var CRSStore = (function () {
  'use strict';
  var R = CRSR, CFG = window.CRS_CONFIG || {}, API = String(CFG.API_URL || '').trim(), LS = 'crs_demo_v1';
  var S = null, TOKEN = null, ME = null, subs = [], timer = null;
  var KINDS = ['bookings', 'leads', 'calls', 'tickets', 'convs', 'reviews', 'redeem', 'outbox'];

  function empty() { var s = { settings: R.defaults(), units: {}, rev: 0 }; KINDS.forEach(function (k) { s[k] = []; }); return s; }
  function fix(s) { var e = empty(); Object.keys(e).forEach(function (k) { if (s[k] == null) s[k] = e[k]; }); s.settings = Object.assign(R.defaults(), s.settings || {}); return s; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function emit() { subs.forEach(function (f) { try { f(S); } catch (e) { console.error(e); } }); }
  function persist() { if (API) return; try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { console.warn('storage full'); } }
  function api(body) {
    body.t = TOKEN;
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }

  /* ---------- بيانات تجريبية (تُستخدم فقط في الوضع التجريبي) ---------- */
  function seed() {
    var s = empty(), st = s.settings, T = R.today(), now = Date.now();
    st.demo = true;
    function units(from, n) { var o = []; for (var i = 0; i < n; i++) o.push(String(from + i)); return o; }
    function types(a, b, c) {
      var o = [{ id: 't1', n: 'غرفة واحدة', en: '1 Bedroom', units: units(101, a), photos: [] }, { id: 't2', n: 'غرفتان', en: '2 Bedrooms', units: units(201, b), photos: [] }];
      if (c) o.push({ id: 't3', n: 'ثلاث غرف', en: '3 Bedrooms', units: units(301, c), photos: [] });
      return o;
    }
    st.branches = [
      { id: 'bs', n: 'الحي التجاري', en: 'Commercial District', phone: '', map: '', types: types(12, 10, 0) },
      { id: 'sa', n: 'المعتزة (صلالة الوسطى)', en: 'Al Mutaza', phone: '', map: '', types: types(8, 6, 0) },
      { id: 'ok', n: 'عوقد', en: 'Awqad', phone: '', map: '', types: types(10, 8, 0) },
      { id: 'okb', n: 'عوقد مربع ب', en: 'Awqad Block B', phone: '', map: '', types: types(0, 0, 3).filter(function (x) { return x.units.length; }) },
      { id: 'wd', n: 'الوادي', en: 'Al Wadi', phone: '', map: '', types: types(8, 8, 0) },
      { id: 'hs', n: 'الحصيلة', en: 'Al Hasila', phone: '', map: '', types: types(0, 10, 6).filter(function (x) { return x.units.length; }) },
      { id: 'sad', n: 'السعادة', en: 'Al Saada', phone: '', map: '', types: types(10, 6, 0) },
      { id: 'sn', n: 'السعادة نستو', en: 'Al Saada Nesto', phone: '', map: '', types: types(6, 4, 0) }
    ];
    st.waNumbers = [{ id: 'bot', n: 'رقم الشات بوت' }, { id: 'admin', n: 'رقم الإدارة' }].concat(st.branches.map(function (b) { return { id: b.id, n: 'فرع ' + b.n }; }));
    var y = +T.slice(0, 4);
    st.rates = [
      { id: uid(), b: '*', t: 't1', from: y + '-01-01', to: (y + 1) + '-12-31', rate: 18, min: 15, label: 'خارج الموسم' },
      { id: uid(), b: '*', t: 't2', from: y + '-01-01', to: (y + 1) + '-12-31', rate: 25, min: 21, label: 'خارج الموسم' },
      { id: uid(), b: '*', t: 't3', from: y + '-01-01', to: (y + 1) + '-12-31', rate: 35, min: 30, label: 'خارج الموسم' },
      { id: uid(), b: '*', t: 't1', from: '2027-06-21', to: '2027-09-21', rate: 45, min: 38, label: 'خريف 2027' },
      { id: uid(), b: '*', t: 't2', from: '2027-06-21', to: '2027-09-21', rate: 65, min: 55, label: 'خريف 2027' },
      { id: uid(), b: '*', t: 't3', from: '2027-06-21', to: '2027-09-21', rate: 85, min: 72, label: 'خريف 2027' },
      { id: uid(), b: '*', t: '*', from: '2027-07-25', to: '2027-08-10', rate: 95, min: 80, label: 'ذروة (مثال)' }
    ];
    st.season = { from: '2027-06-21', to: '2027-09-21' };
    st.payLink = '';
    var names = ['سالم الكثيري', 'أحمد المعشني', 'Mohammed Al Harthy', 'فهد الشهري', 'عبدالله البلوشي', 'Khalid Al Amri', 'سعيد الرواحي', 'ناصر الشحي', 'يوسف الحارثي', 'Ali Hassan', 'مريم الزدجالية', 'حمد العبري'];
    function ph(i) { return '9689' + String(1000000 + i * 7919).slice(-7); }
    var B = [
      ['bs', 't1', -3, 2, 'in', 'whatsapp'], ['bs', 't2', -1, 4, 'in', 'call'], ['ok', 't1', 0, 3, 'confirmed', 'booking'], ['wd', 't2', 0, 5, 'confirmed', 'chatbot'],
      ['sad', 't1', -4, 0, 'in', 'walkin'], ['hs', 't2', 1, 6, 'hold', 'whatsapp'], ['sn', 't1', 2, 4, 'confirmed', 'web'], ['bs', 't1', -10, -6, 'out', 'whatsapp'],
      ['ok', 't2', -12, -8, 'out', 'call'], ['sa', 't1', 3, 5, 'hold', 'call'], ['wd', 't1', -6, -2, 'out', 'booking'], ['hs', 't3', -2, 3, 'in', 'corporate']
    ];
    B.forEach(function (x, i) {
      var from = R.add(T, x[2]), to = R.add(T, x[3]), p = { sub: 0 };
      var q = R.price(s, x[0], x[1], from, to); var total = q.err ? 0 : q.sub;
      var k = { id: uid(), code: R.code('NS', now - i * 1e6), name: names[i], phone: ph(i), nat: i % 3 ? 'عُماني' : 'سعودي', guests: 2 + (i % 3), branch: x[0], type: x[1], from: from, to: to,
        sub: total, disc: 0, total: total, dep: R.deposit(s, total), status: x[4], channel: x[5], pays: [], at: now - (10 - i) * 864e5 / 2, by: 'تجريبي', log: [], unit: '' };
      if (x[4] !== 'hold') k.pays.push({ amt: k.dep, m: x[5] === 'booking' ? 'booking' : 'link', at: k.at, by: 'تجريبي' });
      else k.holdUntil = now + (i === 5 ? 3 : 20) * 36e5;
      if (x[4] === 'in' || x[4] === 'out') { var T0 = R.type(s, x[0], x[1]); k.unit = T0.units[i % T0.units.length]; k.idDone = true; k.contract = true; k.pays.push({ amt: R.r3(total - k.dep), m: 'cash', at: k.at, by: 'تجريبي' }); }
      if (x[4] === 'out' && i === 7) { k.ref = ph(0); k.refType = 'friend'; }
      if (x[5] === 'booking') k.ota = '4' + (100000000 + i * 977);
      s.bookings.push(k);
    });
    s.units = { bs: { '105': 'cleaning', '207': 'maintenance' }, ok: { '103': 'cleaning' }, sad: { '110': 'blocked' } };
    s.leads = [
      { id: uid(), name: 'عمر السيابي', phone: ph(20), channel: 'whatsapp', branch: 'bs', type: 't2', from: '2027-07-28', to2: '2027-08-04', guests: 5, status: 'new', at: now - 50 * 6e4, by: 'الشات بوت', to: '', log: [], note: 'يسأل عن شقة غرفتين قريبة من المطاعم' },
      { id: uid(), name: 'Saeed Al Qahtani', phone: ph(21), channel: 'call', branch: 'wd', type: 't1', from: '2027-08-01', to2: '2027-08-06', guests: 2, status: 'quoted', next: now - 2 * 36e5, quote: 450, at: now - 864e5, first: now - 864e5 + 18 * 6e4, by: 'تجريبي', to: 'موظف الكول سنتر 1', log: [], note: 'أرسلنا عرض السعر، قال سيرد بعد استشارة العائلة' },
      { id: uid(), name: 'بدر العنزي', phone: ph(22), channel: 'chatbot', branch: '', type: 't2', from: '2027-07-10', to2: '2027-07-20', guests: 6, status: 'followup', next: now + 3 * 36e5, at: now - 2 * 864e5, first: now - 2 * 864e5 + 9 * 6e4, by: 'تجريبي', to: 'موظف الكول سنتر 2', log: [] },
      { id: uid(), name: 'هلال المقبالي', phone: ph(23), channel: 'whatsapp', branch: 'hs', type: 't3', from: '', to2: '', status: 'lost', lost: 'يريد إيجاراً شهرياً أو سنوياً', at: now - 3 * 864e5, by: 'تجريبي', log: [] },
      { id: uid(), name: 'Noura Saleh', phone: ph(24), channel: 'web', branch: 'sn', type: 't1', from: '2027-08-12', to2: '2027-08-15', status: 'lost', lost: 'السعر مرتفع', at: now - 4 * 864e5, by: 'تجريبي', log: [] }
    ];
    s.calls = [
      { id: uid(), phone: ph(30), name: '', dir: 'in', res: 'missed', at: now - 25 * 6e4, by: '', note: '' },
      { id: uid(), phone: ph(31), name: 'راشد', dir: 'in', res: 'missed', at: now - 95 * 6e4, by: '', note: '' },
      { id: uid(), phone: ph(21), name: 'Saeed Al Qahtani', dir: 'in', res: 'answered', at: now - 864e5, by: 'تجريبي', note: 'سأل عن الوادي' }
    ];
    s.tickets = [
      { id: uid(), code: R.code('TK', now), name: names[1], phone: ph(1), bcode: s.bookings[1].code, branch: 'bs', unit: s.bookings[1].unit, cat: 'تكييف', urgent: true, desc: 'المكيف في الصالة لا يبرد', status: 'open', to: 'المشرف', at: now - 5 * 36e5, by: 'تجريبي', src: 'whatsapp', log: [] },
      { id: uid(), code: R.code('TK', now - 1), name: names[4], phone: ph(4), bcode: s.bookings[4].code, branch: 'sad', unit: s.bookings[4].unit, cat: 'إنترنت', urgent: false, desc: 'الواي فاي ضعيف في غرفة النوم', status: 'progress', to: 'الكول سنتر', at: now - 3 * 36e5, by: 'تجريبي', src: 'call', log: [] },
      { id: uid(), code: R.code('TK', now - 2), name: names[7], phone: ph(7), bcode: s.bookings[7].code, branch: 'bs', unit: '', cat: 'نظافة', urgent: false, desc: 'الحمام لم يكن نظيفاً عند الدخول', status: 'resolved', to: 'المشرف', at: now - 8 * 864e5, done: now - 8 * 864e5 + 3 * 36e5, by: 'تجريبي', src: 'whatsapp', res: 'أُعيد التنظيف واعتذرنا للضيف', log: [] }
    ];
    s.convs = [
      { id: uid(), num: 'admin', phone: ph(20), name: 'عمر السيابي', status: 'open', unread: 2, at: now - 50 * 6e4, msgs: [
        { f: 'c', t: 'السلام عليكم، عندكم شقة غرفتين من 28/7 إلى 4/8؟ نحن 5 أشخاص', at: now - 52 * 6e4 },
        { f: 'bot', t: 'وعليكم السلام، أهلاً بك في نسائم صلالة. سأحوّلك لموظف الحجوزات ليؤكد لك التوفر والسعر.', at: now - 51 * 6e4 },
        { f: 'c', t: 'كم السعر؟ وهل الشقة قريبة من المطاعم؟', at: now - 50 * 6e4 }] },
      { id: uid(), num: 'bot', phone: ph(25), name: 'Fahad', status: 'open', unread: 1, at: now - 12 * 6e4, msgs: [
        { f: 'c', t: 'Do you have monthly rent?', at: now - 12 * 6e4 }] },
      { id: uid(), num: 'bs', phone: ph(1), name: names[1], status: 'open', unread: 1, at: now - 5 * 36e5, msgs: [
        { f: 'c', t: 'المكيف في الصالة لا يبرد، أرجو الإصلاح بسرعة', at: now - 5 * 36e5 }] },
      { id: uid(), num: 'admin', phone: ph(26), name: 'حمود', status: 'waiting', unread: 0, at: now - 26 * 36e5, msgs: [
        { f: 'c', t: 'أبغى موقع فرع السعادة', at: now - 27 * 36e5 }, { f: 'a', t: 'تفضل الموقع على الخريطة.', at: now - 26 * 36e5, by: 'تجريبي' }] }
    ];
    s.reviews = [{ id: uid(), bcode: s.bookings[7].code, phone: ph(7), branch: 'bs', score: 4, clean: 4, staff: 5, value: 4, comment: 'إقامة ممتازة والاستقبال متعاون', at: now - 5 * 864e5 }];
    return s;
  }

  /* ---------- الواجهة العامة ---------- */
  function init(token) {
    TOKEN = token || null;
    if (!API) {
      try { S = JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { S = null; }
      S = S ? fix(S) : seed(); tick(); persist(); return Promise.resolve(S);
    }
    return api({ action: 'crs_get' }).then(function (r) {
      if (!r || !r.ok) throw new Error(r && r.error || 'server');
      S = fix(r.state); ME = r.me || null; tick();
      clearInterval(timer); timer = setInterval(refresh, 20000);
      return S;
    });
  }
  function refresh() {
    if (!API) { tick(); emit(); return Promise.resolve(S); }
    return api({ action: 'crs_get', since: S.rev }).then(function (r) { if (r && r.ok && r.state) { S = fix(r.state); tick(); emit(); } }).catch(function () {});
  }
  function tick() { var ch = R.expire(S, Date.now()); if (ch.length && !API) persist(); }

  function upsert(kind, o) {
    var a = S[kind], i = -1; for (var j = 0; j < a.length; j++) if (a[j].id === o.id) { i = j; break; }
    if (i >= 0) a[i] = o; else a.unshift(o);
  }
  /* حفظ سجل واحد: يرجع وعداً بالسجل المحفوظ أو برسالة خطأ */
  function put(kind, o, who) {
    if (KINDS.indexOf(kind) < 0) return Promise.reject(new Error('نوع غير معروف'));
    o = JSON.parse(JSON.stringify(o)); var now = Date.now();
    if (!o.id) { o.id = uid(); o.at = o.at || now; o.by = o.by || who || ''; }
    o.upd = now;
    if (kind === 'bookings') { var e = R.check(S, o); if (e) return Promise.reject(new Error(e)); }
    if (!API) { upsert(kind, o); persist(); emit(); return Promise.resolve(o); }
    return api({ action: 'crs_put', kind: kind, obj: o }).then(function (r) {
      if (!r || !r.ok) throw new Error(r && r.error || 'تعذّر الحفظ في الخادم');
      upsert(kind, r.obj); S.rev = r.rev || S.rev; emit(); return r.obj;
    });
  }
  function setUnit(b, u, st) {
    if (!API) { S.units[b] = S.units[b] || {}; if (st === 'ready') delete S.units[b][u]; else S.units[b][u] = st; persist(); emit(); return Promise.resolve(); }
    return api({ action: 'crs_unit', b: b, u: u, st: st }).then(function (r) { if (!r || !r.ok) throw new Error(r && r.error || 'تعذّر الحفظ'); S.units = r.units; emit(); });
  }
  function saveSettings(st) {
    if (!API) { S.settings = Object.assign(R.defaults(), st); persist(); emit(); return Promise.resolve(); }
    return api({ action: 'crs_settings', settings: st }).then(function (r) { if (!r || !r.ok) throw new Error(r && r.error || 'تعذّر الحفظ'); S.settings = Object.assign(R.defaults(), r.settings); emit(); });
  }
  function resetDemo() { if (API) return; S = seed(); persist(); emit(); }
  function clearDemo() { if (API) return; var keep = S.settings; S = empty(); S.settings = keep; S.settings.demo = false; persist(); emit(); }
  function importAll(obj) { if (API) return Promise.reject(new Error('الاستيراد في الوضع المباشر من الخادم فقط')); S = fix(obj); persist(); emit(); return Promise.resolve(); }

  return {
    mode: API ? 'live' : 'demo', init: init, refresh: refresh, put: put, setUnit: setUnit, saveSettings: saveSettings,
    resetDemo: resetDemo, clearDemo: clearDemo, importAll: importAll, uid: uid,
    get: function () { return S; }, me: function () { return ME; }, on: function (f) { subs.push(f); }
  };
})();

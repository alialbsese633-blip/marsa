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
      depositPct: 30, holdHours: 24, escalateHours: 4, leadSlaMin: 30, remindBeforeHoldEnd: 6,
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
  function escalated(S, x, now) {
    if (x.status === 'resolved' || x.status === 'closed') return false;
    if (x.escalated) return true;
    var lim = x.urgent ? Math.min(x.at + (+S.settings.escalateHours || 4) * 36e5, endOfDay(x.at)) : x.at + 24 * 36e5;
    return now > lim;
  }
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
    escalated: escalated, leadLate: leadLate, normPhone: normPhone, customers: customers, brokerDue: brokerDue,
    occ: occ, suggest: suggest, code: code
  };
})();
if (typeof module !== 'undefined') module.exports = CRSR;

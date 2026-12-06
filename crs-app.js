/* مركز الحجوزات وخدمة العملاء — الواجهة (الجزء 1: الأساس، اليوم، التوفر، الوحدات، الحجوزات) */
window.CRSApp = (function () {
  'use strict';
  const R = CRSR, ST = CRSStore;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const A = { S: null, USER: null, ROLE: 'admin', PAGE: 'today', F: {}, PAGES: {} };

  /* ---------- أدوات ---------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const m3 = n => (Math.round((+n || 0) * 1000) / 1000).toFixed(3);
  const dm = s => { if (!s) return ''; const p = s.split('-'); return +p[2] + '/' + (+p[1]); };
  const dmy = s => { if (!s) return ''; const p = s.split('-'); return +p[2] + '/' + (+p[1]) + '/' + p[0]; };
  const dt = ms => { if (!ms) return ''; const d = new Date(ms); return d.getDate() + '/' + (d.getMonth() + 1) + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); if (m < 1) return 'الآن'; if (m < 60) return 'قبل ' + m + ' د'; const h = Math.round(m / 60); if (h < 48) return 'قبل ' + h + ' س'; return 'قبل ' + Math.round(h / 24) + ' يوم'; };
  const left = ms => { const m = Math.round((ms - Date.now()) / 6e4); if (m < 0) return 'انتهت'; if (m < 60) return m + ' د'; return Math.floor(m / 60) + ' س ' + (m % 60) + ' د'; };
  function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast._t); toast._t = setTimeout(() => { t.style.display = 'none'; }, 2600); }
  const bn = id => { const b = R.branch(A.S, id); return b ? b.n : (id || '—'); };
  const tn = (b, t) => { const x = R.type(A.S, b, t); return x ? x.n : (t || '—'); };
  const opt = (list, v, ph) => (ph != null ? '<option value="">' + esc(ph) + '</option>' : '') + list.map(x => { const k = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x; return '<option value="' + esc(k) + '"' + (String(k) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>'; }).join('');
  const branchOpts = (v, ph) => opt(A.S.settings.branches.map(b => [b.id, b.n]), v, ph);
  const typeOpts = (b, v, ph) => { const B = R.branch(A.S, b); return opt(B ? B.types.map(t => [t.id, t.n]) : [], v, ph); };
  const allTypes = () => { const m = {}; A.S.settings.branches.forEach(b => b.types.forEach(t => { m[t.id] = t.n; })); return Object.keys(m).map(k => [k, m[k]]); };
  const pill = (cls, txt) => '<span class="pill ' + esc(cls) + '">' + esc(txt) + '</span>';
  const sp = k => pill(k.status, R.STATUS[k.status] || k.status);
  function wa(phone, text) { const p = R.normPhone(phone); if (!p) { toast('رقم العميل غير صحيح'); return; } window.open('https://wa.me/' + p + (text ? '?text=' + encodeURIComponent(text) : ''), '_blank', 'noopener'); }
  function tel(phone) { location.href = 'tel:+' + R.normPhone(phone); }
  function copy(t) { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(() => toast('تم النسخ'), fb); else fb(); function fb() { const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select(); try { document.execCommand('copy'); toast('تم النسخ'); } catch (e) { toast('تعذّر النسخ'); } a.remove(); } }
  function logA(o, a) { (o.log = o.log || []).push({ at: Date.now(), by: A.USER.name, a: a }); }
  const clone = o => JSON.parse(JSON.stringify(o));
  function save(kind, o) { return ST.put(kind, o, A.USER.name).catch(e => { toast(e.message); throw e; }); }
  const byId = (kind, id) => A.S[kind].find(x => x.id === id);
  const val = (r, s) => { const e = $(s, r); return e ? (e.type === 'checkbox' ? e.checked : e.value.trim()) : ''; };
  function csv(rows, name) {
    const s = '﻿' + rows.map(r => r.map(c => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([s], { type: 'text/csv;charset=utf-8' })); a.download = name + '.csv'; a.click();
  }

  /* ---------- الأيقونات ---------- */
  const IC = {
    today: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    inbox: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 13h5"/>',
    leads: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    calls: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
    avail: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>',
    bookings: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h5"/>',
    units: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
    tickets: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
    outbox: '<path d="m22 2-11 11M22 2l-7 20-4-9-9-4z"/>',
    customers: '<path d="M12 2.5l2.9 5.9 6.6 1-4.8 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.5 9.4l6.6-1z"/>',
    reports: '<path d="M3 3v18h18"/><path d="M7.5 16v-5M12 16V7M16.5 16v-8"/>',
    settings: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    arr: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>',
    dep: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    bed: '<path d="M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01"/>',
    spark: '<path d="M12 3l1.9 5.8L20 10l-5 3.6L16.6 20 12 16.4 7.4 20 9 13.6 4 10l6.1-1.2z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', wa: '<path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.5L3 21l2-5.5A8.4 8.4 0 1 1 21 11.5z"/>',
    down: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>', print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'
  };
  const ic = n => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>';
  const rng = (a, b) => (a ? dm(a) : '') + ' ← ' + (b ? dm(b) : '');
  const ph = (title, sub, right) => `<div class="ph"><div><h2>${title}</h2>${sub ? '<div class="sub">' + sub + '</div>' : ''}</div><span class="sp"></span>${right || ''}</div>`;

  /* ---------- النافذة المنبثقة ---------- */
  function modal(title, html, mount) { $('#dlgT').textContent = title; $('#dlgB').innerHTML = html; const d = $('#dlg'); if (!d.open) d.showModal(); $('#dlgB').scrollTop = 0; if (mount) mount($('#dlgB')); }
  function close() { $('#dlg').close(); }

  /* ---------- الصلاحيات ---------- */
  const NAV = [['today', 'لوحة اليوم'], ['inbox', 'واتساب'], ['clients', 'العملاء'], ['avail', 'التوفر والأسعار'], ['bookings', 'الحجوزات'], ['units', 'الوحدات'], ['tickets', 'الشكاوى'], ['reports', 'التقارير'], ['settings', 'الإعدادات']];
  /* أقسام مدمجة: تُفتح كتبويب داخل قسمها */
  const ALIAS = { leads: ['clients', 'leads'], calls: ['clients', 'calls'], customers: ['clients', 'customers'], outbox: ['bookings', 'outbox'] };
  const PERM = { clients: 'gm admin cc rcp', today: '*', inbox: 'gm admin cc', leads: 'gm admin cc rcp', calls: 'gm admin cc rcp', avail: 'gm admin cc rcp acc', bookings: 'gm admin cc rcp acc', units: 'gm admin rcp sup cc', tickets: '*', outbox: 'gm admin cc rcp', customers: 'gm admin cc', reports: 'gm admin acc', settings: 'gm admin' };
  const ACT = { checkin: 'gm admin rcp', pay: 'gm admin rcp acc cc', approve: 'gm', decide: 'gm', book: 'gm admin cc rcp', settings: 'gm admin', units: 'gm admin rcp sup' };
  const has = (p) => p === '*' || (' ' + p + ' ').indexOf(' ' + A.ROLE + ' ') >= 0;
  const can = k => has(PERM[k] || ''), act = k => has(ACT[k] || '');

  /* ---------- الرسائل للعميل ---------- */
  function payUrl(k) {
    const amt = R.paid(k) < k.dep ? k.dep - R.paid(k) : R.due(k), u = A.S.settings.payLink;
    return u ? u.replace('{amount}', m3(amt)).replace('{code}', k.code) : '[رابط الدفع الرسمي]';
  }
  function reviewUrl(k) { return new URL('book.html?r=' + encodeURIComponent(k.code), location.href).href; }
  const SIGN = () => (A.S.settings.company.name || 'نسائم صلالة') + ' — ' + (A.S.settings.company.slogan || '');
  const MSG = {
    hold: { n: 'استلام الحجز ورابط العربون', f: k => `أهلاً ${k.name}،\nتم حجز ${tn(k.branch, k.type)} لك مؤقتاً في فرع ${bn(k.branch)}.\nالوصول: ${dmy(k.from)} | المغادرة: ${dmy(k.to)} (${R.nn(k.from, k.to)} ليلة)\nالإجمالي: ${m3(k.total)} ر.ع\nلتثبيت الحجز ادفع العربون ${m3(k.dep)} ر.ع عبر الرابط الرسمي:\n${payUrl(k)}\nتنتهي المهلة ${dt(k.holdUntil)}، وبعدها يُلغى الحجز تلقائياً.\n${R.policyText(A.S)}\nرمز الحجز: ${k.code}\n${SIGN()}` },
    rem1: { n: 'تذكير الدفع الأول', f: k => `أهلاً ${k.name}، حجزك ${k.code} في فرع ${bn(k.branch)} محجوز لك مؤقتاً.\nلتأكيده ادفع العربون ${m3(k.dep)} ر.ع عبر الرابط:\n${payUrl(k)}\nأي استفسار نحن بالخدمة.` },
    rem2: { n: 'تذكير الدفع الثاني', f: k => `أهلاً ${k.name}، ما زالت الوحدة محجوزة لك حتى ${dt(k.holdUntil)} وبعدها تُفتح لغيرك.\nالعربون ${m3(k.dep)} ر.ع — رابط الدفع:\n${payUrl(k)}\nإذا تحتاج تعديل التواريخ أو لديك سؤال اكتب لنا.` },
    remind: { n: 'التذكير الأخير قبل انتهاء المهلة', f: k => `أهلاً ${k.name}، نذكّرك أن حجزك ${k.code} في فرع ${bn(k.branch)} ما زال بانتظار العربون ${m3(k.dep)} ر.ع.\nتنتهي المهلة ${dt(k.holdUntil)}.\nرابط الدفع: ${payUrl(k)}\nإذا احتجت أي مساعدة نحن في الخدمة.` },
    confirm: { n: 'تأكيد الحجز', f: k => `أهلاً ${k.name}، تم تأكيد حجزك ✅\nرمز الحجز: ${k.code}\nالفرع: ${bn(k.branch)} — ${tn(k.branch, k.type)}\nالوصول: ${dmy(k.from)} | المغادرة: ${dmy(k.to)}\nالمدفوع: ${m3(R.paid(k))} ر.ع | المتبقي عند الوصول: ${m3(R.due(k))} ر.ع\nعند الوصول تُطلب الهوية أو الجواز لتوقيع العقد.\n${SIGN()}` },
    loc: { n: 'الموقع قبل الوصول', f: k => { const B = R.branch(A.S, k.branch) || {}; return `أهلاً ${k.name}، نتشرف باستقبالك ${k.from === R.today() ? 'اليوم' : 'غداً'} في فرع ${bn(k.branch)}.\nالموقع: ${B.map || '[رابط الموقع]'}\nرقم الفرع: ${B.phone || A.S.settings.company.phone}\nرمز الحجز: ${k.code}\nنتمنى لك رحلة آمنة.`; } },
    review: { n: 'طلب التقييم', f: k => `أهلاً ${k.name}، شكراً لإقامتك في نسائم صلالة — فرع ${bn(k.branch)}.\nرأيك يهمنا، قيّم إقامتك في دقيقة:\n${reviewUrl(k)}\nنتمنى نراك مرة ثانية 🌿` }
  };
  function sendMsg(k, kind) {
    wa(k.phone, MSG[kind].f(k));
    const o = clone(k); o.sent = o.sent || {}; o.sent[kind] = Date.now(); logA(o, 'أُرسلت رسالة: ' + MSG[kind].n); return save('bookings', o);
  }
  function quoteText(o, q, total) {
    const L = [`أهلاً ${o.name || 'بك'}،`, `عرض سعر إقامتكم في نسائم صلالة — فرع ${bn(o.branch)}`, `الوحدة: ${tn(o.branch, o.type)}`, `الوصول: ${dmy(o.from)} | المغادرة: ${dmy(o.to)} (${q.n} ليلة)`];
    q.groups.forEach(g => L.push(`• ${dm(g.from)}${g.n > 1 ? ' – ' + dm(g.to) : ''}: ${g.n} ليلة × ${m3(g.rate)} ر.ع`));
    if (total < q.sub) L.push(`خصم خاص: −${m3(q.sub - total)} ر.ع`);
    L.push(`الإجمالي: ${m3(total)} ر.ع`, `العربون للتثبيت (${A.S.settings.depositPct}%): ${m3(R.deposit(A.S, total))} ر.ع`, 'للتأكيد اكتب «تأكيد» ونرسل لك رابط الدفع الرسمي.', SIGN() + ' | ' + A.S.settings.company.site);
    return L.join('\n');
  }

  /* ---------- الهيكل ---------- */
  function counts() {
    const S = A.S, now = Date.now();
    return {
      inbox: S.convs.reduce((a, c) => a + (c.status !== 'closed' && c.unread ? 1 : 0), 0),
      leads: S.leads.filter(l => R.leadLate(S, l, now)).length,
      calls: S.calls.filter(c => c.res === 'missed' && !c.done).length,
      tickets: S.tickets.filter(x => R.escLevel(S, x, now) > 0).length,
      outbox: outbox().length,
      today: S.bookings.filter(k => (k.approval === 'pending' || k.depDecision === 'pending')).length * (A.ROLE === 'gm' ? 1 : 0)
    };
  }
  function nav() {
    const c = counts();
    c.clients = c.leads + c.calls;
    $('#nav').innerHTML = NAV.filter(n => can(n[0])).map(n => `<button type="button" data-p="${n[0]}" class="${A.PAGE === n[0] ? 'on' : ''}">${ic(n[0] === 'clients' ? 'leads' : n[0])}<span>${n[1]}</span>${c[n[0]] ? '<span class="n">' + c[n[0]] + '</span>' : ''}</button>`).join('');
  }
  function go(p, f) { if (ALIAS[p]) { const al = ALIAS[p]; if (f) A.F[p] = Object.assign(A.F[p] || {}, f); A.F[al[0]] = Object.assign(A.F[al[0]] || {}, { tab: al[1] }); p = al[0]; f = null; } if (!can(p)) p = 'today'; A.PAGE = p; if (f) A.F[p] = Object.assign(A.F[p] || {}, f); render(); window.scrollTo(0, 0); }
  function render() {
    A.S = ST.get(); nav();
    const m = $('#main'); let html = '';
    if (A.S.settings.demo && !A._bn) html += '<div class="banner noprint">' + ic('alert') + '<span class="grow">بيانات تجريبية للتجربة فقط</span><button class="btn sm ghost" id="bnX" type="button">إخفاء</button></div>';
    m.innerHTML = html + '<div id="pg"></div>';
    (A.PAGES[A.PAGE] || A.PAGES.today)($('#pg'));
    if ($('#bnX')) $('#bnX').onclick = () => { A._bn = 1; render(); };
  }


  /* مشهد البنايات المتحرك: بناية لكل فرع، نوافذها تضيء حسب الإشغال */
  function cityScene(S) {
    const br = S.settings.branches, T = R.today(); let x = 380, out = '';
    const W = 1000, H = 180, cols = ['#0F3A3A', '#134545', '#0D3434', '#174C4B', '#103E3E', '#0B3131', '#154848', '#123F3F'];
    br.forEach((b, i) => {
      let cap = 0, used = 0; b.types.forEach(t => { const c = R.capacity(S, b.id, t.id); cap += c; used += Math.min(c, R.used(S, b.id, t.id, T)); });
      const occ = cap ? used / cap : 0, w = 58 + (i % 3) * 14, h = 70 + ((i * 37) % 75), y = H - h;
      let win = ''; const rows = Math.floor((h - 18) / 13), cw = Math.floor((w - 12) / 12); let n = 0, lit = Math.round(rows * cw * occ);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cw; c++) { const on = n++ < lit; win += `<rect class="${on ? 'w' : ''}" x="${x + 7 + c * 12}" y="${y + 10 + r * 13}" width="6" height="7" rx="1" fill="${on ? '#FFD98A' : 'rgba(255,255,255,.10)'}" style="animation-delay:${((r * 7 + c * 3) % 20) / 5}s"/>`; }
      out += `<g class="bld" style="animation-delay:${i * 0.08}s"><title>${esc(b.n)} — إشغال ${Math.round(occ * 100)}%</title><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${cols[i % cols.length]}"/><rect x="${x + w / 2 - 6}" y="${y - 8}" width="12" height="8" fill="${cols[i % cols.length]}"/>${win}</g>`;
      x += w + 8;
    });
    const scale = Math.min(1, (W - 380) / Math.max(1, x - 380));
    return `<svg class="city" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMinYMax meet"><g transform="translate(${380 - 380 * scale},0) scale(${scale},1)">${out}</g><rect x="0" y="${H - 3}" width="${W}" height="3" fill="rgba(0,0,0,.18)"/></svg>`;
  }
  /* عدّاد متحرك للأرقام */
  function countUp(root) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    $$('[data-cu]', root).forEach(el => { const to = +el.dataset.cu, t0 = performance.now(), d = 700; const f = t => { const p = Math.min(1, (t - t0) / d), e = 1 - Math.pow(1 - p, 3); el.textContent = Math.round(to * e); if (p < 1) requestAnimationFrame(f); }; el.textContent = '0'; requestAnimationFrame(f); });
  }
  /* ---------- لوحة اليوم ---------- */
  A.PAGES.today = function (m) {
    const S = A.S, T = R.today(), now = Date.now(), B = S.bookings;
    const arr = B.filter(k => k.from === T && (k.status === 'confirmed' || k.status === 'hold'));
    const dep = B.filter(k => k.to <= T && k.status === 'in');
    const holds = B.filter(k => k.status === 'hold');
    let freeN = 0, capN = 0; S.settings.branches.forEach(b => b.types.forEach(t => { const f = R.free(S, b.id, t.id, T, R.add(T, 1)); freeN += Math.max(0, f.min); capN += f.cap; }));
    const kp = (n, l, cls, p, f, i, sub) => `<div class="kpi ${cls || ''}" data-go="${p}" data-f='${f ? JSON.stringify(f) : ''}'><div class="k-t"><span class="k-i">${ic(i)}</span>${l}</div><b class="num"${typeof n === 'number' ? ' data-cu="' + n + '"' : ''}>${n}</b>${sub ? '<small>' + sub + '</small>' : ''}</div>`;
    /* قائمة واحدة لكل ما يحتاج تصرفاً */
    const todo = [];
    const add = (lvl, icn, txt, p, f, id, kind) => todo.push({ lvl, icn, txt, p, f, id, kind });
    if (act('approve')) {
      B.filter(k => k.approval === 'pending').forEach(k => add(0, 'alert', `اعتماد سعر ${k.name}: ${m3(k.total)} أقل من الحد الأدنى ${m3(k.minTotal)}`, null, null, k.id));
      B.filter(k => k.depDecision === 'pending').forEach(k => add(0, 'alert', `قرار عربون ${k.name} (${m3(R.paid(k))} ر.ع) — ${R.STATUS[k.status]}${k.cancelCalc ? ' — المسترد المقترح ' + m3(k.cancelCalc.refund) + ' ر.ع' : ''}`, null, null, k.id));
    }
    S.tickets.forEach(x => { const lv = R.escLevel(S, x, now); if (lv) add(lv === 2 ? 0 : 1, 'tickets', `${lv === 2 ? 'شكوى متصعدة للمدير العام' : 'شكوى تنتظر المشرف'}: ${x.cat} — ${bn(x.branch)}${x.unit ? ' ' + x.unit : ''} (منذ ${ago(x.at)})`, null, null, x.id, 'tickets'); });
    holds.filter(k => k.holdUntil - now < 6 * 36e5).forEach(k => add(1, 'clock', `عربون ${k.name} ينتهي خلال ${left(k.holdUntil)}`, null, null, k.id));
    S.leads.filter(l => R.leadLate(S, l, now)).forEach(l => add(1, 'leads', `متابعة متأخرة: ${l.name || l.phone}`, null, null, l.id, 'leads'));
    S.calls.filter(c => c.res === 'missed' && !c.done).forEach(c => add(1, 'calls', `مكالمة فائتة ${ago(c.at)}: ${c.name || c.phone}`, 'calls'));
    dep.forEach(k => add(2, 'dep', `مغادرة اليوم: ${k.name} — ${bn(k.branch)} ${k.unit || ''}`, null, null, k.id));
    const ob = outbox().length; if (ob) add(2, 'outbox', `${ob} رسالة جاهزة للإرسال للعملاء`, 'outbox');
    todo.sort((a, b) => a.lvl - b.lvl);
    const hr = new Date().getHours(), greet = hr < 12 ? 'صباح الخير' : 'مساء الخير', days = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    let h = `<div class="hero"><span class="sun"></span>${cityScene(S)}<div class="mist"><div></div></div><div class="txt"><h2>${greet}، ${esc((A.USER.name || '').split(' ')[0])}</h2><p>${days[new Date().getDay()]} ${dmy(T)}</p>${act('book') ? '<div class="act"><button class="btn" id="tNew" type="button">' + ic('plus') + 'حجز جديد</button></div>' : ''}</div></div><div class="kpis">`
      + kp(arr.length, 'وصول اليوم', 'info', 'bookings', { st: 'arr' }, 'arr') + kp(dep.length, 'مغادرة اليوم', dep.length ? 'warn' : '', 'bookings', { st: 'dep' }, 'dep')
      + kp(freeN, 'فاضي الليلة', '', 'avail', null, 'bed', 'الإشغال ' + (capN ? Math.round((capN - freeN) / capN * 100) : 0) + '%')
      + kp(holds.length, 'بانتظار العربون', '', 'bookings', { st: 'hold' }, 'clock') + '</div>';
    h += `<div class="card"><h3 style="margin-top:0">المطلوب منك الآن <span class="mute">${todo.length}</span></h3>` + (todo.length ? '<div class="todo">' + todo.map((x, i) => `<div class="td l${x.lvl}" data-i="${i}">${ic(x.icn)}<span class="grow">${esc(x.txt)}</span><span class="mute">فتح ‹</span></div>`).join('') + '</div>' : '<div class="empty">لا يوجد شيء متأخر — كل شيء تحت السيطرة 👌</div>') + '</div>';
    m.innerHTML = h;
    $$('.kpi', m).forEach(e => e.onclick = () => go(e.dataset.go, e.dataset.f ? JSON.parse(e.dataset.f) : null));
    $$('.td', m).forEach(e => e.onclick = () => { const x = todo[+e.dataset.i]; if (x.id) open(x.kind || 'bookings', x.id); else go(x.p, x.f); });
    if ($('#tNew', m)) $('#tNew', m).onclick = () => bookingForm({});
    countUp(m);
  };
  /* جدول قابل للنقر: كل صف يفتح الحجز/السجل */
  function table(list, cells, heads, clickable, kind) {
    return '<div class="tw"><table><thead><tr>' + heads.map(x => '<th>' + x + '</th>').join('') + '</tr></thead><tbody>' + list.map(o => '<tr class="click" data-k="' + (kind || 'bookings') + '" data-id="' + esc(o.id) + '">' + cells(o).map(c => '<td>' + (typeof c === 'string' && c.indexOf('<') === 0 ? c : esc(c)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  function bindRows(m) { $$('tr[data-id]', m).forEach(tr => tr.onclick = () => open(tr.dataset.k, tr.dataset.id)); }
  function open(kind, id) {
    if (kind === 'bookings') return showBooking(id);
    if (A.open[kind]) return A.open[kind](id);
  }
  A.open = {};

  /* ---------- التوفر والأسعار ---------- */
  A.PAGES.avail = function (m) {
    const S = A.S, F = A.F.avail = A.F.avail || { from: R.today(), days: 14, b: '' };
    let h = ph('التوفر والأسعار', 'اعرف الفاضي والسعر خلال ثوانٍ وأنت تكلّم العميل') + '<div class="card"><h3 style="margin-top:0">بحث سريع للعميل</h3><div class="grid4">'
      + `<label class="f">الوصول<input type="date" id="qF" value="${F.qf || R.today()}"></label><label class="f">المغادرة<input type="date" id="qT" value="${F.qt || R.add(R.today(), 3)}"></label>`
      + `<label class="f">الفرع<select id="qB">${branchOpts(F.qb || '', 'كل الفروع')}</select></label><label class="f">&nbsp;<button class="btn pri" id="qGo" type="button">اعرض المتاح والسعر</button></label></div><div id="qRes"></div></div>`;
    h += '<div class="card"><div class="row" style="margin-bottom:10px"><h3 style="margin:0" class="grow">تقويم الوحدات الفاضية</h3>'
      + `<label class="f" style="flex-direction:row;align-items:center">من <input type="date" id="aF" value="${F.from}" style="width:auto"></label>`
      + `<select id="aD" style="width:auto">${opt([[7, '7 أيام'], [14, '14 يوماً'], [30, '30 يوماً'], [60, '60 يوماً']], F.days)}</select>`
      + `<select id="aB" style="width:auto">${branchOpts(F.b, 'كل الفروع')}</select></div><div id="aGrid"></div><div class="legend"><span><i class="c2"></i>3 فأكثر</span><span><i class="c1"></i>1–2 وحدة</span><span><i class="c0"></i>ممتلئ</span><span class="grow"></span><span>اضغط أي خانة لإنشاء حجز</span></div></div>`;
    m.innerHTML = h;
    const grid = () => {
      const days = []; for (let i = 0; i < +F.days; i++) days.push(R.add(F.from, i));
      const rows = []; S.settings.branches.filter(b => !F.b || b.id === F.b).forEach(b => b.types.forEach(t => rows.push([b, t])));
      $('#aGrid').innerHTML = '<div class="tw"><table class="avail"><thead><tr><th>الفرع / النوع</th>' + days.map(d => '<th class="num" style="text-align:center">' + dm(d) + '</th>').join('') + '</tr></thead><tbody>'
        + rows.map(([b, t]) => { const cap = R.capacity(S, b.id, t.id); return '<tr><td style="white-space:nowrap">' + esc(b.n) + ' — ' + esc(t.n) + ' <span class="mute">(' + cap + ')</span></td>' + days.map(d => { const f = cap - R.used(S, b.id, t.id, d); return `<td class="c num ${f < 1 ? 'c0' : f < 3 ? 'c1' : 'c2'}" data-b="${b.id}" data-t="${t.id}" data-d="${d}">${f}</td>`; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
      $$('td.c', m).forEach(td => td.onclick = () => act('book') && bookingForm({ branch: td.dataset.b, type: td.dataset.t, from: td.dataset.d, to: R.add(td.dataset.d, 1) }));
    };
    grid();
    $('#aF').onchange = e => { F.from = e.target.value || R.today(); grid(); };
    $('#aD').onchange = e => { F.days = +e.target.value; grid(); };
    $('#aB').onchange = e => { F.b = e.target.value; grid(); };
    $('#qGo').onclick = () => {
      F.qf = $('#qF').value; F.qt = $('#qT').value; F.qb = $('#qB').value;
      if (!F.qf || !F.qt || F.qt <= F.qf) { toast('تأكد من التواريخ'); return; }
      const out = []; S.settings.branches.filter(b => !F.qb || b.id === F.qb).forEach(b => b.types.forEach(t => { const f = R.free(S, b.id, t.id, F.qf, F.qt), q = R.price(S, b.id, t.id, F.qf, F.qt); out.push({ b, t, f, q }); }));
      $('#qRes').innerHTML = '<div class="tw" style="margin-top:10px"><table><thead><tr><th>الفرع</th><th>النوع</th><th>فاضي</th><th>الإجمالي</th><th>متوسط الليلة</th><th></th></tr></thead><tbody>' + out.map((x, i) => `<tr><td>${esc(x.b.n)}</td><td>${esc(x.t.n)}</td><td>${x.f.min < 1 ? pill('late', 'محجوز بالكامل') : '<b class="num">' + x.f.min + '</b>'}</td><td class="num">${x.q.err ? '<span class="mute">لا يوجد سعر</span>' : m3(x.q.sub)}</td><td class="num">${x.q.err ? '' : m3(x.q.avg)}</td><td>${x.f.min > 0 && !x.q.err ? `<button class="btn sm" data-qt="${i}" type="button">نسخ العرض</button> ${act('book') ? `<button class="btn sm pri" data-bk="${i}" type="button">حجز</button>` : ''}` : ''}</td></tr>`).join('') + '</tbody></table></div>';
      $$('[data-qt]', m).forEach(b => b.onclick = () => { const x = out[+b.dataset.qt]; copy(quoteText({ branch: x.b.id, type: x.t.id, from: F.qf, to: F.qt }, x.q, x.q.sub)); });
      $$('[data-bk]', m).forEach(b => b.onclick = () => { const x = out[+b.dataset.bk]; bookingForm({ branch: x.b.id, type: x.t.id, from: F.qf, to: F.qt }); });
    };
  };

  /* ---------- الوحدات ---------- */
  const USTATE = { ready: 'جاهزة', cleaning: 'تنظيف', maintenance: 'صيانة', blocked: 'موقوفة' };
  A.PAGES.units = function (m) {
    const S = A.S, F = A.F.units = A.F.units || {}; if (!F.b) F.b = (A.USER.branch && R.branch(S, A.USER.branch)) ? A.USER.branch : (S.settings.branches[0] || {}).id;
    const B = R.branch(S, F.b); const T = R.today();
    let h = ph('الوحدات', 'حالة كل وحدة الآن — الاستقبال يغيّرها') + `<div class="row" style="margin-bottom:10px"><select id="uB" style="width:auto">${branchOpts(F.b)}</select><span class="mute grow">الاستقبال يغيّر حالة الوحدة. «موقوفة» تُخرج الوحدة من الحجز.</span></div>`;
    if (!B) { m.innerHTML = h + '<div class="empty">أضف الفروع من الإعدادات</div>'; return; }
    const occ = {}; S.bookings.filter(k => k.status === 'in' && k.branch === B.id && k.unit).forEach(k => { occ[k.unit] = k; });
    const cnt = { ready: 0, occ: 0, cleaning: 0, maintenance: 0, blocked: 0 };
    let body = '';
    B.types.forEach(t => {
      body += '<h3>' + esc(t.n) + ' <span class="mute">(' + t.units.length + ')</span></h3><div class="units">';
      t.units.forEach(u => {
        const k = occ[u], st = k ? 'occ' : R.unitState(S, B.id, u); cnt[st]++;
        body += `<div class="unit ${st}" data-u="${esc(u)}" data-k="${k ? k.id : ''}"><b class="num">${esc(u)}</b> <span class="s">${k ? 'مشغولة' : USTATE[st]}</span>${k ? '<small>' + esc(k.name) + '</small><small>تغادر ' + dm(k.to) + (k.to <= T ? ' ⚠️' : '') + '</small>' : ''}</div>`;
      });
      body += '</div>';
    });
    const uk = (n, l, c, i) => `<div class="kpi ${c}" style="cursor:default"><div class="k-t"><span class="k-i">${ic(i)}</span>${l}</div><b>${n}</b></div>`;
    h += '<div class="kpis">' + uk(cnt.ready, 'جاهزة', 'good', 'key') + uk(cnt.occ, 'مشغولة', 'info', 'bed') + uk(cnt.cleaning, 'تنظيف', cnt.cleaning ? 'warn' : '', 'spark') + uk(cnt.maintenance, 'صيانة', cnt.maintenance ? 'bad' : '', 'tickets') + uk(cnt.blocked, 'موقوفة', '', 'alert') + '</div>' + body;
    m.innerHTML = h;
    $('#uB').onchange = e => { F.b = e.target.value; render(); };
    $$('.unit', m).forEach(e => e.onclick = () => {
      if (e.dataset.k) return showBooking(e.dataset.k);
      if (!act('units')) { toast('تغيير حالة الوحدة للاستقبال والمشرف'); return; }
      const u = e.dataset.u, cur = R.unitState(S, B.id, u);
      modal('الوحدة ' + u + ' — ' + B.n, '<p>الحالة الحالية: <b>' + USTATE[cur] + '</b></p><div class="row">' + Object.keys(USTATE).map(s => `<button class="btn ${s === cur ? 'pri' : ''}" data-s="${s}" type="button">${USTATE[s]}</button>`).join('') + '</div>', b => {
        $$('[data-s]', b).forEach(x => x.onclick = () => ST.setUnit(B.id, u, x.dataset.s).then(() => { close(); toast('تم تغيير الحالة'); }).catch(er => toast(er.message)));
      });
    });
  };

  /* ---------- الحجوزات ---------- */
  A.PAGES.bookings = function (m) {
    const BT = A.F.bookings = A.F.bookings || { st: 'active' };
    if (can('outbox')) { const n = outbox().length; m.insertAdjacentHTML('beforeend', `<div class="tabs"><button type="button" data-bt="list" class="${BT.tab !== 'outbox' ? 'on' : ''}">الحجوزات</button><button type="button" data-bt="outbox" class="${BT.tab === 'outbox' ? 'on' : ''}">الرسائل التلقائية${n ? ' (' + n + ')' : ''}</button></div><div id="bpg"></div>`); $$('[data-bt]', m).forEach(b => b.onclick = () => { BT.tab = b.dataset.bt; render(); }); m = $('#bpg', m); if (BT.tab === 'outbox') return A.PAGES.outbox(m); }
    const S = A.S, F = BT, T = R.today();
    const sts = [['active', 'الحالية (مؤقت، مؤكد، مقيم)'], ['arr', 'وصول اليوم'], ['dep', 'مغادرة اليوم'], ['hold', 'بانتظار العربون'], ['confirmed', 'مؤكد'], ['in', 'مقيم'], ['out', 'غادر'], ['due', 'عليه مبلغ متبقٍ'], ['cancel', 'ملغى / لم يحضر / انتهت المهلة'], ['all', 'الكل']];
    let h = ph('الحجوزات', 'كل الحجوزات من كل القنوات في مكان واحد', `<button class="btn" id="bx" type="button">${ic('down')}تصدير</button>${act('book') ? '<button class="btn pri" id="nb" type="button">' + ic('plus') + 'حجز جديد</button>' : ''}`)
      + `<div class="filters"><label class="f">الحالة<select id="fS">${opt(sts, F.st)}</select></label><label class="f">الفرع<select id="fB">${branchOpts(F.b || '', 'كل الفروع')}</select></label><label class="f">القناة<select id="fC">${opt(Object.entries(R.CHANNELS), F.c || '', 'كل القنوات')}</select></label><label class="f">بحث<input id="fQ" value="${esc(F.q || '')}" placeholder="اسم، رقم، رمز، وحدة"></label></div><div id="bl"></div>`;
    m.innerHTML = h;
    const list = () => {
      const q = (F.q || '').trim();
      let L = S.bookings.filter(k => {
        const s = F.st;
        if (s === 'active' && R.ACTIVE.indexOf(k.status) < 0) return false;
        if (s === 'arr' && !(k.from === T && (k.status === 'confirmed' || k.status === 'hold'))) return false;
        if (s === 'dep' && !(k.to <= T && k.status === 'in')) return false;
        if (['hold', 'confirmed', 'in', 'out'].indexOf(s) >= 0 && k.status !== s) return false;
        if (s === 'due' && !((k.status === 'in' || k.status === 'out') && R.due(k) > 0.0005)) return false;
        if (s === 'cancel' && ['cancelled', 'noshow', 'expired'].indexOf(k.status) < 0) return false;
        if (F.b && k.branch !== F.b) return false; if (F.c && k.channel !== F.c) return false;
        if (q && (k.name + ' ' + k.phone + ' ' + k.code + ' ' + (k.unit || '') + ' ' + (k.ota || '')).toLowerCase().indexOf(q.toLowerCase()) < 0) return false;
        return true;
      }).sort((a, b) => a.from < b.from ? -1 : a.from > b.from ? 1 : 0);
      A._bl = L;
      $('#bl').innerHTML = L.length ? table(L, k => ['<span class="code">' + esc(k.code) + '</span>', k.name, '<span class="num">' + esc(k.phone) + '</span>', bn(k.branch) + ' — ' + tn(k.branch, k.type) + (k.unit ? ' (' + k.unit + ')' : ''), rng(k.from, k.to), sp(k) + (k.approval === 'pending' ? ' ' + pill('late', 'سعر بانتظار المدير') : ''), R.CHANNELS[k.channel] || '', '<span class="num">' + m3(k.total) + '</span>', '<span class="num">' + m3(R.due(k)) + '</span>'], ['الرمز', 'العميل', 'الرقم', 'الفرع والوحدة', 'التواريخ', 'الحالة', 'القناة', 'الإجمالي', 'المتبقي'], 1) + '<div class="tfoot"><span>' + L.length + ' حجز</span><span>الإجمالي <b class="num">' + m3(L.reduce((a, k) => a + (+k.total || 0), 0)) + '</b> ر.ع — المتبقي <b class="num">' + m3(L.reduce((a, k) => a + Math.max(0, R.due(k)), 0)) + '</b> ر.ع</span></div>' : '<div class="empty">لا توجد حجوزات بهذا الفلتر</div>';
      bindRows($('#bl'));
    };
    list();
    $('#fS').onchange = e => { F.st = e.target.value; list(); }; $('#fB').onchange = e => { F.b = e.target.value; list(); };
    $('#fC').onchange = e => { F.c = e.target.value; list(); }; $('#fQ').oninput = e => { F.q = e.target.value; list(); };
    if ($('#nb')) $('#nb').onclick = () => bookingForm({});
    $('#bx').onclick = () => csv([['الرمز', 'العميل', 'الرقم', 'الجنسية', 'الفرع', 'النوع', 'الوحدة', 'الوصول', 'المغادرة', 'الليالي', 'الحالة', 'القناة', 'الإجمالي', 'المدفوع', 'المتبقي', 'أنشأه', 'تاريخ الإنشاء']].concat(A._bl.map(k => [k.code, k.name, k.phone, k.nat, bn(k.branch), tn(k.branch, k.type), k.unit, k.from, k.to, R.nn(k.from, k.to), R.STATUS[k.status], R.CHANNELS[k.channel], m3(k.total), m3(R.paid(k)), m3(R.due(k)), k.by, new Date(k.at).toISOString().slice(0, 10)])), 'الحجوزات-' + R.today());
  };

  /* نموذج الحجز: جديد أو تعديل */
  function bookingForm(pre, editId) {
    const S = A.S, ed = editId ? clone(byId('bookings', editId)) : null, k = ed || Object.assign({ channel: '', guests: 2, from: R.today(), to: R.add(R.today(), 1) }, pre);
    if (!k.branch) k.branch = (S.settings.branches[0] || {}).id; if (!k.type) k.type = ((R.branch(S, k.branch) || { types: [{}] }).types[0] || {}).id;
    const refs = [['', 'لا يوجد'], ['friend', 'إحالة من عميل سابق'], ['broker', 'سمسار / وسيط'], ['agency', 'مكتب سفريات'], ['corporate', 'شركة / جهة']];
    const html = `<div class="grid3"><label class="f">اسم العميل *<input id="bN" value="${esc(k.name || '')}"></label><label class="f">رقم الجوال (واتساب) *<input id="bP" inputmode="tel" value="${esc(k.phone || '')}" placeholder="9XXXXXXX"></label><label class="f">الجنسية<input id="bNat" value="${esc(k.nat || '')}"></label>
      <label class="f">عدد الأشخاص<input id="bG" type="number" min="1" value="${k.guests || 2}"></label><label class="f">مصدر الحجز *<select id="bC">${opt(Object.entries(R.CHANNELS), k.channel, 'اختر المصدر')}</select></label><label class="f" id="otaW">رقم حجز Booking.com<input id="bOta" value="${esc(k.ota || '')}"></label><label class="f">الإعلان / الحملة<input id="bAd" value="${esc(k.ad || '')}" placeholder="اختياري"></label>
      <label class="f">الفرع *<select id="bB">${branchOpts(k.branch)}</select></label><label class="f">نوع الوحدة *<select id="bT">${typeOpts(k.branch, k.type)}</select></label><span></span>
      <label class="f">الوصول *<input type="date" id="bF" value="${k.from}"></label><label class="f">المغادرة *<input type="date" id="bTo" value="${k.to}"></label><label class="f">الإجمالي المتفق عليه (ر.ع)<input id="bTot" type="number" step="0.001" value="${ed ? ed.total : ''}"></label>
      <label class="f">مصدر الإحالة<select id="bRT">${opt(refs, k.refType || '')}</select></label><label class="f">رقم/اسم المُحيل<input id="bR" value="${esc(k.ref || '')}"></label><span></span></div>
      <div id="bSum"></div>
      ${ed ? '' : `<div class="card" style="margin-top:10px"><label class="f" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="bPaid"> العميل دفع العربون الآن (أو الحجز من Booking.com مدفوع)</label><div class="grid3" id="bPayW" hidden><label class="f">المبلغ المدفوع<input id="bPA" type="number" step="0.001"></label><label class="f">طريقة الدفع<select id="bPM">${opt(PM)}</select></label><label class="f">رقم العملية<input id="bPR"></label></div></div>`}
      <label class="f" style="margin-top:8px">ملاحظات<textarea id="bNote">${esc(k.note || '')}</textarea></label>
      <div class="row" style="margin-top:12px"><button class="btn pri" id="bSave" type="button">${ed ? 'حفظ التعديل' : 'إنشاء الحجز'}</button><button class="btn" id="bQ" type="button">نسخ عرض السعر</button><button class="btn wa" id="bQW" type="button">إرسال العرض واتساب</button></div>`;
    modal(ed ? 'تعديل الحجز ' + ed.code : 'حجز جديد', html, b => {
      let q = null, touched = !!ed;
      const upd = () => {
        const br = val(b, '#bB'), ty = val(b, '#bT'), f = val(b, '#bF'), t = val(b, '#bTo');
        $('#otaW', b).style.visibility = val(b, '#bC') === 'booking' ? 'visible' : 'hidden';
        if (!f || !t || t <= f) { $('#bSum', b).innerHTML = '<div class="note b">تاريخ المغادرة يجب أن يكون بعد الوصول</div>'; q = null; return; }
        const fr = R.free(S, br, ty, f, t, ed && ed.id); q = R.price(S, br, ty, f, t);
        if (!touched && !q.err) $('#bTot', b).value = m3(q.sub);
        const tot = +$('#bTot', b).value || 0;
        let s = fr.min < 1 ? `<div class="note b">لا توجد وحدة فاضية من هذا النوع طوال الفترة (الليالي الممتلئة: ${fr.per.filter(x => x.f < 1).map(x => dm(x.d)).join('، ')}). لن يُسمح بالحجز حتى لا يحصل تداخل.</div>` : `<div class="note g">متاح: ${fr.min} وحدة من ${fr.cap} طوال الفترة</div>`;
        if (q.err) s += `<div class="note w">${esc(q.err)}. يمكنك إدخال الإجمالي يدوياً.</div>`;
        else {
          s += `<div class="card" style="margin:6px 0"><div class="row"><b class="grow">${q.n} ليلة</b>${q.groups.map(g => '<span class="mute num">' + dm(g.from) + (g.n > 1 ? '–' + dm(g.to) : '') + ': ' + g.n + '×' + m3(g.rate) + '</span>').join(' · ')}</div>
            <div class="row" style="margin-top:6px"><span>السعر المعلن: <b class="num">${m3(q.sub)}</b></span><span>الحد الأدنى: <b class="num">${m3(q.min)}</b></span><span>العربون ${S.settings.depositPct}%: <b class="num">${m3(R.deposit(S, tot || q.sub))}</b></span></div></div>`;
          if (tot && tot < q.min - 0.0005) s += '<div class="note w">الإجمالي أقل من الحد الأدنى المعتمد. سيُحفظ الحجز وينتظر موافقة المدير العام على السعر.</div>';
        }
        $('#bSum', b).innerHTML = s;
      };
      $('#bB', b).onchange = () => { $('#bT', b).innerHTML = typeOpts(val(b, '#bB')); upd(); };
      ['#bT', '#bF', '#bTo', '#bC'].forEach(s => $(s, b).onchange = upd);
      $('#bTot', b).oninput = () => { touched = true; upd(); };
      if ($('#bPaid', b)) $('#bPaid', b).onchange = e => { $('#bPayW', b).hidden = !e.target.checked; if (e.target.checked) { $('#bPA', b).value = m3(R.deposit(S, +$('#bTot', b).value || 0)); if (val(b, '#bC') === 'booking') $('#bPM', b).value = 'booking'; } };
      upd();
      const draft = () => ({ name: val(b, '#bN'), phone: val(b, '#bP'), branch: val(b, '#bB'), type: val(b, '#bT'), from: val(b, '#bF'), to: val(b, '#bTo') });
      $('#bQ', b).onclick = () => { if (!q || q.err) { toast('لا يوجد سعر لهذه الفترة'); return; } copy(quoteText(draft(), q, +$('#bTot', b).value || q.sub)); };
      $('#bQW', b).onclick = () => { if (!q || q.err) { toast('لا يوجد سعر لهذه الفترة'); return; } const d = draft(); if (!d.phone) { toast('اكتب رقم العميل'); return; } wa(d.phone, quoteText(d, q, +$('#bTot', b).value || q.sub)); if (pre.leadId) markLead(pre.leadId, 'quoted', +$('#bTot', b).value || q.sub); };
      $('#bSave', b).onclick = () => {
        const o = ed || { code: R.code('NS', Date.now()), pays: [], log: [], status: 'hold' };
        Object.assign(o, draft(), { nat: val(b, '#bNat'), guests: +val(b, '#bG') || 1, channel: val(b, '#bC'), ad: val(b, '#bAd'), ota: val(b, '#bOta'), refType: val(b, '#bRT'), ref: val(b, '#bR'), note: val(b, '#bNote') });
        o.phone = R.normPhone(o.phone);
        if (!o.channel) { toast('اختر مصدر الحجز'); return; }
        const tot = +$('#bTot', b).value; if (!(tot > 0)) { toast('أدخل الإجمالي'); return; }
        o.sub = q && !q.err ? q.sub : tot; o.minTotal = q && !q.err ? q.min : tot; o.total = R.r3(tot); o.dep = R.deposit(S, o.total);
        if (o.total < o.minTotal - 0.0005) { if (o.approval !== 'approved' || (ed && ed.total !== o.total)) o.approval = 'pending'; } else if (o.approval === 'pending') delete o.approval;
        if (!ed) {
          o.holdUntil = Date.now() + (+S.settings.holdHours || 24) * 36e5;
          if (pre.leadId) o.leadId = pre.leadId;
          if ($('#bPaid', b).checked) { const amt = +$('#bPA', b).value || 0; if (amt > 0) { o.pays.push({ amt: R.r3(amt), m: val(b, '#bPM'), ref: val(b, '#bPR'), at: Date.now(), by: A.USER.name }); o.status = 'confirmed'; } }
          logA(o, 'أُنشئ الحجز (' + R.STATUS[o.status] + ')');
        } else logA(o, 'عُدّل الحجز');
        save('bookings', o).then(x => { toast(ed ? 'تم حفظ التعديل' : 'تم إنشاء الحجز ' + x.code); if (pre.leadId) markLead(pre.leadId, 'won', x.total, x.id); showBooking(x.id); });
      };
    });
  }
  const PM = [['link', 'رابط دفع'], ['cash', 'كاش'], ['card', 'بطاقة / فيزا'], ['transfer', 'تحويل بنكي'], ['booking', 'Booking.com']];
  function markLead(id, st, amt, bid) { const l = byId('leads', id); if (!l) return; const o = clone(l); o.status = st; if (amt) o.quote = amt; if (bid) o.bookingId = bid; if (!o.first) o.first = Date.now(); logA(o, 'الحالة: ' + (LEADST[st] || st)); save('leads', o); }
  const LEADST = { new: 'جديد', contacted: 'تم التواصل', quoted: 'أُرسل العرض', followup: 'متابعة لاحقة', won: 'حجز ✔', lost: 'لم يحجز' };

  /* تفاصيل الحجز وكل إجراءاته */
  function showBooking(id) {
    const k = byId('bookings', id); if (!k) { toast('الحجز غير موجود'); return; }
    const paid = R.paid(k), due = R.due(k), st = k.status;
    const kv = (a, b) => '<dt>' + a + '</dt><dd>' + b + '</dd>';
    let h = `<div class="row" style="margin-bottom:8px">${sp(k)}${k.approval === 'pending' ? pill('late', 'السعر بانتظار موافقة المدير') : k.approval === 'approved' ? pill('won', 'السعر معتمد') : ''}${k.depDecision === 'pending' ? pill('late', 'قرار العربون عند المدير') : ''}<span class="grow"></span>${st === 'hold' ? '<span class="mute">تنتهي المهلة خلال <b>' + left(k.holdUntil) + '</b></span>' : ''}</div>
      <dl class="kv">${kv('العميل', esc(k.name) + (k.nat ? ' — ' + esc(k.nat) : ''))}${kv('الجوال', '<span class="num">' + esc(k.phone) + '</span> <button class="btn sm wa" id="kWa" type="button">واتساب</button> <button class="btn sm" id="kTel" type="button">اتصال</button>')}
      ${kv('الفرع', esc(bn(k.branch)) + ' — ' + esc(tn(k.branch, k.type)) + (k.unit ? ' — وحدة <b>' + esc(k.unit) + '</b>' : ''))}${kv('التواريخ', dmy(k.from) + ' ← ' + dmy(k.to) + ' (' + R.nn(k.from, k.to) + ' ليلة) — ' + (k.guests || '') + ' أشخاص')}
      ${kv('القناة', esc(R.CHANNELS[k.channel] || '') + (k.ota ? ' — رقم Booking: ' + esc(k.ota) : '') + (k.ref ? ' — إحالة: ' + esc(k.ref) : ''))}
      ${k.idDone ? kv('الهوية', 'تم التصوير' + (k.idNo ? ' — ' + esc(k.idNo) : '')) : ''}${k.contract ? kv('العقد', 'موقّع' + (k.contractNo ? ' — ' + esc(k.contractNo) : '')) : ''}${k.note ? kv('ملاحظات', esc(k.note)) : ''}${k.cancelReason ? kv('سبب الإلغاء', esc(k.cancelReason)) : ''}${k.cancelCalc && k.cancelCalc.paid > 0 ? kv('المقترح حسب السياسة', k.cancelCalc.grace ? 'ضمن فترة السماح — يُسترد ' + m3(k.cancelCalc.refund) + ' ر.ع' : 'خصم ' + k.cancelCalc.pct + '% = ' + m3(k.cancelCalc.fee) + ' ر.ع — يُسترد ' + m3(k.cancelCalc.refund) + ' ر.ع') : ''}${k.depResult ? kv('قرار العربون', esc(k.depResult)) : ''}</dl>
      <div class="money"><div><span>الإجمالي${k.sub && k.total < k.sub ? ' (المعلن ' + m3(k.sub) + ')' : ''}</span><b class="num">${m3(k.total)}</b></div><div><span>العربون ${A.S.settings.depositPct}%</span><b class="num">${m3(k.dep)}</b></div><div><span>المدفوع</span><b class="num" style="color:var(--good)">${m3(paid)}</b></div><div><span>المتبقي</span><b class="num" style="color:${due > 0.0005 ? 'var(--bad)' : 'var(--good)'}">${m3(due)}</b></div></div>`;
    if (k.pays && k.pays.length) h += '<h3>الدفعات</h3><div class="tw"><table><tbody>' + k.pays.map(p => `<tr><td class="num">${m3(p.amt)}</td><td>${esc((PM.find(x => x[0] === p.m) || [, p.m])[1])}</td><td>${esc(p.ref || '')}</td><td class="mute">${dt(p.at)} — ${esc(p.by || '')}</td></tr>`).join('') + '</tbody></table></div>';
    const B = [];
    if (st === 'hold') { if (act('pay')) B.push(['pay', 'تسجيل دفع العربون', 'pri']); B.push(['extend', 'تمديد المهلة 24 ساعة']); }
    if (st === 'confirmed' && act('checkin')) B.push(['in', 'تسجيل الوصول', 'pri']);
    if ((st === 'confirmed' || st === 'in') && act('pay') && due > 0.0005) B.push(['pay', 'تسجيل دفعة']);
    if (st === 'in' && act('checkin')) B.push(['out', 'تسجيل المغادرة', 'pri']);
    if (R.ACTIVE.indexOf(st) >= 0 && act('book')) B.push(['edit', st === 'in' ? 'تمديد / تعديل' : 'تعديل']);
    if (st === 'hold' || st === 'confirmed') { B.push(['cancel', 'إلغاء', 'bad']); if (st === 'confirmed' && k.from <= R.today()) B.push(['noshow', 'لم يحضر', 'bad']); }
    if (st === 'in' || st === 'out') B.push(['ticket', 'فتح شكوى / طلب']);
    if (act('approve') && k.approval === 'pending') { B.push(['appr', 'اعتماد السعر', 'pri']); B.push(['rej', 'رفض السعر', 'bad']); }
    if (act('decide') && k.depDecision === 'pending') { B.push(['dRef', 'استرداد العربون']); B.push(['dKeep', 'عدم الاسترداد']); B.push(['dMove', 'تحويله لحجز آخر']); }
    if (st === 'expired' && act('book')) B.push(['revive', 'إعادة الحجز (إن كان متاحاً)']);
    h += '<div class="row" style="margin-top:12px">' + B.map(x => `<button class="btn ${x[2] || ''}" data-a="${x[0]}" type="button">${x[1]}</button>`).join('') + '</div>';
    const msgs = Object.keys(MSG).filter(x => (x === 'hold' || x === 'remind') ? st === 'hold' : x === 'confirm' ? (st === 'confirmed') : x === 'loc' ? (st === 'confirmed') : x === 'review' ? st === 'out' : false);
    if (msgs.length) h += '<h3>رسائل العميل</h3><div class="row">' + msgs.map(x => `<button class="btn wa sm" data-m="${x}" type="button">${ic('wa')}${MSG[x].n}${k.sent && k.sent[x] ? ' ✓' : ''}</button><button class="btn sm" data-mc="${x}" type="button">نسخ</button>`).join('') + '</div>';
    h += '<div class="log">' + (k.log || []).slice().reverse().map(l => dt(l.at) + ' — ' + esc(l.by || '') + ': ' + esc(l.a)).join('<br>') + '<br>أُنشئ ' + dt(k.at) + ' بواسطة ' + esc(k.by || '') + '</div>';
    modal('الحجز ' + k.code, h, b => {
      $('#kWa', b).onclick = () => wa(k.phone); $('#kTel', b).onclick = () => tel(k.phone);
      $$('[data-m]', b).forEach(x => x.onclick = () => sendMsg(k, x.dataset.m).then(() => showBooking(k.id)));
      $$('[data-mc]', b).forEach(x => x.onclick = () => copy(MSG[x.dataset.mc].f(k)));
      $$('[data-a]', b).forEach(x => x.onclick = () => bAction(k, x.dataset.a));
    });
  }
  function bAction(k0, a) {
    const k = clone(k0), done = (msg) => save('bookings', k).then(() => { toast(msg); showBooking(k.id); });
    if (a === 'edit') return bookingForm({}, k.id);
    if (a === 'extend') { k.holdUntil = Math.max(Date.now(), k.holdUntil || 0) + 24 * 36e5; logA(k, 'مُددت مهلة العربون حتى ' + dt(k.holdUntil)); return done('تم التمديد'); }
    if (a === 'appr') { k.approval = 'approved'; logA(k, 'اعتمد المدير السعر ' + m3(k.total)); return done('تم اعتماد السعر'); }
    if (a === 'rej') { k.approval = 'rejected'; k.total = k.minTotal; k.dep = R.deposit(A.S, k.total); logA(k, 'رفض المدير السعر وأُعيد للحد الأدنى ' + m3(k.total)); return done('أُعيد السعر للحد الأدنى — أبلغ العميل'); }
    if (a === 'dRef' || a === 'dKeep' || a === 'dMove') { k.depDecision = 'done'; k.depResult = { dRef: 'يُسترد العربون للعميل', dKeep: 'لا يُسترد العربون', dMove: 'يُحوَّل العربون لحجز بتاريخ آخر' }[a]; logA(k, 'قرار المدير: ' + k.depResult); return done('تم تسجيل القرار'); }
    if (a === 'revive') { k.status = 'hold'; k.holdUntil = Date.now() + (+A.S.settings.holdHours || 24) * 36e5; logA(k, 'أُعيد الحجز بمهلة جديدة'); return done('أُعيد الحجز'); }
    if (a === 'ticket') return A.ticketForm({ bcode: k.code, name: k.name, phone: k.phone, branch: k.branch, unit: k.unit });
    if (a === 'pay') {
      const def = R.paid(k) < k.dep ? k.dep - R.paid(k) : R.due(k);
      return modal('تسجيل دفعة — ' + k.code, `<div class="grid3"><label class="f">المبلغ (ر.ع)<input id="pA" type="number" step="0.001" value="${m3(def)}"></label><label class="f">الطريقة<select id="pM">${opt(PM, k.channel === 'booking' ? 'booking' : 'link')}</select></label><label class="f">رقم العملية / الإيصال<input id="pR"></label></div><div class="row" style="margin-top:12px"><button class="btn pri" id="pS" type="button">حفظ</button></div>`, b => {
        $('#pS', b).onclick = () => { const amt = +$('#pA', b).value; if (!(amt > 0)) { toast('أدخل المبلغ'); return; } k.pays = k.pays || []; k.pays.push({ amt: R.r3(amt), m: val(b, '#pM'), ref: val(b, '#pR'), at: Date.now(), by: A.USER.name }); logA(k, 'دفعة ' + m3(amt)); if (k.status === 'hold' && R.paid(k) >= k.dep - 0.0005) { k.status = 'confirmed'; logA(k, 'تأكد الحجز بعد دفع العربون'); } done('تم تسجيل الدفعة'); };
      });
    }
    if (a === 'in') {
      const S = A.S, T0 = R.type(S, k.branch, k.type), busy = {}; S.bookings.filter(o => o.status === 'in' && o.branch === k.branch && o.unit).forEach(o => { busy[o.unit] = 1; });
      const units = (T0 ? T0.units : []).filter(u => !busy[u] && R.unitState(S, k.branch, u) === 'ready');
      return modal('تسجيل وصول — ' + k.name, `${k.from !== R.today() ? '<div class="note w">تاريخ الوصول في الحجز ' + dmy(k.from) + '</div>' : ''}<div class="grid2"><label class="f">رقم الوحدة *<select id="iU">${opt(units, k.unit, units.length ? 'اختر وحدة جاهزة' : 'لا توجد وحدة جاهزة من هذا النوع')}</select></label><label class="f">رقم الهوية / الجواز<input id="iN" value="${esc(k.idNo || '')}"></label>
        <label class="f" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="iI" ${k.idDone ? 'checked' : ''}> تم تصوير الهوية / الجواز</label><label class="f" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="iC" ${k.contract ? 'checked' : ''}> تم توقيع العقد</label>
        <label class="f">رقم العقد<input id="iCN" value="${esc(k.contractNo || '')}"></label><span></span><label class="f">تحصيل المتبقي الآن (ر.ع)<input id="iA" type="number" step="0.001" value="${m3(R.due(k))}"></label><label class="f">الطريقة<select id="iM">${opt(PM, 'cash')}</select></label></div>
        <p class="mute">صورة الهوية تُرفع في الوضع المباشر وتُحفظ في مجلد خاص بالإدارة فقط.</p><div class="row"><button class="btn pri" id="iS" type="button">تأكيد الوصول</button></div>`, b => {
        $('#iS', b).onclick = () => {
          if (!val(b, '#iU')) { toast('اختر رقم الوحدة'); return; } if (!$('#iI', b).checked || !$('#iC', b).checked) { toast('لا يتم الوصول قبل تصوير الهوية وتوقيع العقد'); return; }
          Object.assign(k, { unit: val(b, '#iU'), idNo: val(b, '#iN'), idDone: true, contract: true, contractNo: val(b, '#iCN'), status: 'in', inAt: Date.now() });
          const amt = +$('#iA', b).value; if (amt > 0) k.pays.push({ amt: R.r3(amt), m: val(b, '#iM'), at: Date.now(), by: A.USER.name, ref: 'عند الوصول' });
          logA(k, 'تم الوصول — وحدة ' + k.unit); done('تم تسجيل الوصول');
        };
      });
    }
    if (a === 'out') {
      const due = R.due(k);
      return modal('تسجيل مغادرة — ' + k.name, `${due > 0.0005 ? '<div class="note b">على العميل مبلغ متبقٍ ' + m3(due) + ' ر.ع</div><label class="f" style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" id="oD"> أعلم بالمتبقي ويُسجَّل مديونية</label>' : '<div class="note g">لا يوجد مبلغ متبقٍ</div>'}<p>بعد المغادرة تتحول الوحدة ${esc(k.unit || '')} إلى «تنظيف».</p><div class="row"><button class="btn pri" id="oS" type="button">تأكيد المغادرة</button></div>`, b => {
        $('#oS', b).onclick = () => { if (due > 0.0005 && !$('#oD', b).checked) { toast('أكّد تسجيل المتبقي'); return; } k.status = 'out'; k.outAt = Date.now(); logA(k, 'غادر العميل' + (due > 0.0005 ? ' وعليه ' + m3(due) : '')); save('bookings', k).then(() => (k.unit ? ST.setUnit(k.branch, k.unit, 'cleaning') : null)).then(() => { toast('تم تسجيل المغادرة'); showBooking(k.id); }); };
      });
    }
    if (a === 'cancel' || a === 'noshow') {
      return modal(a === 'cancel' ? 'إلغاء الحجز' : 'لم يحضر العميل', `<label class="f">السبب *<textarea id="cR"></textarea></label>${cfNote(k, a)}<div class="row"><button class="btn bad" id="cS" type="button">تأكيد</button></div>`, b => {
        $('#cS', b).onclick = () => { const r = val(b, '#cR'); if (!r) { toast('اكتب السبب'); return; } k.status = a === 'cancel' ? 'cancelled' : 'noshow'; k.cancelReason = r; k.cancelCalc = R.cancelFee(A.S, k, Date.now(), a === 'noshow'); if (R.paid(k) > 0) k.depDecision = 'pending'; logA(k, R.STATUS[k.status] + ': ' + r); done('تم'); };
      });
    }
  }

  /* ---------- الرسائل التلقائية (قائمة الإرسال) ---------- */
  function cfNote(k, a) {
    const c = R.cancelFee(A.S, k, Date.now(), a === 'noshow'); if (!(c.paid > 0)) return '';
    return '<div class="note w">العميل دفع ' + m3(c.paid) + ' ر.ع. حسب سياسة الإلغاء: ' + (c.grace ? 'ضمن فترة السماح، بدون خصم' : 'متبقٍ ' + c.days + ' يوم للوصول، خصم ' + c.pct + '% = ' + m3(c.fee) + ' ر.ع') + ' ← المسترد المقترح <b>' + m3(c.refund) + '</b> ر.ع. القرار النهائي للمدير العام.</div>';
  }
  function outbox() {
    const S = A.S, now = Date.now(), T = R.today(), T1 = R.add(T, 1), o = [];
    S.bookings.forEach(k => {
      const s = k.sent || {};
      if (k.status === 'hold' && !s.hold) o.push([k, 'hold']);
      if (k.status === 'hold' && s.hold && k.holdUntil > now) {
        /* سلم التذكير: بعد س1 ثم س2 من أول رسالة، ثم قبل انتهاء المهلة. تظهر آخر خطوة مستحقة فقط */
        const st = S.settings, steps = [['rem1', s.hold + (+st.remind1H || 1) * 36e5], ['rem2', s.hold + (+st.remind2H || 6) * 36e5], ['remind', k.holdUntil - (+st.remindBeforeHoldEnd || 2) * 36e5]];
        let li = -1; steps.forEach((x, i) => { if (now >= x[1]) li = i; });
        if (li >= 0 && !steps.slice(li).some(x => s[x[0]])) o.push([k, steps[li][0]]);
      }
      if (k.status === 'confirmed' && !s.confirm) o.push([k, 'confirm']);
      if (k.status === 'confirmed' && (k.from === T || k.from === T1) && !s.loc) o.push([k, 'loc']);
      if (k.status === 'out' && !s.review && k.outAt && now - k.outAt < 14 * 864e5) o.push([k, 'review']);
    });
    return o;
  }

  Object.assign(A, { ic, rng, ph, $, $$, esc, m3, dm, dmy, dt, ago, left, toast, bn, tn, opt, branchOpts, typeOpts, allTypes, pill, sp, wa, tel, copy, logA, clone, save, byId, val, csv, modal, close, can, act, MSG, sendMsg, quoteText, outbox, table, bindRows, render, go, nav, bookingForm, showBooking, markLead, LEADST, PM });
  return A;
})();

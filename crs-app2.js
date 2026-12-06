/* مركز الحجوزات وخدمة العملاء — الواجهة (الجزء 2: المتابعة، المكالمات، الشكاوى، واتساب، الرسائل، العملاء، التقارير، الإعدادات، الدخول) */
(function (A) {
  'use strict';
  const R = CRSR, ST = CRSStore, { $, $$, esc, m3, dm, dmy, dt, ago, toast, bn, tn, opt, branchOpts, typeOpts, allTypes, pill, sp, wa, tel, copy, logA, clone, save, byId, val, csv, modal, close, act, table, bindRows, render, go, LEADST } = A;
  const S = () => A.S;

  /* ======================= العملاء: متابعة + مكالمات + ولاء ======================= */
  A.PAGES.clients = function (m) {
    const F = A.F.clients = A.F.clients || { tab: 'leads' };
    const T = [['leads', 'متابعة العملاء'], ['calls', 'المكالمات'], ['customers', 'العملاء والولاء']].filter(x => A.can(x[0]));
    if (!T.find(x => x[0] === F.tab)) F.tab = T[0][0];
    const late = S().leads.filter(l => R.leadLate(S(), l, Date.now())).length, missed = S().calls.filter(c => c.res === 'missed' && !c.done).length, cnt = { leads: late, calls: missed };
    m.innerHTML = '<div class="tabs">' + T.map(x => `<button type="button" data-ct="${x[0]}" class="${F.tab === x[0] ? 'on' : ''}">${x[1]}${cnt[x[0]] ? ' (' + cnt[x[0]] + ')' : ''}</button>`).join('') + '</div><div id="cpg"></div>';
    $$('[data-ct]', m).forEach(b => b.onclick = () => { F.tab = b.dataset.ct; render(); });
    A.PAGES[F.tab]($('#cpg', m));
  };

  /* ======================= متابعة العملاء ======================= */
  A.PAGES.leads = function (m) {
    const F = A.F.leads = A.F.leads || { st: 'open' }, now = Date.now();
    const sts = [['open', 'المفتوحون'], ['late', 'متأخرون / بلا متابعة'], ['new', 'جديد'], ['contacted', 'تم التواصل'], ['quoted', 'أُرسل العرض'], ['followup', 'متابعة لاحقة'], ['monthly', 'إيجار شهري / سنوي'], ['won', 'حجزوا'], ['lost', 'لم يحجزوا'], ['all', 'الكل']];
    m.innerHTML = `<div class="row" style="margin-bottom:10px"><h2 class="grow" style="margin:0">متابعة العملاء</h2><button class="btn pri" id="nl" type="button">+ عميل محتمل</button></div>
      <p class="mute" style="margin-top:0">كل من سأل ولم يحجز يبقى هنا حتى يحجز أو يُسجَّل سبب عدم حجزه. الجديد يتأخر بعد ${S().settings.leadSlaMin} دقيقة بلا تواصل.</p>
      <div class="card"><div class="grid3"><label class="f">الحالة<select id="lS">${opt(sts, F.st)}</select></label><label class="f">المسؤول<select id="lA">${opt(agents(), F.a || '', 'الكل')}</select></label><label class="f">بحث<input id="lQ" value="${esc(F.q || '')}"></label></div></div><div id="ll"></div>`;
    const list = () => {
      const q = (F.q || '').toLowerCase();
      const L = S().leads.filter(l => {
        const open = l.status !== 'won' && l.status !== 'lost';
        if (F.st === 'open' && !open) return false; if (F.st === 'late' && !R.leadLate(S(), l, now)) return false;
        if (F.st === 'monthly' && !(l.term && l.term !== 'daily')) return false;
        if (['new', 'contacted', 'quoted', 'followup', 'won', 'lost'].indexOf(F.st) >= 0 && l.status !== F.st) return false;
        if (F.a && (l.to || '') !== F.a) return false;
        if (q && (l.name + ' ' + l.phone + ' ' + (l.note || '')).toLowerCase().indexOf(q) < 0) return false; return true;
      }).sort((a, b) => (R.leadLate(S(), b, now) - R.leadLate(S(), a, now)) || ((a.next || a.at) - (b.next || b.at)));
      $('#ll').innerHTML = L.length ? table(L, l => [l.name || '—', '<span class="num">' + esc(l.phone) + '</span>', (R.CHANNELS[l.channel] || '') + (l.term && l.term !== 'daily' ? ' ' + pill('urgent', TERMS[l.term]) : ''), (l.branch ? bn(l.branch) : 'أي فرع') + (l.type ? ' — ' + tn(l.branch, l.type) : ''), l.from ? A.rng(l.from, l.to2) : '—',
        pill(l.status === 'won' ? 'won' : l.status === 'lost' ? 'lost' : '', LEADST[l.status]) + (R.leadLate(S(), l, now) ? ' ' + pill('late', 'متأخر') : '') + (l.lost ? '<div class="mute">' + esc(l.lost) + '</div>' : ''),
        l.next && l.status !== 'won' && l.status !== 'lost' ? dt(l.next) : '', l.to || '—', ago(l.at)], ['العميل', 'الرقم', 'القناة', 'المطلوب', 'التواريخ', 'الحالة', 'موعد المتابعة', 'المسؤول', 'منذ'], 1, 'leads') : '<div class="empty">لا يوجد</div>';
      bindRows($('#ll'));
    };
    list();
    $('#lS').onchange = e => { F.st = e.target.value; list(); }; $('#lA').onchange = e => { F.a = e.target.value; list(); }; $('#lQ').oninput = e => { F.q = e.target.value; list(); };
    $('#nl').onclick = () => leadForm({});
  };
  const TERMS = { daily: 'يومي', monthly: 'شهري', yearly: 'سنوي' };
  function agents() { const m = {}; [A.USER.name].concat(S().leads.map(l => l.to), S().bookings.map(k => k.by), Object.keys(S().settings.users || {})).forEach(n => { if (n && n !== 'تجريبي' && n !== 'النظام') m[n] = 1; }); return Object.keys(m); }
  function leadForm(pre, id) {
    const ed = id ? clone(byId('leads', id)) : null, l = ed || Object.assign({ channel: '', term: 'daily', status: 'new', to: A.USER.name }, pre);
    modal(ed ? 'تعديل عميل محتمل' : 'عميل محتمل جديد', `<div class="grid3"><label class="f">الاسم<input id="lN" value="${esc(l.name || '')}"></label><label class="f">الجوال *<input id="lP" value="${esc(l.phone || '')}" inputmode="tel"></label><label class="f">مصدر العميل *<select id="lC">${opt(Object.entries(R.CHANNELS), l.channel, 'اختر المصدر')}</select></label>
      <label class="f">الفرع<select id="lB">${branchOpts(l.branch || '', 'أي فرع')}</select></label><label class="f">النوع<select id="lT">${opt(allTypes(), l.type || '', 'غير محدد')}</select></label><label class="f">الأشخاص<input id="lG" type="number" value="${l.guests || ''}"></label>
      <label class="f">الوصول<input id="lF" type="date" value="${l.from || ''}"></label><label class="f">المغادرة<input id="lTo" type="date" value="${l.to2 || ''}"></label><label class="f">المسؤول<input id="lA" value="${esc(l.to || A.USER.name)}" list="agl"><datalist id="agl">${agents().map(a => '<option value="' + esc(a) + '">').join('')}</datalist></label><label class="f">نوع الإيجار<select id="lTm">${opt(Object.entries(TERMS), l.term || 'daily')}</select></label></div>
      <label class="f" style="margin-top:8px">ملاحظة<textarea id="lNo">${esc(l.note || '')}</textarea></label><div class="row" style="margin-top:10px"><button class="btn pri" id="lSv" type="button">حفظ</button></div>`, b => {
      $('#lSv', b).onclick = () => {
        const o = ed || { status: 'new', log: [] };
        Object.assign(o, { name: val(b, '#lN'), phone: R.normPhone(val(b, '#lP')), channel: val(b, '#lC'), branch: val(b, '#lB'), type: val(b, '#lT'), guests: +val(b, '#lG') || '', from: val(b, '#lF'), to2: val(b, '#lTo'), to: val(b, '#lA'), note: val(b, '#lNo'), term: val(b, '#lTm') || 'daily' });
        if (!o.phone) { toast('رقم الجوال مطلوب'); return; }
        if (!o.channel) { toast('اختر مصدر العميل'); return; }
        if (o.term !== 'daily' && !o.next && (o.status === 'new' || o.status === 'contacted')) { o.next = new Date(R.afterSeason(S()) + 'T09:00:00').getTime(); o.status = 'followup'; logA(o, 'مسار الإيجار ' + TERMS[o.term] + ': متابعة بعد الموسم ' + dmy(R.afterSeason(S()))); }
        const dup = !ed && S().leads.find(x => x.phone === o.phone && x.status !== 'won' && x.status !== 'lost'); if (dup) { toast('هذا الرقم موجود في المتابعة'); showLead(dup.id); return; }
        if (!ed) logA(o, 'أُضيف'); save('leads', o).then(x => { toast('تم الحفظ'); showLead(x.id); });
      };
    });
  }
  /* ملاحظة: «to» في العميل المحتمل = المسؤول، و«to2» = تاريخ المغادرة (لتفادي تعارض الأسماء مع الحجز) */
  function showLead(id) {
    const l = byId('leads', id); if (!l) return; const now = Date.now(), open = l.status !== 'won' && l.status !== 'lost';
    const h = `<div class="row">${pill(l.status === 'won' ? 'won' : l.status === 'lost' ? 'lost' : '', LEADST[l.status])}${R.leadLate(S(), l, now) ? pill('late', 'متأخر') : ''}<span class="grow"></span><span class="mute">المسؤول: ${esc(l.to || '—')}</span></div>
      <dl class="kv" style="margin-top:8px"><dt>العميل</dt><dd>${esc(l.name || '—')} — <span class="num">${esc(l.phone)}</span></dd><dt>القناة</dt><dd>${esc(R.CHANNELS[l.channel] || '')}</dd><dt>المطلوب</dt><dd>${l.branch ? esc(bn(l.branch)) : 'أي فرع'} ${l.type ? '— ' + esc(tn(l.branch, l.type) || '') : ''} ${l.guests ? '— ' + l.guests + ' أشخاص' : ''}</dd>
      ${l.term && l.term !== 'daily' ? '<dt>نوع الإيجار</dt><dd>' + TERMS[l.term] + ' — يبدأ بعد الموسم</dd>' : ''}<dt>التواريخ</dt><dd>${l.from ? dmy(l.from) + ' ← ' + dmy(l.to2) : '—'}</dd>${l.quote ? '<dt>العرض</dt><dd class="num">' + m3(l.quote) + '</dd>' : ''}${l.next && open ? '<dt>المتابعة</dt><dd>' + dt(l.next) + '</dd>' : ''}${l.lost ? '<dt>سبب عدم الحجز</dt><dd>' + esc(l.lost) + '</dd>' : ''}${l.note ? '<dt>ملاحظة</dt><dd>' + esc(l.note) + '</dd>' : ''}</dl>
      <div class="row" style="margin-top:12px"><button class="btn wa" data-a="wa" type="button">واتساب</button><button class="btn" data-a="tel" type="button">اتصال</button>
      ${open ? `<button class="btn" data-a="contacted" type="button">تم التواصل</button><button class="btn pri" data-a="book" type="button">تحويل إلى حجز / عرض سعر</button><button class="btn" data-a="next" type="button">موعد متابعة</button><button class="btn" data-a="move" type="button">تحويل لموظف</button><button class="btn bad" data-a="lost" type="button">لم يحجز</button>` : ''}
      ${l.bookingId ? '<button class="btn" data-a="bk" type="button">فتح الحجز</button>' : ''}<button class="btn" data-a="edit" type="button">تعديل</button></div>
      <div class="log">${(l.log || []).slice().reverse().map(x => dt(x.at) + ' — ' + esc(x.by || '') + ': ' + esc(x.a)).join('<br>')}<br>أُضيف ${dt(l.at)} بواسطة ${esc(l.by || '')}</div>`;
    modal('عميل محتمل: ' + (l.name || l.phone), h, b => $$('[data-a]', b).forEach(x => x.onclick = () => {
      const a = x.dataset.a, o = clone(l), done = t => save('leads', o).then(() => { toast(t); showLead(o.id); });
      if (a === 'wa') return wa(l.phone); if (a === 'tel') return tel(l.phone); if (a === 'edit') return leadForm({}, l.id); if (a === 'bk') return A.showBooking(l.bookingId);
      if (a === 'contacted') { o.status = 'contacted'; if (!o.first) o.first = Date.now(); logA(o, 'تم التواصل'); return done('تم'); }
      if (a === 'book') return A.bookingForm({ name: l.name, phone: l.phone, channel: l.channel, branch: l.branch || undefined, type: l.type || undefined, from: l.from || R.today(), to: l.to2 || R.add(l.from || R.today(), 1), guests: l.guests, leadId: l.id });
      if (a === 'next') return modal('موعد المتابعة', `<label class="f">الموعد<input type="datetime-local" id="nx"></label><div class="row" style="margin-top:6px">${[[2, 'بعد ساعتين'], [5, 'بعد 5 ساعات'], [24, 'غداً'], [72, 'بعد 3 أيام']].map(x => '<button class="btn sm" data-h="' + x[0] + '" type="button">' + x[1] + '</button>').join('')}</div><label class="f" style="margin-top:8px">ملاحظة<input id="nxN"></label><div class="row" style="margin-top:10px"><button class="btn pri" id="nxS" type="button">حفظ</button></div>`, bb => {
        $$('[data-h]', bb).forEach(y => y.onclick = () => { const d = new Date(Date.now() + y.dataset.h * 36e5); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); $('#nx', bb).value = d.toISOString().slice(0, 16); });
        $('#nxS', bb).onclick = () => { const v = $('#nx', bb).value; if (!v) { toast('حدد الموعد'); return; } o.next = new Date(v).getTime(); if (o.status === 'new' || o.status === 'contacted') o.status = 'followup'; if (!o.first) o.first = Date.now(); logA(o, 'متابعة في ' + dt(o.next) + (val(bb, '#nxN') ? ' — ' + val(bb, '#nxN') : '')); done('تم تحديد الموعد'); };
      });
      if (a === 'move') return modal('تحويل لموظف آخر', `<label class="f">الموظف<input id="mv" list="agl2"><datalist id="agl2">${agents().map(n => '<option value="' + esc(n) + '">').join('')}</datalist></label><div class="row" style="margin-top:10px"><button class="btn pri" id="mvS" type="button">تحويل</button></div>`, bb => {
        $('#mvS', bb).onclick = () => { const n = val(bb, '#mv'); if (!n) return; logA(o, 'حُوّل من ' + (o.to || '—') + ' إلى ' + n); o.to = n; done('تم التحويل'); };
      });
      if (a === 'lost') return modal('سبب عدم الحجز', `<div class="row">${S().settings.lostReasons.map(r => '<button class="btn" data-r="' + esc(r) + '" type="button">' + esc(r) + '</button>').join('')}</div><label class="f" style="margin-top:8px">تفاصيل<input id="lsN"></label>`, bb => {
        $$('[data-r]', bb).forEach(y => y.onclick = () => { if (/شهري|سنوي/.test(y.dataset.r)) { o.term = o.term && o.term !== 'daily' ? o.term : 'monthly'; o.status = 'followup'; o.lost = ''; o.next = new Date(R.afterSeason(S()) + 'T09:00:00').getTime(); logA(o, 'حُوّل إلى مسار الإيجار ' + TERMS[o.term] + ': متابعة ' + dmy(R.afterSeason(S()))); return done('لم يُرفض: حُوّل لمتابعة بعد الموسم'); } o.status = 'lost'; o.lost = y.dataset.r; o.lostNote = val(bb, '#lsN'); logA(o, 'لم يحجز: ' + o.lost); done('سُجّل السبب'); });
      });
    }));
  }
  A.open.leads = showLead; A.leadForm = leadForm;

  /* ======================= المكالمات ======================= */
  A.PAGES.calls = function (m) {
    const L = S().calls.slice().sort((a, b) => b.at - a.at), missed = L.filter(c => c.res === 'missed' && !c.done);
    m.innerHTML = `<div class="row" style="margin-bottom:10px"><h2 class="grow" style="margin:0">المكالمات</h2><button class="btn pri" id="nc" type="button">+ تسجيل مكالمة</button></div>
      <div class="card"><h3 style="margin-top:0">معاودة الاتصال (${missed.length})</h3>${missed.length ? missed.map(c => `<div class="row" style="border-bottom:1px solid var(--border);padding:7px 0"><b class="num">${esc(c.phone)}</b><span>${esc(c.name || '')}</span><span class="mute grow">${ago(c.at)}</span><button class="btn sm" data-t="${c.id}" type="button">اتصال</button><button class="btn sm wa" data-w="${c.id}" type="button">رسالة «فاتتنا مكالمتك»</button><button class="btn sm pri" data-d="${c.id}" type="button">تم</button></div>`).join('') : '<div class="empty">لا توجد مكالمات فائتة</div>'}</div>
      <h3>سجل المكالمات</h3>${L.length ? table(L, c => [dt(c.at), c.dir === 'in' ? 'واردة' : 'صادرة', c.res === 'missed' ? pill('late', 'فائتة') + (c.done ? ' ' + pill('won', 'عُوود') : '') : 'تم الرد', '<span class="num">' + esc(c.phone) + '</span>', c.name || '', c.by || '', c.note || ''], ['الوقت', 'الاتجاه', 'النتيجة', 'الرقم', 'الاسم', 'الموظف', 'ملاحظة'], 1, 'calls') : '<div class="empty">لا يوجد</div>'}`;
    const c = id => byId('calls', id);
    $$('[data-t]', m).forEach(x => x.onclick = () => tel(c(x.dataset.t).phone));
    $$('[data-w]', m).forEach(x => x.onclick = () => wa(c(x.dataset.w).phone, 'أهلاً بك، فاتتنا مكالمتك في نسائم صلالة ونعتذر عن التأخير. كيف نقدر نخدمك؟ اكتب لنا هنا وسنرد عليك مباشرة.'));
    $$('[data-d]', m).forEach(x => x.onclick = () => { const o = clone(c(x.dataset.d)); o.done = Date.now(); o.doneBy = A.USER.name; save('calls', o).then(() => toast('تم')); });
    $('#nc').onclick = () => callForm({}); bindRows(m);
  };
  function callForm(pre, id) {
    const ed = id ? clone(byId('calls', id)) : null, c = ed || Object.assign({ dir: 'in', res: 'answered' }, pre);
    modal(ed ? 'المكالمة' : 'تسجيل مكالمة', `<div class="grid3"><label class="f">الرقم *<input id="cP" value="${esc(c.phone || '')}" inputmode="tel"></label><label class="f">الاسم<input id="cN" value="${esc(c.name || '')}"></label><label class="f">الاتجاه<select id="cD">${opt([['in', 'واردة'], ['out', 'صادرة']], c.dir)}</select></label><label class="f">النتيجة<select id="cR">${opt([['answered', 'تم الرد'], ['missed', 'فائتة / لم يرد']], c.res)}</select></label></div>
      <label class="f" style="margin-top:8px">ملخص المكالمة<textarea id="cNo">${esc(c.note || '')}</textarea></label>
      <div class="row" style="margin-top:10px"><button class="btn pri" id="cS" type="button">حفظ</button><button class="btn" id="cL" type="button">حفظ + عميل محتمل</button><button class="btn" id="cT" type="button">حفظ + شكوى</button></div>`, b => {
      const go2 = next => { const o = ed || {}; Object.assign(o, { phone: R.normPhone(val(b, '#cP')), name: val(b, '#cN'), dir: val(b, '#cD'), res: val(b, '#cR'), note: val(b, '#cNo') }); if (!o.phone) { toast('الرقم مطلوب'); return; } if (!ed) o.by = A.USER.name; save('calls', o).then(x => { toast('سُجّلت المكالمة'); if (next === 'l') leadForm({ phone: x.phone, name: x.name, channel: 'call', note: x.note }); else if (next === 't') A.ticketForm({ phone: x.phone, name: x.name, src: 'call', desc: x.note }); else close(); }); };
      $('#cS', b).onclick = () => go2(); $('#cL', b).onclick = () => go2('l'); $('#cT', b).onclick = () => go2('t');
    });
  }
  A.open.calls = id => callForm({}, id);

  /* ======================= الشكاوى والطلبات ======================= */
  const TKST = { open: 'جديدة', progress: 'قيد المعالجة', resolved: 'تم الحل', closed: 'مغلقة' };
  A.PAGES.tickets = function (m) {
    const F = A.F.tickets = A.F.tickets || { st: 'open' }, now = Date.now();
    m.innerHTML = `<div class="row" style="margin-bottom:10px"><h2 class="grow" style="margin:0">الشكاوى والطلبات</h2><button class="btn pri" id="nt" type="button">+ شكوى / طلب</button></div>
      <p class="mute" style="margin-top:0">العاجلة (تكييف، ماء، كهرباء) وشكاوى الدفع: تنبيه للمشرف بعد ${S().settings.escSupHours} ساعة، وتصعيد للمدير العام بعد ${S().settings.escalateHours} ساعات. غير العاجلة: المشرف بعد 8 ساعات والمدير بعد 24 ساعة.</p>
      <div class="card"><div class="grid3"><label class="f">الحالة<select id="tS">${opt([['open', 'المفتوحة'], ['esc', 'المتصعدة'], ['resolved', 'تم الحل'], ['all', 'الكل']], F.st)}</select></label><label class="f">الفرع<select id="tB">${branchOpts(F.b || '', 'كل الفروع')}</select></label><label class="f">التصنيف<select id="tC">${opt(S().settings.complaintCats.map(c => c.n), F.c || '', 'الكل')}</select></label></div></div><div id="tl"></div>`;
    const list = () => {
      const L = S().tickets.filter(x => {
        const open = x.status === 'open' || x.status === 'progress';
        if (F.st === 'open' && !open) return false; if (F.st === 'esc' && !R.escLevel(S(), x, now)) return false; if (F.st === 'resolved' && open) return false;
        if (F.b && x.branch !== F.b) return false; if (F.c && x.cat !== F.c) return false;
        if (A.ROLE === 'rcp' && A.USER.branch && x.branch && x.branch !== A.USER.branch) return false; return true;
      }).sort((a, b) => (R.escLevel(S(), b, now) - R.escLevel(S(), a, now)) || (b.urgent - a.urgent) || (a.at - b.at));
      $('#tl').innerHTML = L.length ? table(L, x => [x.code, pill(x.urgent ? 'urgent' : '', x.cat) + (R.escLevel(S(), x, now) ? ' ' + pill('late', R.escLevel(S(), x, now) === 2 ? 'متصعدة للمدير' : 'تنتظر المشرف') : ''), (x.name || '') + ' <span class="mute num">' + esc(x.phone || '') + '</span>', bn(x.branch) + (x.unit ? ' — ' + x.unit : ''), x.desc || '', pill(x.status === 'resolved' || x.status === 'closed' ? 'resolved' : '', TKST[x.status]), x.to || '', ago(x.at)].map((c, i) => i === 2 ? '<span>' + c + '</span>' : c), ['الرقم', 'التصنيف', 'العميل', 'الفرع', 'الوصف', 'الحالة', 'عند', 'منذ'], 1, 'tickets') : '<div class="empty">لا توجد شكاوى بهذا الفلتر</div>';
      bindRows($('#tl'));
    };
    list();
    $('#tS').onchange = e => { F.st = e.target.value; list(); }; $('#tB').onchange = e => { F.b = e.target.value; list(); }; $('#tC').onchange = e => { F.c = e.target.value; list(); };
    $('#nt').onclick = () => ticketForm({});
  };
  function findBooking(q) { q = R.normPhone(q) || q; return S().bookings.filter(k => k.code === q || k.phone === q).sort((a, b) => (b.status === 'in') - (a.status === 'in') || b.at - a.at)[0]; }
  function ticketForm(pre, id) {
    const ed = id ? clone(byId('tickets', id)) : null, x = ed || Object.assign({ src: 'whatsapp', to: 'الكول سنتر' }, pre);
    modal(ed ? 'تعديل ' + x.code : 'شكوى / طلب خدمة', `<div class="grid3"><label class="f">رمز الحجز أو رقم العميل<input id="xQ" value="${esc(x.bcode || x.phone || '')}"></label><label class="f">الاسم<input id="xN" value="${esc(x.name || '')}"></label><label class="f">الجوال<input id="xP" value="${esc(x.phone || '')}"></label>
      <label class="f">الفرع<select id="xB">${branchOpts(x.branch || '', 'اختر')}</select></label><label class="f">الوحدة<input id="xU" value="${esc(x.unit || '')}"></label><label class="f">التصنيف *<select id="xC">${opt(S().settings.complaintCats.map(c => c.n), x.cat || '', 'اختر')}</select></label>
      <label class="f">المصدر<select id="xS">${opt(Object.entries(R.CHANNELS), x.src)}</select></label><label class="f">المسؤول عن الحل<select id="xT">${opt(['الكول سنتر', 'المشرف', 'الاستقبال', 'الصيانة', 'المدير العام'], x.to)}</select></label><label class="f" style="flex-direction:row;gap:8px;align-items:center;margin-top:18px"><input type="checkbox" id="xUr" ${x.urgent ? 'checked' : ''}> عاجلة</label></div>
      <label class="f" style="margin-top:8px">الوصف *<textarea id="xD">${esc(x.desc || '')}</textarea></label><div class="row" style="margin-top:10px"><button class="btn pri" id="xSv" type="button">حفظ</button></div>`, b => {
      $('#xQ', b).onchange = () => { const k = findBooking(val(b, '#xQ')); if (k) { $('#xN', b).value = k.name; $('#xP', b).value = k.phone; $('#xB', b).value = k.branch; $('#xU', b).value = k.unit || ''; b.dataset.bc = k.code; toast('وُجد الحجز ' + k.code); } };
      $('#xC', b).onchange = () => { const c = S().settings.complaintCats.find(c => c.n === val(b, '#xC')); $('#xUr', b).checked = !!(c && c.urgent); };
      $('#xSv', b).onclick = () => {
        const o = ed || { code: R.code('TK', Date.now()), status: 'open', log: [] };
        Object.assign(o, { name: val(b, '#xN'), phone: R.normPhone(val(b, '#xP')), branch: val(b, '#xB'), unit: val(b, '#xU'), cat: val(b, '#xC'), src: val(b, '#xS'), to: val(b, '#xT'), urgent: $('#xUr', b).checked, desc: val(b, '#xD') });
        if (b.dataset.bc) o.bcode = b.dataset.bc; else if (pre.bcode && !o.bcode) o.bcode = pre.bcode;
        if (!o.cat || !o.desc) { toast('التصنيف والوصف مطلوبان'); return; }
        if (!ed) logA(o, 'فُتحت'); save('tickets', o).then(y => { toast('حُفظت ' + y.code); showTicket(y.id); });
      };
    });
  }
  function showTicket(id) {
    const x = byId('tickets', id); if (!x) return; const now = Date.now(), open = x.status === 'open' || x.status === 'progress';
    const share = `🛠️ ${x.urgent ? 'عاجل — ' : ''}${x.cat}\nالفرع: ${bn(x.branch)}${x.unit ? ' — وحدة ' + x.unit : ''}\nالعميل: ${x.name || ''} ${x.phone || ''}\nالوصف: ${x.desc}\nرقم الشكوى: ${x.code}`;
    modal('الشكوى ' + x.code, `<div class="row">${pill(x.urgent ? 'urgent' : '', x.cat)}${pill(open ? '' : 'resolved', TKST[x.status])}${R.escLevel(S(), x, now) ? pill('late', R.escLevel(S(), x, now) === 2 ? 'متصعدة للمدير العام' : 'تنتظر المشرف') : ''}<span class="grow"></span><span class="mute">عند: ${esc(x.to || '')}</span></div>
      <dl class="kv" style="margin-top:8px"><dt>العميل</dt><dd>${esc(x.name || '')} <span class="num">${esc(x.phone || '')}</span></dd><dt>الفرع</dt><dd>${esc(bn(x.branch))}${x.unit ? ' — ' + esc(x.unit) : ''}</dd>${x.bcode ? '<dt>الحجز</dt><dd>' + esc(x.bcode) + '</dd>' : ''}<dt>الوصف</dt><dd>${esc(x.desc)}</dd>${x.res ? '<dt>الحل</dt><dd>' + esc(x.res) + '</dd>' : ''}${x.done ? '<dt>مدة الحل</dt><dd>' + Math.round((x.done - x.at) / 36e5 * 10) / 10 + ' ساعة</dd>' : ''}</dl>
      <div class="row" style="margin-top:12px">${x.phone ? '<button class="btn wa" data-a="wa" type="button">رد على العميل</button>' : ''}<button class="btn" data-a="share" type="button">إرسال للمشرف / الصيانة</button>
      ${open ? '<button class="btn" data-a="prog" type="button">قيد المعالجة</button><button class="btn" data-a="to" type="button">تحويل</button><button class="btn pri" data-a="res" type="button">تم الحل</button>' : ''}${x.status === 'resolved' ? '<button class="btn" data-a="close" type="button">إغلاق بعد تأكيد العميل</button><button class="btn bad" data-a="reopen" type="button">إعادة فتح</button>' : ''}<button class="btn" data-a="edit" type="button">تعديل</button></div>
      <div class="log">${(x.log || []).slice().reverse().map(l => dt(l.at) + ' — ' + esc(l.by || '') + ': ' + esc(l.a)).join('<br>')}<br>فُتحت ${dt(x.at)} بواسطة ${esc(x.by || '')}</div>`, b => $$('[data-a]', b).forEach(y => y.onclick = () => {
      const a = y.dataset.a, o = clone(x), done = t => save('tickets', o).then(() => { toast(t); showTicket(o.id); });
      if (a === 'wa') return wa(x.phone, 'أهلاً ' + (x.name || '') + '، استلمنا طلبك رقم ' + x.code + ' بخصوص ' + x.cat + '، ونتابعه الآن. نعتذر عن الإزعاج وسنعود إليك قريباً.');
      if (a === 'share') return copy(share);
      if (a === 'edit') return ticketForm({}, x.id);
      if (a === 'prog') { o.status = 'progress'; logA(o, 'قيد المعالجة'); return done('تم'); }
      if (a === 'reopen') { o.status = 'open'; delete o.done; logA(o, 'أُعيد فتحها'); return done('أُعيد فتحها'); }
      if (a === 'close') { o.status = 'closed'; logA(o, 'أُغلقت بعد تأكيد العميل'); return done('أُغلقت'); }
      if (a === 'to') return modal('تحويل الشكوى', '<div class="row">' + ['الكول سنتر', 'المشرف', 'الاستقبال', 'الصيانة', 'المدير العام'].map(n => '<button class="btn" data-n="' + n + '" type="button">' + n + '</button>').join('') + '</div>', bb => $$('[data-n]', bb).forEach(z => z.onclick = () => { logA(o, 'حُوّلت إلى ' + z.dataset.n); o.to = z.dataset.n; if (z.dataset.n === 'المدير العام') o.escalated = true; done('تم التحويل'); }));
      if (a === 'res') return modal('تم الحل', '<label class="f">ماذا تم؟ *<textarea id="rs"></textarea></label><div class="row" style="margin-top:10px"><button class="btn pri" id="rsS" type="button">حفظ</button></div>', bb => { $('#rsS', bb).onclick = () => { const r = val(bb, '#rs'); if (!r) { toast('اكتب ما تم'); return; } o.status = 'resolved'; o.res = r; o.done = Date.now(); logA(o, 'تم الحل: ' + r); done('تم'); }; });
    }));
  }
  A.open.tickets = showTicket; A.ticketForm = ticketForm;

  /* ======================= صندوق واتساب ======================= */
  const QUICK = [
    ['السعر والتوفر', 'أهلاً بك في نسائم صلالة 🌿 حتى أعطيك السعر والتوفر بدقة، تكرّم اكتب: تاريخ الوصول، تاريخ المغادرة، عدد الأشخاص، والفرع الذي تفضله إن وُجد.'],
    ['الإيجار الشهري والسنوي', 'شكراً لتواصلك 🌿 نوفر الإيجار الشهري بعد انتهاء الموسم، وسجّلنا طلبك لدينا. تكرّم زوّدنا بتاريخ البدء المناسب والمدة وعدد الأشخاص، وسنرسل لك الخيارات والأسعار قبل الموعد.'],
    ['الثقة والدفع', 'نحن شركة العالمية السعيدة المتحدة (سجل تجاري 1428061) ونعمل باسم نسائم صلالة. الدفع يتم عبر رابط الدفع الرسمي فقط، وبعده يصلك تأكيد الحجز برمز خاص. يمكنك التأكد من أرقامنا في موقعنا nassayem.com.'],
    ['الصور الحقيقية', 'الصور من بناياتنا الفعلية، ونقدر نرسل لك الآن فيديو حديثاً للوحدة نفسها.'],
    ['مكالمة فائتة', 'فاتتنا مكالمتك ونعتذر. كيف نقدر نخدمك؟ اكتب لنا هنا وسنرد مباشرة.'],
    ['استلام شكوى', 'نعتذر لك عما حصل. استلمنا ملاحظتك ونتابعها الآن مع فريق الفرع، وسنعود إليك قريباً.']
  ];
  function suggest(c) {
    const t = c.msgs.filter(x => x.f === 'c').map(x => x.t).join(' ').toLowerCase();
    const has = (...w) => w.some(x => t.indexOf(x) >= 0);
    const hints = [];
    const dates = (t.match(/\d{1,2}\s*\/\s*\d{1,2}/g) || []);
    if (has('شهري', 'سنوي', 'monthly', 'yearly', 'month')) hints.push(['يسأل عن إيجار شهري/سنوي', QUICK[1][1]]);
    if (has('مكيف', 'تكييف', 'ماء', 'كهرب', 'وسخ', 'نظاف', 'شكوى', 'خراب', 'لا يبرد', 'not working')) hints.push(['شكوى — افتح تذكرة', QUICK[5][1]]);
    if (has('نصب', 'ثقة', 'مضمون', 'حقيقي', 'مرخص')) hints.push(['يحتاج طمأنة', QUICK[2][1]]);
    if (has('صور', 'فيديو', 'photo')) hints.push(['يسأل عن الصور', QUICK[3][1]]);
    if (has('موقع', 'لوكيشن', 'location', 'وين')) { const b = S().settings.branches.find(b => t.indexOf(b.n.split(' ')[0]) >= 0); hints.push(['يطلب الموقع', b ? `تفضل موقع فرع ${b.n}: ${b.map || '[رابط الموقع]'}` : 'تفضل مواقع فروعنا على الخريطة: [رابط الفروع]']); }
    if (has('سعر', 'كم', 'متوفر', 'available', 'price', 'شقة', 'غرف')) hints.push(['يسأل عن السعر والتوفر' + (dates.length ? ' (ذكر تواريخ: ' + dates.join('، ') + ')' : ''), dates.length >= 2 ? 'أهلاً بك، نراجع لك التوفر للتواريخ ' + dates.join(' إلى ') + ' ونرسل لك العرض خلال دقائق.' : QUICK[0][1]]);
    if (!hints.length) hints.push(['رد عام', 'أهلاً بك في نسائم صلالة، كيف نقدر نخدمك؟']);
    return { summary: 'العميل: ' + (c.name || c.phone) + ' — ' + c.msgs.length + ' رسالة. ' + hints.map(h => h[0]).join('، ') + '.', hints };
  }
  A.PAGES.inbox = function (m) {
    const F = A.F.inbox = A.F.inbox || { num: '', st: 'open' };
    const nums = S().settings.waNumbers;
    m.innerHTML = `<h2>صندوق واتساب الموحد</h2><p class="mute" style="margin-top:-8px">الرد يفتح واتساب برسالة جاهزة حتى يُفعَّل الربط المباشر.</p>
      <div class="row" style="margin-bottom:8px"><select id="iN" style="width:auto">${opt(nums.map(n => [n.id, n.n]), F.num, 'كل الأرقام')}</select><select id="iS" style="width:auto">${opt([['open', 'المفتوحة'], ['waiting', 'بانتظار العميل'], ['closed', 'المغلقة'], ['all', 'الكل']], F.st)}</select><span class="grow"></span><button class="btn" id="iNew" type="button">+ محادثة</button></div>
      <div class="inbox"><div class="cl" id="cl"></div><div class="th" id="th"><div class="empty hero-img"><img src="crs-img/agent.webp" alt=""><b>صندوق واحد لكل أرقام الشركة</b><span>اختر محادثة من القائمة لتبدأ الرد</span></div></div></div>`;
    const L = () => S().convs.filter(c => (!F.num || c.num === F.num) && (F.st === 'all' || c.status === F.st)).sort((a, b) => (b.unread || 0) - (a.unread || 0) || b.at - a.at);
    const list = () => {
      const l = L(); $('#cl').innerHTML = l.length ? l.map(c => { const last = c.msgs[c.msgs.length - 1] || {}; const nm = (nums.find(n => n.id === c.num) || {}).n || c.num; return `<div class="ci ${F.id === c.id ? 'on' : ''}" data-id="${c.id}"><div class="row"><b class="grow">${esc(c.name || c.phone)}</b>${c.unread ? '<span class="u">' + c.unread + '</span>' : ''}</div><div class="mute">${esc(nm)} · ${ago(c.at)}${c.to ? ' · ' + esc(c.to) : ''}</div><div class="mute" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc((last.t || '').slice(0, 70))}</div></div>`; }).join('') : '<div class="empty">لا توجد محادثات</div>';
      $$('.ci', m).forEach(e => e.onclick = () => { F.id = e.dataset.id; thread(); list(); });
    };
    const thread = () => {
      const c0 = byId('convs', F.id); if (!c0) return;
      if (c0.unread) { const o = clone(c0); o.unread = 0; if (!o.to) o.to = A.USER.name; save('convs', o); }
      const c = byId('convs', F.id), sg = suggest(c);
      $('#th').innerHTML = `<div class="row" style="padding:10px;border-bottom:1px solid var(--border)"><b class="grow">${esc(c.name || '')} <span class="num mute">${esc(c.phone)}</span></b><span class="mute">المسؤول: ${esc(c.to || '—')}</span></div>
        <div class="note" style="margin:8px">🤖 ${esc(sg.summary)}</div>
        <div class="msgs" id="ms">${c.msgs.map(x => `<div class="m ${x.f}">${esc(x.t)}<small>${x.f === 'bot' ? 'الشات بوت · ' : x.by ? esc(x.by) + ' · ' : ''}${dt(x.at)}</small></div>`).join('')}</div>
        <div class="row" style="padding:6px 8px;gap:4px">${sg.hints.map((hh, i) => `<button class="btn sm" data-sg="${i}" type="button">💡 ${esc(hh[0])}</button>`).join('')}<select id="qk" style="width:auto">${opt(QUICK.map((q, i) => [i, q[0]]), '', 'ردود جاهزة')}</select></div>
        <div class="comp"><textarea id="tx" style="min-height:44px" placeholder="اكتب الرد…"></textarea><button class="btn wa" id="snd" type="button">إرسال</button></div>
        <div class="row" style="padding:0 8px 8px;gap:4px"><button class="btn sm" data-x="lead" type="button">عميل محتمل</button><button class="btn sm" data-x="book" type="button">حجز</button><button class="btn sm" data-x="tk" type="button">شكوى</button><button class="btn sm" data-x="wait" type="button">بانتظار العميل</button><button class="btn sm" data-x="close" type="button">إغلاق</button><button class="btn sm" data-x="move" type="button">تحويل لموظف</button></div>`;
      const ms = $('#ms'); ms.scrollTop = ms.scrollHeight;
      $$('[data-sg]', m).forEach(b => b.onclick = () => { $('#tx').value = sg.hints[+b.dataset.sg][1]; });
      $('#qk').onchange = e => { if (e.target.value !== '') $('#tx').value = QUICK[+e.target.value][1]; };
      $('#snd').onclick = () => { const t = $('#tx').value.trim(); if (!t) return; wa(c.phone, t); const o = clone(c); o.msgs.push({ f: 'a', t, at: Date.now(), by: A.USER.name }); o.at = Date.now(); o.status = 'waiting'; if (!o.to) o.to = A.USER.name; save('convs', o).then(() => { thread(); list(); }); };
      $$('[data-x]', m).forEach(b => b.onclick = () => {
        const a = b.dataset.x, o = clone(c), last = c.msgs.filter(x => x.f === 'c').map(x => x.t).join(' / ');
        if (a === 'lead') return leadForm({ phone: c.phone, name: c.name, channel: c.num === 'bot' ? 'chatbot' : 'whatsapp', note: last.slice(0, 300), term: /شهري|سنوي|monthly|yearly|month/i.test(last) ? 'monthly' : 'daily' });
        if (a === 'book') return A.bookingForm({ phone: c.phone, name: c.name, channel: c.num === 'bot' ? 'chatbot' : 'whatsapp' });
        if (a === 'tk') { const k = findBooking(c.phone); return ticketForm({ phone: c.phone, name: c.name, src: 'whatsapp', desc: last.slice(0, 300), bcode: k && k.code, branch: k ? k.branch : (R.branch(S(), c.num) ? c.num : ''), unit: k && k.unit }); }
        if (a === 'wait' || a === 'close') { o.status = a === 'wait' ? 'waiting' : 'closed'; return save('convs', o).then(() => { thread(); list(); }); }
        if (a === 'move') return modal('تحويل المحادثة', `<label class="f">الموظف<input id="mv" list="agl3"><datalist id="agl3">${agents().map(n => '<option value="' + esc(n) + '">').join('')}</datalist></label><div class="row" style="margin-top:10px"><button class="btn pri" id="mvS" type="button">تحويل</button></div>`, bb => { $('#mvS', bb).onclick = () => { o.to = val(bb, '#mv'); save('convs', o).then(() => { close(); thread(); list(); }); }; });
      });
    };
    list(); if (F.id) thread();
    $('#iN').onchange = e => { F.num = e.target.value; list(); }; $('#iS').onchange = e => { F.st = e.target.value; list(); };
    $('#iNew').onclick = () => modal('محادثة جديدة', `<div class="grid3"><label class="f">الرقم<input id="nP" inputmode="tel"></label><label class="f">الاسم<input id="nN"></label><label class="f">على رقم<select id="nU">${opt(nums.map(n => [n.id, n.n]), 'admin')}</select></label></div><label class="f" style="margin-top:8px">رسالة العميل (للتسجيل)<textarea id="nT"></textarea></label><div class="row" style="margin-top:10px"><button class="btn pri" id="nS" type="button">إضافة</button></div>`, b => {
      $('#nS', b).onclick = () => { const p = R.normPhone(val(b, '#nP')); if (!p) { toast('الرقم مطلوب'); return; } const t = val(b, '#nT'); save('convs', { num: val(b, '#nU'), phone: p, name: val(b, '#nN'), status: 'open', unread: 0, to: A.USER.name, at: Date.now(), msgs: t ? [{ f: 'c', t, at: Date.now() }] : [] }).then(x => { close(); F.id = x.id; render(); }); };
    });
  };

  /* ======================= الرسائل التلقائية ======================= */
  A.PAGES.outbox = function (m) {
    const L = A.outbox();
    m.innerHTML = `<p class="mute">يجهزها النظام في وقتها، واضغط «إرسال» لتفتح في واتساب جاهزة.</p>
      ${L.length ? table(L.map((x, i) => ({ id: i, x })), o => [A.MSG[o.x[1]].n, o.x[0].name, '<span class="num">' + esc(o.x[0].phone) + '</span>', bn(o.x[0].branch), dm(o.x[0].from) + ' – ' + dm(o.x[0].to), sp(o.x[0]), `<button class="btn sm wa" data-s="${o.id}" type="button">إرسال</button> <button class="btn sm" data-c="${o.id}" type="button">نسخ</button>`], ['الرسالة', 'العميل', 'الرقم', 'الفرع', 'التواريخ', 'الحالة', ''], 0, 'none') : '<div class="card empty hero-img"><img src="crs-img/agent.webp" alt=""><b>كل الرسائل أُرسلت</b><span>لا توجد رسائل بانتظار الإرسال</span></div>'}`;
    $$('[data-s]', m).forEach(b => b.onclick = e => { e.stopPropagation(); const x = L[+b.dataset.s]; A.sendMsg(x[0], x[1]); });
    $$('[data-c]', m).forEach(b => b.onclick = e => { e.stopPropagation(); const x = L[+b.dataset.c]; copy(A.MSG[x[1]].f(x[0])); });
  };

  /* ======================= العملاء والولاء والحملات ======================= */
  A.PAGES.customers = function (m) {
    const F = A.F.customers = A.F.customers || { tab: 'list' }, C = R.customers(S()), list = Object.values(C).sort((a, b) => b.nights - a.nights), L = S().settings.loyalty;
    const tabs = [['list', 'العملاء'], ['ref', 'الإحالات والسماسرة'], ['camp', 'حملة للعملاء السابقين']];
    let h = `<h2>العملاء والولاء</h2><div class="tabs">${tabs.map(t => `<button class="${F.tab === t[0] ? 'on' : ''}" data-t="${t[0]}" type="button">${t[1]}</button>`).join('')}</div>`;
    if (F.tab === 'list') {
      h += `<p class="mute">كل ليلة = ${L.pointPerNight} نقطة، والنقطة = ${m3(L.pointValue)} ر.ع خصم في الحجز القادم.</p><input id="cq" placeholder="بحث بالاسم أو الرقم" value="${esc(F.q || '')}" style="max-width:320px;margin-bottom:8px"><div id="cl2"></div>`;
    } else if (F.tab === 'ref') {
      const fr = list.filter(c => c.refEarn > 0), br = Object.values(R.brokerDue(S()));
      h += `<div class="card"><h3 style="margin-top:0">زبون لزبون — كاش باك ${m3(L.referralPerNight)} ر.ع عن كل ليلة يقيمها الصديق</h3>${fr.length ? table(fr.map(c => Object.assign({ id: c.phone }, c)), c => [c.name, '<span class="num">' + esc(c.phone) + '</span>', '<b class="num">' + m3(c.refEarn) + '</b>'], ['العميل المُحيل', 'الرقم', 'المستحق (ر.ع)'], 0, 'none') : '<div class="empty">لا توجد إحالات مكتملة بعد</div>'}</div>
        <div class="card"><h3 style="margin-top:0">السماسرة — عمولة ${L.brokerPct}% من الحجز اليومي بعد مغادرة العميل</h3>${br.length ? table(br.map(x => Object.assign({ id: x.phone }, x)), x => ['<span class="num">' + esc(x.phone) + '</span>', x.n, x.list.join('، '), '<b class="num">' + m3(x.amt) + '</b>'], ['رقم السمسار', 'عدد الحجوزات', 'الحجوزات', 'العمولة (ر.ع)'], 0, 'none') : '<div class="empty">لا توجد عمولات بعد</div>'}</div>`;
    } else {
      h += `<div class="card"><div class="grid3"><label class="f">الفئة<select id="sg">${opt([['past', 'كل من أقام عندنا'], ['loyal', 'أقام مرتين فأكثر'], ['nob', 'أقام ولم يحجز للموسم القادم'], ['lostp', 'سأل ولم يحجز بسبب السعر'], ['lostall', 'كل من سأل ولم يحجز']], F.sg || 'nob')}</select></label><label class="f">الفرع<select id="sb">${branchOpts(F.sb || '', 'كل الفروع')}</select></label><span></span></div>
        <label class="f" style="margin-top:8px">نص الرسالة ({الاسم} يُستبدل تلقائياً)<textarea id="st">${esc(F.txt || 'أهلاً {الاسم} 🌿 اشتقنا لك في نسائم صلالة! حجز خريف 2027 مفتوح الآن، ولعملائنا السابقين أولوية في اختيار الوحدات. احجز مبكراً قبل الزحمة: ' + S().settings.company.site)}</textarea></label></div><div id="cr"></div>`;
    }
    m.innerHTML = h;
    $$('[data-t]', m).forEach(b => b.onclick = () => { F.tab = b.dataset.t; render(); });
    if (F.tab === 'list') {
      const draw = () => { const q = (F.q || '').toLowerCase(); const l = list.filter(c => !q || (c.name + ' ' + c.phone).toLowerCase().indexOf(q) >= 0); $('#cl2').innerHTML = l.length ? table(l.map(c => Object.assign({ id: c.phone }, c)), c => [c.name, '<span class="num">' + esc(c.phone) + '</span>', c.nat || '', c.stays, c.nights, '<span class="num">' + m3(c.spend) + '</span>', c.last ? dmy(c.last) : '—', '<b class="num">' + c.points + '</b> <span class="mute">(' + m3(c.value) + ')</span>'], ['العميل', 'الرقم', 'الجنسية', 'الإقامات', 'الليالي', 'الإنفاق', 'آخر إقامة', 'النقاط'], 1, 'cust') : '<div class="empty">لا يوجد عملاء بعد</div>'; bindRows($('#cl2')); };
      draw(); $('#cq').oninput = e => { F.q = e.target.value; draw(); };
    }
    if (F.tab === 'camp') {
      const draw = () => {
        F.sg = val(m, '#sg'); F.sb = val(m, '#sb'); F.txt = val(m, '#st');
        const upcoming = S().settings.season.from || R.today(); let target = [];
        if (F.sg === 'past' || F.sg === 'loyal' || F.sg === 'nob') target = list.filter(c => c.stays > 0 && (!F.sb || c.branches[F.sb]) && (F.sg !== 'loyal' || c.stays >= 2) && (F.sg !== 'nob' || !c.bookings.some(k => k.from >= upcoming && R.ACTIVE.indexOf(k.status) >= 0)));
        else { const booked = {}; S().bookings.forEach(k => { booked[k.phone] = 1; }); const seen = {}; target = S().leads.filter(l => l.status === 'lost' && (F.sg === 'lostall' || l.lost === 'السعر مرتفع') && !booked[l.phone] && (!F.sb || l.branch === F.sb) && !seen[l.phone] && (seen[l.phone] = 1)).map(l => ({ name: l.name, phone: l.phone })); }
        const sent = S().campSent || {};
        $('#cr').innerHTML = `<p><b>${target.length}</b> عميل في هذه الفئة <button class="btn sm" id="cx" type="button">تصدير CSV</button></p>` + (target.length ? '<div class="tw"><table><tbody>' + target.map((c, i) => `<tr><td>${esc(c.name || '')}</td><td class="num">${esc(c.phone)}</td><td><button class="btn sm wa" data-w="${i}" type="button">إرسال</button> ${A._cs && A._cs[c.phone] ? '✓' : ''}</td></tr>`).join('') + '</tbody></table></div>' : '');
        $$('[data-w]', m).forEach(b => b.onclick = () => { const c = target[+b.dataset.w]; wa(c.phone, F.txt.replace(/\{الاسم\}/g, (c.name || '').split(' ')[0] || '')); A._cs = A._cs || {}; A._cs[c.phone] = 1; b.insertAdjacentText('afterend', ' ✓'); });
        $('#cx').onclick = () => csv([['الاسم', 'الرقم']].concat(target.map(c => [c.name, c.phone])), 'حملة-' + R.today());
      };
      draw(); ['#sg', '#sb'].forEach(s => $(s, m).onchange = draw); $('#st').onchange = draw;
    }
  };
  A.open.cust = phone => { const c = R.customers(S())[phone]; if (!c) return; modal('العميل ' + c.name, `<dl class="kv"><dt>الرقم</dt><dd class="num">${esc(c.phone)}</dd><dt>الإقامات</dt><dd>${c.stays} (${c.nights} ليلة)</dd><dt>الإنفاق</dt><dd class="num">${m3(c.spend)} ر.ع</dd><dt>النقاط</dt><dd>${c.points} = ${m3(c.value)} ر.ع</dd>${c.refEarn ? '<dt>كاش باك الإحالة</dt><dd>' + m3(c.refEarn) + ' ر.ع</dd>' : ''}</dl><h3>حجوزاته</h3>` + table(c.bookings, k => [k.code, bn(k.branch), dm(k.from) + ' – ' + dm(k.to), sp(k), m3(k.total)], ['الرمز', 'الفرع', 'التواريخ', 'الحالة', 'الإجمالي'], 1) + `<div class="row" style="margin-top:10px"><button class="btn wa" id="cw" type="button">واتساب</button>${act('book') ? '<button class="btn pri" id="cb" type="button">حجز جديد له</button>' : ''}${c.points > 0 && act('book') ? '<button class="btn" id="cr2" type="button">استبدال نقاط</button>' : ''}</div>`, b => {
    bindRows(b); $('#cw', b).onclick = () => wa(c.phone); if ($('#cb', b)) $('#cb', b).onclick = () => A.bookingForm({ name: c.name, phone: c.phone, nat: c.nat });
    if ($('#cr2', b)) $('#cr2', b).onclick = () => { const p = +prompt('كم نقطة يستبدل؟ (المتاح ' + c.points + ')'); if (!(p > 0) || p > c.points) return; save('redeem', { phone: c.phone, pts: p, val: R.r3(p * S().settings.loyalty.pointValue) }).then(() => { toast('سُجّل الاستبدال — اخصم ' + m3(p * S().settings.loyalty.pointValue) + ' ر.ع من الحجز'); close(); }); };
  }); };

  /* ======================= التقارير ======================= */
  A.PAGES.reports = function (m) {
    const F = A.F.reports = A.F.reports || { from: R.add(R.today(), -30), to: R.add(R.today(), 30), b: '' };
    const s = S(), from = F.from, to = F.to, days = R.nights(from, R.add(to, 1)), now = Date.now();
    const inB = x => !F.b || x.branch === F.b, BR = s.settings.branches.filter(b => !F.b || b.id === F.b);
    const sold = ['confirmed', 'in', 'out'];
    const inR = k => k.from <= to && k.to > from;
    const B = s.bookings.filter(k => inR(k) && inB(k));
    const bars = (rows, fmt) => { const mx = Math.max(1, ...rows.map(r => r[1])); return '<div class="bars">' + rows.map(r => `<div class="b"><span>${esc(r[0])}</span><span class="t"><i style="width:${Math.round(r[1] / mx * 100)}%"></i></span><span class="num">${fmt ? fmt(r[1]) : r[1]}</span></div>`).join('') + '</div>'; };
    // الإشغال
    const occ = BR.map(b => { let cap = 0, used = 0; b.types.forEach(t => { const c = R.capacity(s, b.id, t.id); days.forEach(d => { cap += c; used += Math.min(c, s.bookings.filter(k => sold.indexOf(k.status) >= 0 && k.branch === b.id && k.type === t.id && k.from <= d && d < k.to).length); }); }); return [b.n, cap ? Math.round(used / cap * 100) : 0, used, cap]; });
    const totCap = occ.reduce((a, x) => a + x[3], 0), totUsed = occ.reduce((a, x) => a + x[2], 0);
    // الإيراد (حسب ليالي الفترة)
    const rev = {}, ch = {}; B.filter(k => sold.indexOf(k.status) >= 0).forEach(k => { const n = R.nn(k.from, k.to) || 1, inside = R.nights(k.from, k.to).filter(d => d >= from && d <= to).length, v = (+k.total || 0) * inside / n; rev[k.branch] = (rev[k.branch] || 0) + v; ch[k.channel] = (ch[k.channel] || 0) + v; });
    const revT = Object.values(rev).reduce((a, x) => a + x, 0);
    const pays = {}; let payT = 0; s.bookings.filter(inB).forEach(k => (k.pays || []).forEach(p => { const d = R.today(p.at); if (d >= from && d <= to) { pays[p.m] = (pays[p.m] || 0) + (+p.amt || 0); payT += +p.amt || 0; } }));
    const recv = s.bookings.filter(inB).filter(k => (k.status === 'in' || k.status === 'out') && R.due(k) > 0.0005);
    const canc = { cancelled: 0, noshow: 0, expired: 0 }; B.forEach(k => { if (canc[k.status] != null) canc[k.status]++; });
    const fromMs = R.pd(from) - 4 * 36e5, toMs = R.pd(R.add(to, 1)) - 4 * 36e5, inMs = x => x.at >= fromMs && x.at < toMs;
    const leads = s.leads.filter(l => inMs(l) && inB(l)), lost = {}; leads.filter(l => l.status === 'lost').forEach(l => { lost[l.lost] = (lost[l.lost] || 0) + 1; });
    const tks = s.tickets.filter(x => inMs(x) && inB(x)), cats = {}; tks.forEach(x => { cats[x.cat] = (cats[x.cat] || 0) + 1; });
    const solved = tks.filter(x => x.done), avgRes = solved.length ? solved.reduce((a, x) => a + (x.done - x.at), 0) / solved.length / 36e5 : 0;
    const staff = {}; const st = n => staff[n] || (staff[n] = { b: 0, l: 0, w: 0, c: 0, fr: [] });
    s.bookings.filter(k => inMs(k) && inB(k)).forEach(k => { if (k.by && k.by !== 'تجريبي') st(k.by).b++; });
    leads.forEach(l => { const n = l.to || l.by; if (!n || n === 'تجريبي') return; st(n).l++; if (l.status === 'won') st(n).w++; if (l.first) st(n).fr.push((l.first - l.at) / 6e4); });
    if (!F.b) s.calls.filter(inMs).forEach(c => { const n = c.by || c.doneBy; if (n && n !== 'تجريبي') st(n).c++; });
    const rv = s.reviews.filter(x => inMs(x) && inB(x)), rAvg = rv.length ? rv.reduce((a, x) => a + (+x.score || 0), 0) / rv.length : 0;
    const src = {}, sc = c => src[c || '—'] || (src[c || '—'] = { l: 0, w: 0, b: 0, ok: 0, x: 0 }), adm = {};
    leads.forEach(l => { const c = sc(l.channel); c.l++; if (l.status === 'won') c.w++; });
    s.bookings.filter(k => inMs(k) && inB(k)).forEach(k => { const c = sc(k.channel), good = ['confirmed', 'in', 'out'].indexOf(k.status) >= 0, bad = ['cancelled', 'noshow', 'expired'].indexOf(k.status) >= 0; c.b++; if (good) c.ok++; if (bad) c.x++; if (k.ad) { const a = adm[k.ad] || (adm[k.ad] = { b: 0, ok: 0, x: 0 }); a.b++; if (good) a.ok++; if (bad) a.x++; } });
    const mo = leads.filter(l => l.term && l.term !== 'daily'), moW = mo.filter(l => l.status === 'won').length;
    const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
    const srcCard = '<div class="card" style="grid-column:1/-1"><h3 style="margin-top:0">أداء مصادر الحجز</h3>' + (Object.keys(src).length ? '<div class="tw"><table><thead><tr><th>المصدر</th><th>استفسارات</th><th>حجزوا</th><th>التحويل</th><th>حجوزات أُنشئت</th><th>مؤكدة</th><th>ألغيت / لم تُدفع</th><th>نسبة الإلغاء</th></tr></thead><tbody>' + Object.entries(src).sort((a, b) => b[1].b - a[1].b).map(([c, v]) => `<tr><td>${esc(R.CHANNELS[c] || c)}</td><td>${v.l}</td><td>${v.w}</td><td>${pc(v.w, v.l)}</td><td>${v.b}</td><td>${v.ok}</td><td>${v.x}</td><td>${pc(v.x, v.b)}</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">لا يوجد</div>') + (Object.keys(adm).length ? '<h3>حسب الإعلان / الحملة</h3><div class="tw"><table><thead><tr><th>الإعلان</th><th>حجوزات</th><th>مؤكدة</th><th>ألغيت / لم تُدفع</th></tr></thead><tbody>' + Object.entries(adm).sort((a, b) => b[1].b - a[1].b).map(([c, v]) => `<tr><td>${esc(c)}</td><td>${v.b}</td><td>${v.ok}</td><td>${v.x}</td></tr>`).join('') + '</tbody></table></div>' : '') + `<p class="mute">طلبات الإيجار الشهري والسنوي في الفترة: ${mo.length} — تحوّل منها لحجز: ${moW}</p></div>`;
    m.innerHTML = `<div class="row noprint" style="margin-bottom:10px"><h2 class="grow" style="margin:0">التقارير</h2><select id="rB" style="width:auto">${branchOpts(F.b || '', 'كل الفروع')}</select><label class="f" style="flex-direction:row;align-items:center;gap:6px">من<input type="date" id="rF" value="${from}" style="width:auto"></label><label class="f" style="flex-direction:row;align-items:center;gap:6px">إلى<input type="date" id="rT" value="${to}" style="width:auto"></label><button class="btn" id="rP" type="button">طباعة</button></div>
      <div class="report"><div class="rhead"><b>تقرير الحجوزات وخدمة العملاء — ${esc(F.b ? bn(F.b) : 'كل الفروع')}</b><span>الفترة: ${dmy(from)} إلى ${dmy(to)}</span></div>
      <div class="kpis"><div class="kpi"><b class="num">${totCap ? Math.round(totUsed / totCap * 100) : 0}%</b><span>الإشغال (${totUsed} من ${totCap} ليلة)</span></div><div class="kpi"><b class="num">${m3(revT)}</b><span>إيراد ليالي الفترة (ر.ع)</span></div><div class="kpi"><b class="num">${m3(payT)}</b><span>المحصّل في الفترة</span></div><div class="kpi ${recv.length ? 'warn' : ''}"><b class="num">${m3(recv.reduce((a, k) => a + R.due(k), 0))}</b><span>مديونية العملاء (${recv.length})</span></div><div class="kpi"><b class="num">${leads.length ? Math.round(leads.filter(l => l.status === 'won').length / leads.length * 100) : 0}%</b><span>تحويل الاستفسارات لحجوزات (${leads.length})</span></div><div class="kpi"><b class="num">${rAvg ? rAvg.toFixed(1) : '—'}</b><span>متوسط التقييم من 5 (${rv.length})</span></div></div>
      <div class="grid2">${F.b ? '' : `<div class="card"><h3 style="margin-top:0">الإشغال حسب الفرع</h3>${bars(occ.map(x => [x[0], x[1]]), v => v + '%')}</div><div class="card"><h3 style="margin-top:0">الإيراد حسب الفرع (ر.ع)</h3>${bars(BR.map(b => [b.n, R.r3(rev[b.id] || 0)]), m3)}</div>`}
      <div class="card"><h3 style="margin-top:0">الإيراد حسب القناة</h3>${bars(Object.keys(ch).map(c => [R.CHANNELS[c] || c, R.r3(ch[c])]), m3)}</div><div class="card"><h3 style="margin-top:0">المحصّل حسب طريقة الدفع</h3>${bars(Object.keys(pays).map(p => [(A.PM.find(x => x[0] === p) || [, p])[1], R.r3(pays[p])]), m3)}</div>
      <div class="card"><h3 style="margin-top:0">لماذا لم يحجزوا؟</h3>${Object.keys(lost).length ? bars(Object.entries(lost).sort((a, b) => b[1] - a[1])) : '<div class="empty">لا يوجد</div>'}</div><div class="card"><h3 style="margin-top:0">الشكاوى حسب التصنيف</h3>${Object.keys(cats).length ? bars(Object.entries(cats).sort((a, b) => b[1] - a[1])) : '<div class="empty">لا يوجد</div>'}<p class="mute">متوسط وقت الحل: ${avgRes ? avgRes.toFixed(1) + ' ساعة' : '—'} — المتصعدة: ${tks.filter(x => R.escalated(s, x, now) || x.escalated).length}</p></div>
      <div class="card"><h3 style="margin-top:0">الإلغاء وعدم الحضور</h3><dl class="kv"><dt>ملغى</dt><dd>${canc.cancelled}</dd><dt>لم يحضر</dt><dd>${canc.noshow}</dd><dt>انتهت مهلة العربون</dt><dd>${canc.expired}</dd></dl></div></div>${srcCard}
      <div class="card"><h3 style="margin-top:0">أداء الموظفين</h3>${Object.keys(staff).length ? '<div class="tw"><table><thead><tr><th>الموظف</th><th>حجوزات أنشأها</th><th>عملاء محتملون</th><th>حجزوا</th><th>نسبة التحويل</th><th>متوسط أول رد</th><th>مكالمات</th></tr></thead><tbody>' + Object.entries(staff).map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v.b}</td><td>${v.l}</td><td>${v.w}</td><td>${v.l ? Math.round(v.w / v.l * 100) + '%' : '—'}</td><td>${v.fr.length ? Math.round(v.fr.reduce((a, x) => a + x, 0) / v.fr.length) + ' دقيقة' : '—'}</td><td>${v.c}</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">تظهر هنا عند استخدام النظام بأسماء الموظفين</div>'}${F.b ? '<p class="mute">المكالمات لا ترتبط بفرع، لذلك تظهر فقط في تقرير كل الفروع.</p>' : ''}</div></div>`;
    $('#rF').onchange = e => { F.from = e.target.value; render(); }; $('#rT').onchange = e => { F.to = e.target.value; render(); }; $('#rP').onclick = () => print(); $('#rB').onchange = e => { F.b = e.target.value; render(); };
  };

  /* ======================= الإعدادات ======================= */
  A.PAGES.settings = function (m) {
    const F = A.F.settings = A.F.settings || { tab: 'rules' }, st = clone(S().settings);
    const tabs = [['rules', 'القواعد'], ['branches', 'الفروع والوحدات'], ['rates', 'الأسعار'], ['roles', 'المستخدمون'], ['wa', 'أرقام واتساب'], ['data', 'البيانات والربط']];
    let h = `<h2>الإعدادات</h2><div class="tabs">${tabs.map(t => `<button class="${F.tab === t[0] ? 'on' : ''}" data-t="${t[0]}" type="button">${t[1]}</button>`).join('')}</div><div class="card" id="sp"></div>`;
    m.innerHTML = h; const p = $('#sp');
    $$('[data-t]', m).forEach(b => b.onclick = () => { F.tab = b.dataset.t; render(); });
    const commit = (msg) => ST.saveSettings(st).then(() => toast(msg || 'تم الحفظ')).catch(e => toast(e.message));
    if (F.tab === 'rules') {
      const L = st.loyalty;
      p.innerHTML = `<div class="grid3"><label class="f">نسبة العربون %<input id="s1" type="number" value="${st.depositPct}"></label><label class="f">مهلة دفع العربون (ساعة)<input id="s2" type="number" value="${st.holdHours}"></label><label class="f">تذكير العميل قبل انتهاء المهلة (ساعة)<input id="s3" type="number" value="${st.remindBeforeHoldEnd}"></label>
        <label class="f">تنبيه المشرف بعد (ساعة)<input id="s11" type="number" value="${st.escSupHours}"></label><label class="f">تصعيد للمدير العام بعد (ساعة)<input id="s4" type="number" value="${st.escalateHours}"></label><label class="f">العميل الجديد يتأخر بعد (دقيقة)<input id="s5" type="number" value="${st.leadSlaMin}"></label>
        <label class="f">تذكير الدفع الأول بعد (ساعة)<input id="s12" type="number" value="${st.remind1H}"></label><label class="f">تذكير الدفع الثاني بعد (ساعة)<input id="s13" type="number" value="${st.remind2H}"></label><label class="f">إلغاء مجاني خلال (ساعة من الحجز)<input id="s14" type="number" value="${st.cancelGraceHours}"></label>
        <label class="f">بداية الموسم<input id="s6" type="date" value="${st.season.from || ''}"></label><label class="f">نهاية الموسم<input id="s7" type="date" value="${st.season.to || ''}"></label><span></span>
        <label class="f">نقاط لكل ليلة<input id="l1" type="number" step="0.1" value="${L.pointPerNight}"></label><label class="f">قيمة النقطة (ر.ع)<input id="l2" type="number" step="0.001" value="${L.pointValue}"></label><label class="f">كاش باك الإحالة لكل ليلة (ر.ع)<input id="l3" type="number" step="0.001" value="${L.referralPerNight}"></label><label class="f">عمولة السمسار %<input id="l4" type="number" value="${L.brokerPct}"></label></div>
        <label class="f" style="margin-top:8px">سياسة الإلغاء: سطر لكل مرحلة بصيغة «عدد الأيام قبل الوصول = نسبة الخصم %» (مثال 3=25 تعني من 3 أيام فأكثر خصم 25%)<textarea id="s15" dir="ltr" style="min-height:90px">${esc((st.cancelPolicy || []).map(x => x.d + '=' + x.p).join('\n'))}</textarea></label>
        <label class="f" style="margin-top:8px">رابط الدفع (استخدم {amount} للمبلغ و {code} لرمز الحجز)<input id="s8" dir="ltr" value="${esc(st.payLink)}" placeholder="https://..."></label>
        <label class="f" style="margin-top:8px">أسباب عدم الحجز (سطر لكل سبب)<textarea id="s9">${esc(st.lostReasons.join('\n'))}</textarea></label>
        <label class="f" style="margin-top:8px">تصنيفات الشكاوى (سطر لكل تصنيف، أضف * للعاجلة)<textarea id="s10">${esc(st.complaintCats.map(c => c.n + (c.urgent ? ' *' : '')).join('\n'))}</textarea></label>
        <div class="row" style="margin-top:12px"><button class="btn pri" id="sv" type="button">حفظ</button></div>`;
      $('#sv').onclick = () => {
        Object.assign(st, { depositPct: +val(p, '#s1'), holdHours: +val(p, '#s2'), remindBeforeHoldEnd: +val(p, '#s3'), escalateHours: +val(p, '#s4'), leadSlaMin: +val(p, '#s5'), escSupHours: +val(p, '#s11') || 1, remind1H: +val(p, '#s12') || 1, remind2H: +val(p, '#s13') || 6, cancelGraceHours: +val(p, '#s14') || 0,
          cancelPolicy: val(p, '#s15').split('\n').map(x => x.trim().split(/[=:]/)).filter(x => x.length === 2 && x[0] !== '' && x[1] !== '' && !isNaN(x[0]) && !isNaN(x[1])).map(x => ({ d: +x[0], p: +x[1] })).sort((a, b) => b.d - a.d), season: { from: val(p, '#s6'), to: val(p, '#s7') }, payLink: val(p, '#s8'),
          lostReasons: val(p, '#s9').split('\n').map(x => x.trim()).filter(Boolean), complaintCats: val(p, '#s10').split('\n').map(x => x.trim()).filter(Boolean).map(x => ({ n: x.replace(/\s*\*$/, ''), urgent: /\*$/.test(x) })) });
        st.loyalty = { pointPerNight: +val(p, '#l1'), pointValue: +val(p, '#l2'), referralPerNight: +val(p, '#l3'), brokerPct: +val(p, '#l4') }; commit();
      };
    }
    if (F.tab === 'branches') {
      p.innerHTML = `<p class="mute" style="margin-top:0">أدخل أرقام الوحدات الحقيقية لكل نوع مفصولة بفواصل. النظام يمنع أي حجز يتجاوز عدد الوحدات.</p>` + st.branches.map((b, i) => `<div class="card"><div class="grid4"><label class="f">اسم الفرع<input data-b="${i}" data-k="n" value="${esc(b.n)}"></label><label class="f">بالإنجليزي<input data-b="${i}" data-k="en" value="${esc(b.en || '')}" dir="ltr"></label><label class="f">رقم الفرع<input data-b="${i}" data-k="phone" value="${esc(b.phone || '')}"></label><label class="f">رابط الموقع<input data-b="${i}" data-k="map" value="${esc(b.map || '')}" dir="ltr"></label></div>`
        + b.types.map((t, j) => `<div class="grid3" style="margin-top:8px;border-top:1px dashed var(--border);padding-top:8px"><label class="f">النوع<input data-b="${i}" data-t="${j}" data-k="n" value="${esc(t.n)}"></label><label class="f">بالإنجليزي<input data-b="${i}" data-t="${j}" data-k="en" value="${esc(t.en || '')}" dir="ltr"></label><label class="f">الرمز<input value="${esc(t.id)}" disabled></label></div><label class="f">أرقام الوحدات (${t.units.length})<input data-b="${i}" data-t="${j}" data-k="units" value="${esc(t.units.join(', '))}" dir="ltr"></label><label class="f">روابط صور حقيقية (سطر لكل صورة)<textarea data-b="${i}" data-t="${j}" data-k="photos" dir="ltr" style="min-height:44px">${esc((t.photos || []).join('\n'))}</textarea></label>`).join('')
        + `<div class="row" style="margin-top:8px"><button class="btn sm" data-addt="${i}" type="button">+ نوع وحدة</button><button class="btn sm bad" data-delb="${i}" type="button">حذف الفرع</button></div></div>`).join('') + '<div class="row"><button class="btn" id="addb" type="button">+ فرع</button><button class="btn pri" id="sv" type="button">حفظ</button></div>';
      const read = () => $$('[data-k]', p).forEach(e => { const b = st.branches[+e.dataset.b]; const o = e.dataset.t != null ? b.types[+e.dataset.t] : b; const k = e.dataset.k; o[k] = k === 'units' ? e.value.split(/[,،\s]+/).map(x => x.trim()).filter(Boolean) : k === 'photos' ? e.value.split('\n').map(x => x.trim()).filter(Boolean) : e.value.trim(); });
      $('#sv').onclick = () => { read(); commit(); };
      $('#addb').onclick = () => { read(); const id = prompt('رمز قصير للفرع بالإنجليزي (مثل bs):'); if (!id || st.branches.some(b => b.id === id)) return; st.branches.push({ id, n: 'فرع جديد', en: '', phone: '', map: '', types: [{ id: 't1', n: 'غرفة واحدة', en: '1 Bedroom', units: [], photos: [] }] }); commit('أُضيف الفرع'); };
      $$('[data-addt]', p).forEach(x => x.onclick = () => { read(); const b = st.branches[+x.dataset.addt]; const id = prompt('رمز النوع (مثل t1 أو t2 أو t3 — استخدم نفس الرمز لنفس النوع في كل الفروع):'); if (!id || b.types.some(t => t.id === id)) return; b.types.push({ id, n: 'نوع جديد', en: '', units: [], photos: [] }); commit('أُضيف النوع'); });
      $$('[data-delb]', p).forEach(x => x.onclick = () => { const b = st.branches[+x.dataset.delb]; if (S().bookings.some(k => k.branch === b.id && R.ACTIVE.indexOf(k.status) >= 0)) { toast('لا يُحذف فرع عليه حجوزات قائمة'); return; } if (!confirm('حذف فرع ' + b.n + '؟')) return; st.branches.splice(+x.dataset.delb, 1); commit('حُذف'); });
    }
    if (F.tab === 'rates') {
      const bo = [['*', 'كل الفروع']].concat(st.branches.map(b => [b.id, b.n])), to = [['*', 'كل الأنواع']].concat(allTypes());
      const T = R.today(), sugg = []; st.branches.forEach(b => b.types.forEach(t => { for (let i = 0; i < 14; i++) { const d = R.add(T, i), sg = R.suggest(S(), b.id, t.id, d); if (sg.pct) sugg.push([b.n, t.n, d, sg]); } }));
      p.innerHTML = `<p class="mute" style="margin-top:0">لكل فترة: السعر المعلن والحد الأدنى. الموظف يخفض حتى الحد الأدنى بدون موافقة، وأقل منه يحتاج موافقة المدير العام. السعر الأدق يغلب: فرع ونوع محدد ← ثم الفترة الأقصر.</p>
        <div class="tw"><table><thead><tr><th>الفرع</th><th>النوع</th><th>من</th><th>إلى</th><th>السعر</th><th>الحد الأدنى</th><th>الوصف</th><th></th></tr></thead><tbody>${st.rates.map((r, i) => `<tr><td><select data-r="${i}" data-k="b">${opt(bo, r.b)}</select></td><td><select data-r="${i}" data-k="t">${opt(to, r.t)}</select></td><td><input type="date" data-r="${i}" data-k="from" value="${r.from}"></td><td><input type="date" data-r="${i}" data-k="to" value="${r.to}"></td><td><input type="number" step="0.001" data-r="${i}" data-k="rate" value="${r.rate}" style="width:90px"></td><td><input type="number" step="0.001" data-r="${i}" data-k="min" value="${r.min || ''}" style="width:90px"></td><td><input data-r="${i}" data-k="label" value="${esc(r.label || '')}"></td><td><button class="btn sm bad" data-del="${i}" type="button">×</button></td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:10px"><button class="btn" id="addr" type="button">+ فترة سعر</button><button class="btn pri" id="sv" type="button">حفظ الأسعار</button></div>
        <h3>اقتراحات حسب الإشغال (الأسبوعين القادمين)</h3>${sugg.length ? '<div class="tw"><table><thead><tr><th>الفرع</th><th>النوع</th><th>الليلة</th><th>الإشغال</th><th>الاقتراح</th></tr></thead><tbody>' + sugg.slice(0, 40).map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1])}</td><td>${dm(x[2])}</td><td>${Math.round(x[3].o * 100)}%</td><td>${x[3].pct > 0 ? '+' : ''}${x[3].pct}% — ${esc(x[3].why)}</td></tr>`).join('') + '</tbody></table></div>' : '<div class="empty">لا توجد اقتراحات الآن</div>'}`;
      const read = () => $$('[data-r]', p).forEach(e => { const r = st.rates[+e.dataset.r], k = e.dataset.k; r[k] = (k === 'rate' || k === 'min') ? (+e.value || 0) : e.value; });
      $('#sv').onclick = () => { read(); const bad = st.rates.find(r => !r.from || !r.to || r.to < r.from || !(r.rate > 0) || (r.min && r.min > r.rate)); if (bad) { toast('راجع الصفوف: التواريخ، والحد الأدنى لا يزيد عن السعر'); return; } commit('حُفظت الأسعار'); };
      $('#addr').onclick = () => { read(); st.rates.push({ id: ST.uid(), b: '*', t: '*', from: T, to: R.add(T, 30), rate: 0, min: 0, label: '' }); ST.saveSettings(st).then(render); };
      $$('[data-del]', p).forEach(x => x.onclick = () => { read(); st.rates.splice(+x.dataset.del, 1); commit('حُذفت'); });
    }
    if (F.tab === 'roles') {
      p.innerHTML = `<p class="mute" style="margin-top:0">الدور يأتي من حساب مرسى: المدير العام، الموارد البشرية (مدير النظام)، الاستقبال، الحسابات، المشرف. موظفو الكول سنتر يُحدَّدون هنا باسم المستخدم كما يظهر في مرسى.</p>
        <div class="tw"><table><thead><tr><th>اسم المستخدم في مرسى</th><th>الدور في هذا النظام</th><th></th></tr></thead><tbody>${Object.entries(st.users).map(([u, r], i) => `<tr><td>${esc(u)}</td><td>${esc(R.ROLES[r] || r)}</td><td><button class="btn sm bad" data-u="${esc(u)}" type="button">×</button></td></tr>`).join('') || '<tr><td colspan="3" class="mute">لا يوجد</td></tr>'}</tbody></table></div>
        <div class="grid3" style="margin-top:10px"><label class="f">اسم المستخدم<input id="uN"></label><label class="f">الدور<select id="uR">${opt(Object.entries(R.ROLES), 'cc')}</select></label><label class="f">&nbsp;<button class="btn pri" id="uA" type="button">إضافة</button></label></div>
        <h3>ما يراه كل دور</h3><div class="tw"><table><tbody><tr><td>المدير العام</td><td>كل شيء + اعتماد الأسعار تحت الحد الأدنى + قرار العربون + الإعدادات</td></tr><tr><td>مدير النظام</td><td>كل شيء + الإعدادات</td></tr><tr><td>الكول سنتر</td><td>واتساب، المتابعة، المكالمات، الحجوزات، الشكاوى، العملاء، الرسائل</td></tr><tr><td>الاستقبال</td><td>الحجوزات، الوصول والمغادرة، الوحدات وحالتها، الدفعات، الشكاوى</td></tr><tr><td>الحسابات</td><td>الحجوزات والدفعات والتقارير</td></tr><tr><td>المشرف</td><td>الشكاوى المحوّلة له وحالة الوحدات</td></tr></tbody></table></div>`;
      $('#uA').onclick = () => { const u = val(p, '#uN'); if (!u) return; st.users[u] = val(p, '#uR'); commit(); };
      $$('[data-u]', p).forEach(x => x.onclick = () => { delete st.users[x.dataset.u]; commit(); });
    }
    if (F.tab === 'wa') {
      p.innerHTML = `<p class="mute" style="margin-top:0">الأرقام التي تظهر محادثاتها في الصندوق الموحد. الربط الفعلي يتم من الخادم بعد اشتراك WhatsApp Business API.</p>` + st.waNumbers.map((n, i) => `<div class="grid3" style="margin-bottom:6px"><label class="f">الرمز<input value="${esc(n.id)}" disabled></label><label class="f">الاسم<input data-w="${i}" data-k="n" value="${esc(n.n)}"></label><label class="f">الرقم<input data-w="${i}" data-k="phone" value="${esc(n.phone || '')}" dir="ltr"></label></div>`).join('') + '<div class="row"><button class="btn pri" id="sv" type="button">حفظ</button></div>';
      $('#sv').onclick = () => { $$('[data-w]', p).forEach(e => { st.waNumbers[+e.dataset.w][e.dataset.k] = e.value.trim(); }); commit(); };
    }
    if (F.tab === 'data') {
      p.innerHTML = `<dl class="kv"><dt>وضع التشغيل</dt><dd>${ST.mode === 'live' ? 'مباشر — البيانات في الخادم ومشتركة' : 'تجريبي — البيانات على هذا الجهاز فقط'}</dd><dt>الحجوزات</dt><dd>${S().bookings.length}</dd><dt>العملاء المحتملون</dt><dd>${S().leads.length}</dd><dt>الشكاوى</dt><dd>${S().tickets.length}</dd></dl>
        <div class="row" style="margin-top:12px"><button class="btn" id="dx" type="button">تنزيل نسخة احتياطية (JSON)</button>${ST.mode === 'demo' ? '<label class="btn">استيراد نسخة<input type="file" id="di" accept=".json" hidden></label><button class="btn" id="dr" type="button">إعادة البيانات التجريبية</button><button class="btn bad" id="dc" type="button">مسح البيانات التجريبية (مع إبقاء الفروع والأسعار)</button>' : ''}</div>
        <h3>ما بقي للتشغيل الكامل</h3><div class="tw"><table><tbody>
        <tr><td>1</td><td>الفروع وأرقام الوحدات الحقيقية والأسعار والحد الأدنى</td><td>علي + المدير</td></tr>
        <tr><td>2</td><td>نشر الخادم (docs/crs-backend.gs) ووضع رابطه في crs-config.js</td><td>علي</td></tr>
        <tr><td>3</td><td>رابط الدفع الرسمي ومزوّده</td><td>الحسابات / الآيتي</td></tr>
        <tr><td>4</td><td>اشتراك WhatsApp Business API (Coexistence) لأرقام الشات بوت والإدارة والفروع</td><td>المدير + الآيتي</td></tr>
        <tr><td>5</td><td>مفتاح ذكاء اصطناعي للتلخيص واقتراح الردود (حالياً بالكلمات المفتاحية)</td><td>المدير</td></tr>
        <tr><td>6</td><td>أسماء مستخدمي الكول سنتر في مرسى</td><td>علي</td></tr>
        <tr><td>7</td><td>صور حقيقية حديثة لكل نوع وحدة</td><td>التسويق</td></tr>
        <tr><td>8</td><td>الربط مع NetSuite</td><td>الآيتي لاحقاً</td></tr></tbody></table></div>`;
      $('#dx').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S(), null, 1)], { type: 'application/json' })); a.download = 'crs-backup-' + R.today() + '.json'; a.click(); };
      if ($('#dr')) { $('#dr').onclick = () => { if (confirm('استبدال كل البيانات بالبيانات التجريبية؟')) { ST.resetDemo(); toast('تم'); } }; $('#dc').onclick = () => { if (confirm('مسح الحجوزات والعملاء والشكاوى التجريبية؟')) { ST.clearDemo(); toast('تم المسح'); } }; $('#di').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => ST.importAll(JSON.parse(t))).then(() => toast('تم الاستيراد')).catch(er => toast('ملف غير صالح')); }; }
    }
  };

  /* ======================= البحث العام ======================= */
  function gsearch(q) {
    q = q.trim(); if (q.length < 2) return; const p = R.normPhone(q), ql = q.toLowerCase();
    const bk = S().bookings.filter(k => k.code.toLowerCase() === ql || (p.length >= 6 && k.phone.indexOf(p.slice(-8)) >= 0) || k.name.toLowerCase().indexOf(ql) >= 0 || (k.ota && k.ota === q)).slice(0, 12);
    const ld = S().leads.filter(l => (p.length >= 6 && (l.phone || '').indexOf(p.slice(-8)) >= 0) || (l.name || '').toLowerCase().indexOf(ql) >= 0).slice(0, 8);
    const tk = S().tickets.filter(x => x.code.toLowerCase() === ql || (p.length >= 6 && (x.phone || '').indexOf(p.slice(-8)) >= 0)).slice(0, 8);
    modal('نتائج: ' + q, (bk.length ? '<h3>الحجوزات</h3>' + table(bk, k => [k.code, k.name, bn(k.branch), dm(k.from) + ' – ' + dm(k.to), sp(k)], ['الرمز', 'العميل', 'الفرع', 'التواريخ', 'الحالة'], 1) : '') + (ld.length ? '<h3>المتابعة</h3>' + table(ld, l => [l.name || '', l.phone, LEADST[l.status]], ['الاسم', 'الرقم', 'الحالة'], 1, 'leads') : '') + (tk.length ? '<h3>الشكاوى</h3>' + table(tk, x => [x.code, x.cat, TKST[x.status]], ['الرقم', 'التصنيف', 'الحالة'], 1, 'tickets') : '') + (!bk.length && !ld.length && !tk.length ? '<div class="empty">لا توجد نتائج</div>' + (p.length >= 8 && act('book') ? '<div class="row" style="justify-content:center"><button class="btn pri" id="gsB" type="button">حجز جديد لهذا الرقم</button><button class="btn" id="gsL" type="button">عميل محتمل</button></div>' : '') : ''), b => {
      bindRows(b); if ($('#gsB', b)) { $('#gsB', b).onclick = () => A.bookingForm({ phone: p }); $('#gsL', b).onclick = () => leadForm({ phone: p }); }
    });
  }

  /* ======================= الدخول والتشغيل ======================= */
  const ROLEMAP = { gm: 'gm', hr: 'admin', acc: 'acc', rcp: 'rcp', sup: 'sup', sub: 'sup' };
  function resolveRole(u) { const o = (S().settings.users || {}); return o[u.username] || o[u.name] || u.crsRole || ROLEMAP[u.role] || ''; }
  function hrApi(b) { const url = String((window.HR_CONFIG || {}).API_URL || '').trim(); return fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(b) }).then(r => r.json()); }
  function loginForm(msg) {
    $('#boot').hidden = false; $('#layout').hidden = true;
    $('#boot').innerHTML = `<form id="lf"><div class="hero-img" style="padding:0"><img src="crs-img/agent.webp" alt="" style="width:170px"></div><h2 style="text-align:center">تسجيل الدخول إلى مرسى</h2><label class="f">اسم المستخدم<input id="lU" autocapitalize="none" autocomplete="username"></label><label class="f" style="margin-top:8px">كلمة المرور<input id="lP" type="password" autocomplete="current-password"></label>${msg ? '<div class="note b">' + esc(msg) + '</div>' : ''}<div class="row" style="margin-top:12px"><button class="btn pri" id="lB">دخول</button></div></form>`;
    $('#lf').onsubmit = e => { e.preventDefault(); $('#lB').disabled = true; hrApi({ action: 'login', u: $('#lU').value.trim(), p: $('#lP').value }).then(r => { if (!r || !r.ok) { loginForm('اسم المستخدم أو كلمة المرور غير صحيحة'); return; } try { localStorage.setItem('marsa_token', r.token); localStorage.setItem('marsa_user', JSON.stringify(r.user)); } catch (x) { } boot(); }).catch(() => loginForm('تعذّر الاتصال بالخادم')); };
  }
  function startUI(user, role) {
    A.USER = user; A.ROLE = role; A.S = ST.get();
    $('#boot').hidden = true; $('#layout').hidden = false;
    const md = $('#mode'); md.className = 'mode ' + ST.mode; md.textContent = ST.mode === 'live' ? 'مباشر' : 'تجريبي';
    if (ST.mode === 'demo') {
      $('#who').innerHTML = esc(user.name) + ' — <select id="rs" title="جرّب النظام بدور آخر">' + opt(Object.entries(R.ROLES), role) + '</select>';
      $('#rs').onchange = e => { A.ROLE = e.target.value; render(); };
    } else $('#who').textContent = user.name + ' — ' + (R.ROLES[role] || '');
    $('#nav').onclick = e => { const b = e.target.closest('button[data-p]'); if (b) go(b.dataset.p); };
    $('#gs').onkeydown = e => { if (e.key === 'Enter') gsearch(e.target.value); };
    $('#dlgX').onclick = close;
    ST.on(() => { A.S = ST.get(); if (!$('#dlg').open) render(); else A.nav(); });
    setInterval(() => ST.refresh(), ST.mode === 'live' ? 20000 : 60000);
    const hp = (location.hash || '').slice(1); render(); if (hp && A.PAGES[hp]) go(hp);
  }
  function boot() {
    let token = null, u = null; try { token = localStorage.getItem('marsa_token'); u = JSON.parse(localStorage.getItem('marsa_user') || 'null'); } catch (e) { }
    if (ST.mode === 'demo') {
      ST.init().then(() => { A.S = ST.get(); const user = u || { name: 'علي البسيسي', role: 'hr' }; startUI(user, resolveRole(user) || 'admin'); });
      return;
    }
    if (!token) return loginForm('');
    ST.init(token).then(() => { A.S = ST.get(); const me = ST.me() || u; const role = me && (me.crsRole || resolveRole(me)); if (!role) { $('#boot').innerHTML = 'هذا النظام لموظفي الحجوزات وخدمة العملاء والاستقبال والإدارة.'; return; } startUI(me, role); })
      .catch(e => { if (/auth|token|session/i.test(e.message)) loginForm('انتهت الجلسة، سجّل الدخول من جديد'); else $('#boot').innerHTML = 'تعذّر الاتصال بالخادم: ' + esc(e.message); });
  }
  boot();
})(window.CRSApp);

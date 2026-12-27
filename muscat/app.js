/* واجهة مطابقة بنك مسقط في مرسى. الحفظ في store.js والحساب في engine.js */
(function () {
'use strict';
const E = window.Engine, $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = v => { const n = Math.round(v), a = Math.abs(n); return (n < 0 ? '-' : '') + Math.floor(a / 1000).toLocaleString('en-US') + '.' + String(a % 1000).padStart(3, '0'); };
const M = (v, sign) => '<span class="num' + (sign && v < 0 ? ' neg' : '') + '">' + money(v) + '</span>';
const D = d => '<span class="num">' + E.fmtDay(d) + '</span>';
const count = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : n >= 3 && n <= 10 ? n + ' ' + few : n + ' ' + many;

/* ---------- التخزين: قاعدة مرسى ---------- */
let S = { history: [], draft: null }, user = null, past = -1, stop = null, busy = false;
let R = null, view = { tab: 'sum', sel: new Set(), q: '', conf: '', open: new Set(), jump: '' };
let timer = null, dirty = false, saving = Promise.resolve(), tries = 0;
const pill = (c, s) => { const e = $('#sync'); e.className = 'sync ' + c; e.textContent = s; };
function save() { dirty = true; pill('', 'جارٍ الحفظ في مرسى'); clearTimeout(timer); timer = setTimeout(flush, 1200); }
function flush() {
  clearTimeout(timer);
  return saving = saving.then(async () => {
    if (!dirty) return; dirty = false;
    try { await Store.saveDraft(S.draft); tries = 0; if (!dirty) pill('good', S.draft ? 'المسودة محفوظة، ولم تُعتمد بعد' : 'متصل بمرسى'); }
    catch (e) { dirty = true; pill('bad', e.message); if (e.code === 'net' || e.code === 'auth') { tries++; clearTimeout(timer); timer = setTimeout(flush, Math.min(30000, 4000 * tries)); } }
  });
}
addEventListener('beforeunload', e => { if (dirty || busy) { e.preventDefault(); e.returnValue = ''; } });
const doc = () => (past >= 0 ? S.history[past].draft : S.draft);
const lib = (src, name) => (window[name] ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load ' + src)); document.head.appendChild(s); }));
const last = () => S.history[S.history.length - 1] || null;
function toast(t) { const o = $('.toast'); if (o) o.remove(); const e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); e.textContent = t; document.body.appendChild(e); setTimeout(() => e.remove(), 4500); }
function ask(title, body, yes) {
  return new Promise(ok => {
    const d = document.createElement('dialog');
    d.innerHTML = '<h3>' + esc(title) + '</h3><p>' + esc(body) + '</p><div class="row"><button class="btn main" value="1">' + esc(yes) + '</button><button class="btn" value="">رجوع</button></div>';
    d.onclick = e => { if (e.target.tagName === 'BUTTON') d.close(e.target.value); }; d.onclose = () => { d.remove(); ok(d.returnValue === '1'); };
    document.body.appendChild(d); d.showModal();
  });
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

/* ---------- رفع الملفات ---------- */
let error = '', cut = '';
const draft = () => S.draft || (S.draft = { bank: null, book: null, cutoff: null, manual: { groups: [], prior: [], open: [] }, notes: {}, run: false });
async function take(files) {
  error = '';
  try { await lib('muscat/lib/xlsx-0.20.3.min.js', 'XLSX'); } catch (e) { error = 'تعذّر تحميل قارئ الإكسل. تأكد من الإنترنت'; render(); return; }
  for (const f of files) {
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { cellFormula: true, sheetStubs: true, raw: true });
      const found = E.detect(XLSX, wb);
      if (!found.length) throw Object.assign(new Error('هذا الملف ليس كشف بنك مسقط ولا سجل Register من نتسويت'), { user: true });
      const d = draft();
      for (const kind of ['bank', 'book']) {
        const src = found.find(x => x.kind === kind); if (!src) continue;
        const data = kind === 'bank' ? E.readBank(src) : E.readBook(src); data.file = f.name;
        if (kind === 'bank' && data.account && last() && last().account && last().account !== data.account) throw Object.assign(new Error('الكشف لحساب مختلف: ' + data.account), { user: true });
        if (kind === 'book' && data.title && !/muscat|مسقط/i.test(data.title)) throw Object.assign(new Error('السجل ليس لبنك مسقط، عنوانه: ' + data.title), { user: true });
        d[kind] = data; // القرارات اليدوية تبقى، لأن رقم كل حركة ثابت مهما أُعيد تصدير الملف
      }
    } catch (e) { error += (error ? '\n' : '') + f.name + ': ' + (e.user ? e.message : 'تعذّر فتح الملف. تأكد أنه ملف إكسل سليم وغير محمي بكلمة مرور'); if (!e.user) console.error(e); }
  }
  const d = draft(); if (d.bank && d.book) cut = E.iso(suggest(d));
  save(); render();
}
/* آخر يوم مكتمل: تسوية الفيزا تظهر في كشف البنك في اليوم التالي */
function suggest(d) {
  const t = Math.max(...d.bank.rows.map(r => r.txn)), b = Math.max(...d.book.rows.map(r => r.date));
  return Math.min(t - 1, b);
}
function pickFiles(extra) { const i = document.createElement('input'); i.type = 'file'; i.multiple = !extra; i.accept = extra || '.xls,.xlsx,.xlsm,.csv,.html,.htm'; i.onchange = () => (extra ? restore(i.files[0]) : take([...i.files])); i.click(); }

function run() {
  const d = doc();
  R = E.reconcile({ bank: d.bank, book: d.book, cutoff: d.cutoff, prev: past >= 0 ? S.history[past - 1] || null : last(), manual: d.manual });
  view.sel.clear();
}
function begin() {
  const d = S.draft, c = E.fromIso(cut), l = last();
  if (!cut || isNaN(c)) error = 'اختر تاريخ الإقفال';
  else if (l && c <= l.cutoff) error = 'تاريخ الإقفال يجب أن يكون بعد آخر مطابقة معتمدة (' + E.fmtDay(l.cutoff) + ')';
  else if (c > Math.max(...d.bank.rows.map(r => r.date))) error = 'تاريخ الإقفال بعد آخر حركة في كشف البنك. صدّر كشفاً أحدث أو اختر تاريخاً أقدم';
  else { error = ''; d.cutoff = c; d.run = true; view.tab = 'sum'; run(); save(); }
  render(); window.scrollTo(0, 0);
}

/* ---------- تلخيص النتيجة ---------- */
const all = g => g.bank.concat(g.book);
const isBal = g => g.type !== 'open' && g.type !== 'prior' && g.type !== 'charges' && !g.timing && Math.abs(g.effect) <= 50;
const needs = () => R.groups.filter(g => g.type !== 'prior' && !g.future && !isBal(g));
const later = () => R.groups.filter(g => g.future);
const good = () => R.groups.filter(g => isBal(g) && !g.future);
const priors = () => R.groups.filter(g => g.type === 'prior');
function lines() {
  const m = {};
  needs().forEach(g => { const t = (g.type === 'machine' && !g.timing ? 'فروق تسوية ' + g.label + ' اليومية' : g.title || 'فرق مطابقة يدوية'); (m[t] = m[t] || { t, n: 0, v: 0, gs: [] }).n++; m[t].v += g.effect; m[t].gs.push(g); });
  return Object.values(m).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}
const rounding = () => R.groups.filter(g => g.type !== 'prior' && isBal(g)).reduce((s, g) => s + g.effect, 0);
const drift = () => (R.first ? 0 : R.unexplained - R.openDiff);
const carriedOpen = () => (R.first ? R.unexplained : R.openDiff);
/* برهان مستقل: نجمع كل سطر من جديد ونقارنه برصيد البنك */
const proof = () => R.bankBal - (R.bookBal + lines().reduce((s, l) => s + l.v, 0) + rounding() + R.unexplained);

/* ---------- الشاشات ---------- */
function render() {
  if (stop) { $('#acts').innerHTML = ''; $('#where').textContent = ''; app.innerHTML = '<div class="empty"><p>' + esc(stop.message) + '</p><p class="gap">' + (stop.code === 'auth' || stop.code === 'role' ? '<a class="btn main" href="./">الصفحة الرئيسية لمرسى</a>' : '<button class="btn main" data-a="reload">إعادة المحاولة</button>') + '</p></div>'; return; }
  const live = R && (past >= 0 || (S.draft && S.draft.run));
  document.body.classList.toggle('ro', past >= 0);
  $('#acts').innerHTML = past >= 0 ? '<button class="btn" data-a="print">طباعة</button><button class="btn" data-a="xlsx">تصدير إكسل</button><button class="btn main" data-a="back">رجوع إلى السجل</button>' : live
    ? '<button class="btn" data-a="new">تغيير الملفات</button><button class="btn" data-a="print">طباعة</button><button class="btn" data-a="xlsx">تصدير إكسل</button><button class="btn main" data-a="approve">اعتماد المطابقة</button>'
    : (S.history.length ? '' : '<button class="btn" data-a="restore">استيراد نسخة من النظام السابق</button>') + '<button class="btn" data-a="backup"' + (S.history.length ? '' : ' disabled') + '>نسخة احتياطية</button>';
  $('#where').textContent = past >= 0 ? 'مطابقة معتمدة حتى ' + E.fmtDay(R.cutoff) + '، للعرض فقط' : live ? 'مطابقة حتى ' + E.fmtDay(R.cutoff) : last() ? 'آخر مطابقة معتمدة: ' + E.fmtDay(last().cutoff) : 'أول مطابقة';
  app.innerHTML = live ? result() : start();
  dock();
}
function start() {
  const d = S.draft || {}, l = last();
  const today = () => E.fromIso(E.iso(Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000)));
  const face = (k, title, how) => '<button class="face ' + k + '" data-a="pick"><b>' + title + '</b><span>' + how + '</span>' + (d[k] ? '<span class="got">' + esc(d[k].file) + '<br>' + d[k].rows.length + ' حركة، من ' + D(Math.min(...d[k].rows.map(r => k === 'bank' ? r.txn : r.date))) + ' إلى ' + D(Math.max(...d[k].rows.map(r => k === 'bank' ? r.txn : r.date))) + '</span>' : '') + '</button>';
  let h = '<section class="start"><h2>' + (l ? 'آخر مطابقة حتى ' + E.fmtDay(l.cutoff) : 'ارفع الملفين لبدء أول مطابقة') + '</h2><p class="lead">' + (l ? 'مضى عليها ' + count(Math.max(0, today() - l.cutoff), 'يوم واحد', 'يومان', 'أيام', 'يوماً') + '، ورُحّل منها ' + count(l.summary.open, 'بند واحد', 'بندان', 'بنود', 'بنداً') + '. للمطابقة التالية صدّر الملفين من ' + E.fmtDay(l.cutoff + 1) + ' حتى اليوم، ولا يضر أن يشملا أياماً أقدم. ' : '') + 'اسحب الملفين معاً إلى أي مكان في الصفحة، والنظام يعرف كل ملف من محتواه.</p><div class="faces">' +
    face('book', 'سجل نتسويت', 'تقرير Register لحساب بنك مسقط، مصدّر إلى إكسل') + face('bank', 'كشف بنك مسقط', 'كشف My Transactions من موقع البنك، مصدّر إلى إكسل') + '</div>';
  if (error) h += '<div class="err" role="alert">' + esc(error) + '</div>';
  if (d.bank && d.book) h += '<div class="go"><label>تاريخ الإقفال<input type="date" id="cut" value="' + cut + '"></label><button class="btn main" data-a="begin">ابدأ المطابقة</button><span class="hint">اخترنا آخر يوم مكتمل. تسوية الفيزا تظهر في كشف البنك في اليوم التالي، لذلك صدّر الكشف حتى يوم أو يومين بعد الإقفال.</span></div>';
  h += '</section>';
  if (S.history.length) h += '<section class="past"><h3>المطابقات المعتمدة</h3><div class="wrap"><table><thead><tr><th>حتى تاريخ</th><th class="num">رصيد البنك</th><th class="num">رصيد نتسويت</th><th>بنود مرحّلة</th><th>اعتمدها</th><th></th><th></th></tr></thead><tbody>' +
    S.history.slice().reverse().map((p, i) => '<tr><td>' + D(p.cutoff) + '</td><td class="num">' + money(p.bankBal) + '</td><td class="num">' + money(p.bookBal) + '</td><td>' + p.summary.open + '</td><td>' + esc(p.summary.by || '') + '<span class="sub">' + esc(p.summary.at) + '</span></td><td>' + (p.draft ? '<button class="link" data-past="' + (S.history.length - 1 - i) + '">فتح</button>' : '') + '</td><td>' + (i === 0 ? '<button class="link" data-a="undo">إلغاء الاعتماد</button>' : '') + '</td></tr>').join('') + '</tbody></table></div></section>';
  return h;
}
function result() {
  const n = needs().length, conf = g => all(g).filter(r => r.date <= R.cutoff && r.side === 'bank').length;
  const tot = R.groups.filter(g => !g.future).reduce((s, g) => s + conf(g), 0) || 1;
  const sure = good().filter(g => g.conf !== 'likely').reduce((s, g) => s + conf(g), 0), lik = R.groups.filter(g => !g.future && ((g.type === 'fee' && !isBal(g)) || (isBal(g) && g.conf === 'likely'))).reduce((s, g) => s + conf(g), 0), fee = R.groups.filter(g => g.type === 'charges').reduce((s, g) => s + conf(g), 0), old = priors().reduce((s, g) => s + conf(g), 0), op = tot - sure - lik - fee - old;
  const pc = x => (x / tot * 100).toFixed(1) + '%';
  const tabs = [['sum', 'التسوية'], ['todo', 'يحتاج إجراء', n], ['mach', 'الماكينات'], ['match', 'المطابق', good().length], ['fees', 'العمولات والقيود'], ['prior', 'فترة سابقة', priors().length]];
  return '<div class="bridge"><div class="end book"><small>رصيد نتسويت</small><b class="num">' + money(R.bookBal) + '</b></div><div class="span"><div class="bar" aria-hidden="true"><i class="m" style="flex:' + sure + '"></i><i class="l" style="flex:' + lik + '"></i>' + (fee ? '<i style="background:#1f6562;flex:' + fee + '"></i>' : '') + '' + (old ? '<i style="background:#b9c7c6;flex:' + old + '"></i>' : '') + '<i class="o" style="flex:' + op + '"></i></div><div class="key"><span><i style="background:var(--book)"></i>مطابق مؤكد ' + pc(sure) + '</span><span><i style="background:#9ad2d3"></i>مطابق مرجّح ' + pc(lik) + '</span><span><i style="background:#1f6562"></i>عمولات تنتظر القيد ' + pc(fee) + '</span>' + (old ? '<span><i style="background:#b9c7c6"></i>فترة سابقة ' + pc(old) + '</span>' : '') + '<span><i style="background:#d9912b"></i>يحتاج إجراء ' + pc(op) + '</span><span>من ' + tot + ' حركة بنك</span></div></div><div class="end bank"><small>رصيد بنك مسقط</small><b class="num">' + money(R.bankBal) + '</b></div></div>' +
    '<nav class="tabs" role="tablist">' + tabs.map(t => '<button role="tab" aria-selected="' + (view.tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + (t[2] !== undefined ? '<em>' + t[2] + '</em>' : '') + '</button>').join('') + '</nav><div class="pane">' + ({ sum: paneSum, todo: paneTodo, mach: paneMach, match: paneMatch, fees: paneFees, prior: panePrior }[view.tab])() + '</div>';
}
function paneSum() {
  const L = lines(), p = proof(), row = (t, v, s, jump) => '<tr' + (jump ? ' class="click" data-jump="' + esc(jump) + '"' : '') + '><td>' + t + (s ? '<span class="sub">' + s + '</span>' : '') + '</td><td class="num' + (v < 0 ? ' neg' : '') + '">' + money(v) + '</td></tr>';
  const plus = L.filter(l => l.v >= 0), minus = L.filter(l => l.v < 0);
  const list = a => a.map(l => row(esc(l.t), l.v, count(l.n, 'بند واحد', 'بندان', 'بنود', 'بنداً'), l.t)).join('');
  let h = '<div class="cols"><div><div class="wrap"><table><tbody><tr class="sum co"><td>رصيد نتسويت في ' + D(R.cutoff) + '</td><td class="num">' + money(R.bookBal) + '</td></tr>';
  if (plus.length) h += '<tr class="sec"><td colspan="2">يُضاف</td></tr>' + list(plus);
  if (minus.length) h += '<tr class="sec"><td colspan="2">يُطرح</td></tr>' + list(minus);
  if (rounding()) h += row('فروق تقريب', rounding(), 'البنك بثلاث خانات ونتسويت بخانتين');
  if (carriedOpen()) h += row('فرق افتتاحي غير مفسَّر', carriedOpen(), R.first ? 'فرق كان قائماً قبل بداية الملفين. راجع «فترة سابقة»' : 'مرحّل من أول مطابقة');
  if (drift()) h += row('تغيّر في قيود سبق اعتمادها', drift(), 'قيود قديمة عُدّلت أو حُذفت بعد المطابقة السابقة');
  h += '<tr class="sum"><td>رصيد بنك مسقط في ' + D(R.cutoff) + '</td><td class="num">' + money(R.bankBal) + '</td></tr></tbody></table></div><div class="sign"><div>أعدّه</div><div>راجعه</div><div>اعتمده</div></div></div>';
  const chg = R.warnings.filter(w => w.kind === 'changed'), oth = R.warnings.filter(w => w.kind !== 'changed'), li = a => '<ul>' + a.map(w => '<li>' + esc(w.text) + '</li>').join('') + '</ul>';
  const checks = [
    [p === 0, 'مجموع البنود يصل من رصيد نتسويت إلى رصيد البنك', 'الفرق ' + money(p)],
    [!R.warnings.some(w => /لا يتسلسل/.test(w.text)), 'الرصيد الجاري في كشف البنك ' + (R.warnings.some(w => /لا يتسلسل/.test(w.text)) ? 'غير متسلسل، انظر التنبيهات' : 'متسلسل سطراً سطراً')],
    [drift() === 0 && !chg.length, drift() === 0 && !chg.length ? 'لم تتغير قيود المطابقات السابقة' : 'تغيّرت قيود بعد اعتمادها' + (chg.length ? ' (' + chg.length + ')' : ''), 'أثرها على الرصيد ' + money(drift())],
    [Math.abs(carriedOpen()) <= 50, Math.abs(carriedOpen()) <= 50 ? 'لا يوجد فرق افتتاحي غير مفسَّر' : 'يوجد فرق افتتاحي غير مفسَّر', money(carriedOpen())]
  ];
  h += '<aside class="side"><section><h3>فحص الدقة</h3><ul>' + checks.map(c => '<li><span class="' + (c[0] ? 'ok">سليم' : 'no">راجع') + '</span> ' + c[1] + (!c[0] && c[2] ? '<span class="sub num">' + c[2] + '</span>' : '') + '</li>').join('') + '</ul></section>';
  if (R.warnings.length) h += '<section><h3>تنبيهات</h3>' + (oth.length ? li(oth) : '') + (chg.length ? '<details><summary>' + count(chg.length, 'قيد معتمد واحد', 'قيدان معتمدان', 'قيود معتمدة', 'قيداً معتمداً') + ' عُدّلت أو حُذفت من نتسويت</summary>' + li(chg) + '</details>' : '') + '</section>';
  return h + '</aside></div>';
}
const box = r => '<input type="checkbox" data-id="' + esc(r.id) + '" aria-label="اختيار ' + esc(r.num || r.desc) + '"' + (view.sel.has(r.id) ? ' checked' : '') + '>';
const face = r => '<span class="tag ' + r.side + '">' + (r.side === 'bank' ? 'البنك' : 'نتسويت') + '</span>';
const words = r => (r.side === 'bank' ? esc(r.desc) : '<b>' + esc(r.num) + '</b> ' + esc(r.memo) + (r.payee ? '<span class="sub">' + esc(r.payee) + '</span>' : ''));
const key = g => all(g)[0].id;
const noteBox = g => '<input class="note" data-note="' + esc(key(g)) + '" value="' + esc((doc().notes || {})[key(g)] || '') + '"' + (past >= 0 ? ' readonly' : '') + ' placeholder="ملاحظة" aria-label="ملاحظة">';
function rowsTable(rs) { return '<table><thead><tr><th>الطرف</th><th>التاريخ</th><th>البيان</th><th class="num">المبلغ</th></tr></thead><tbody>' + rs.map(r => '<tr><td>' + face(r) + '</td><td>' + D(r.date) + '</td><td class="desc">' + words(r) + '</td><td class="num">' + money(r.amt) + '</td></tr>').join('') + '</tbody></table>'; }
const toggle = g => '<button class="link" data-open="' + g.id + '" aria-expanded="' + view.open.has(g.id) + '">' + (view.open.has(g.id) ? 'إخفاء' : 'التفاصيل') + '</button>';
const detail = (g, n) => (view.open.has(g.id) ? '<tr class="detail"><td colspan="' + n + '">' + rowsTable(all(g)) + '</td></tr>' : '');

function paneTodo() {
  const L = lines().filter(l => !view.jump || l.t === view.jump), lat = later().filter(g => g.type === 'open');
  let h = '<div class="tools"><select id="jump" aria-label="نوع البند"><option value="">كل الأنواع</option>' + lines().map(l => '<option' + (l.t === view.jump ? ' selected' : '') + '>' + esc(l.t) + '</option>').join('') + '</select><span class="sub">اختر حركة من البنك وما يقابلها من نتسويت لمطابقتها يدوياً.</span></div>';
  if (!L.length) return h + '<p class="empty">لا توجد بنود تحتاج إجراء.</p>';
  h += '<div class="wrap"><table><thead><tr><th></th><th>التاريخ</th><th>البيان</th><th>الإجراء المقترح</th><th>ملاحظة</th><th class="num">الأثر</th></tr></thead><tbody>';
  L.forEach(l => {
    h += '<tr class="sec"><td colspan="5">' + esc(l.t) + '</td><td class="num">' + money(l.v) + '</td></tr>';
    l.gs.sort((a, b) => a.date - b.date).forEach(g => {
      const one = all(g).length === 1, r = all(g)[0];
      h += '<tr><td>' + (one ? box(r) : '') + '</td><td>' + D(g.date) + '</td><td class="desc">' + (one ? face(r) + ' ' + words(r) : g.type === 'machine' ? 'تسوية ' + esc(g.label) + ' ' + g.days.map(D).join(' و') + '<span class="sub">البنك ' + M(E.sum(g.bank)) + '، نتسويت ' + M(E.sum(g.book)) + ' في ' + g.book.length + ' سند</span>' + toggle(g) : g.type === 'charges' ? g.bank.length + ' خصم عمولة وضريبة ورسوم ' + toggle(g) : (g.bank[0] ? face(g.bank[0]) + ' ' + words(g.bank[0]) + '<br>' : '') + (g.book[0] ? face(g.book[0]) + ' ' + words(g.book[0]) : '') + (all(g).length > 2 ? '<br>' + toggle(g) : '')) + '</td><td class="desc">' + esc(g.action || g.why) + (one || g.type === 'charges' ? '' : '<br><button class="link" data-split="' + g.id + '">فك المطابقة</button>') + '</td><td>' + noteBox(g) + '</td><td class="num' + (g.effect < 0 ? ' neg' : '') + '">' + money(g.effect) + '</td></tr>' + detail(g, 6);
    });
  });
  h += '</tbody></table></div>';
  if (lat.length) h += '<p class="sub gap">' + lat.length + ' حركة بتاريخ بعد الإقفال، تدخل تلقائياً في المطابقة القادمة.</p>';
  return h;
}
function paneMach() {
  const T = {}; R.groups.filter(g => g.type === 'machine' && !g.future).forEach(g => { (T[g.tid] = T[g.tid] || []).push(g); });
  if (!Object.keys(T).length) return '<p class="empty">لا توجد تسويات ماكينات في هذه الفترة.</p>';
  return Object.keys(T).map(t => {
    let cum = 0; const gs = T[t].sort((a, b) => a.days[0] - b.days[0]);
    return '<h3 class="gap">' + (gs[0].label === 'فيزا' ? 'ماكينة الفيزا' : 'روابط الدفع') + ' <span class="num sub" style="display:inline">' + esc(t) + '</span></h3><div class="wrap"><table><thead><tr><th>اليوم</th><th class="num">البنك</th><th class="num">نتسويت</th><th>السندات</th><th class="num">الفرق</th><th class="num">التراكمي</th><th>النتيجة</th><th></th></tr></thead><tbody>' + gs.map(g => {
      cum += g.diff; const ok = Math.abs(g.diff) <= E.TOL;
      return '<tr><td>' + g.days.map(D).join('<br>') + '</td><td class="num">' + money(E.sum(g.bank)) + '</td><td class="num">' + money(E.sum(g.book)) + '</td><td>' + g.book.length + '</td><td class="num' + (g.diff < 0 ? ' neg' : '') + '">' + money(g.diff) + '</td><td class="num">' + money(cum) + '</td><td class="desc">' + (ok ? esc(g.why) : '<span class="tag warn">' + esc(g.title) + '</span><span class="sub">' + esc(g.action) + '</span>') + '</td><td>' + toggle(g) + '</td></tr>' + detail(g, 8);
    }).join('') + '</tbody></table></div>';
  }).join('');
}
const NAMES = { single: 'واحد لواحد', split: 'مقسّم', reversal: 'قيد وعكسه', machine: 'تسوية يومية', fee: 'عمولات', manual: 'يدوي', near: 'مبلغ قريب' };
function paneMatch() {
  return '<div class="tools"><input type="search" id="q" placeholder="ابحث بالاسم أو المبلغ أو رقم السند" value="' + esc(view.q) + '" aria-label="بحث"><select id="conf" aria-label="درجة الثقة"><option value="">كل الدرجات</option><option value="sure"' + (view.conf === 'sure' ? ' selected' : '') + '>مؤكد</option><option value="likely"' + (view.conf === 'likely' ? ' selected' : '') + '>مرجّح</option><option value="manual"' + (view.conf === 'manual' ? ' selected' : '') + '>يدوي</option></select></div><div id="mlist">' + matchList() + '</div>';
}
function matchList() {
  const q = view.q.trim().toLowerCase(), gs = good().filter(g => (!view.conf || g.conf === view.conf) && (!q || all(g).some(r => (r.desc || r.num + ' ' + r.memo + ' ' + r.payee).toLowerCase().includes(q) || money(Math.abs(r.amt)).replace(/,/g, '').startsWith(q)))).sort((a, b) => a.date - b.date);
  if (!gs.length) return '<p class="empty">لا توجد مطابقة بهذا البحث.</p>';
  const side = (rs, k) => (rs.length ? (rs.length <= 2 ? rs.map(words).join('<br>') : rs.length + (k ? ' حركة بنك' : ' سند')) : '');
  return '<div class="wrap"><table><thead><tr><th>التاريخ</th><th>كشف البنك</th><th>نتسويت</th><th class="num">المبلغ</th><th>سبب المطابقة</th><th></th></tr></thead><tbody>' + gs.map(g => '<tr><td>' + D(g.date) + '</td><td class="desc">' + side(g.bank, 1) + '</td><td class="desc">' + side(g.book) + '</td><td class="num">' + money(g.bank.length ? E.sum(g.bank) : 0) + '</td><td><span class="tag ' + (g.conf === 'likely' ? 'warn' : 'book') + '">' + (g.conf === 'likely' ? 'مرجّح' : g.conf === 'manual' ? 'يدوي' : 'مؤكد') + '</span><span class="sub">' + esc(NAMES[g.type] + '. ' + g.why) + '</span></td><td>' + (all(g).length > 2 ? toggle(g) + '<br>' : '') + '<button class="link" data-split="' + g.id + '">فك</button></td></tr>' + detail(g, 6)).join('') + '</tbody></table></div>';
}
/* قيود جاهزة للإدخال في نتسويت */
function journals() {
  const out = [], bankAc = 'بنك مسقط - ريال عماني', ch = R.groups.find(g => g.type === 'charges');
  const add = (date, dr, cr, v, memo) => { if (v < 0) { v = -v; [dr, cr] = [cr, dr]; } if (v) out.push({ date, dr, cr, v, memo }); };
  if (ch) { const f = ch.bank.filter(r => r.date <= R.cutoff); if (f.length) add(R.cutoff, 'مصروف عمولات بنكية', bankAc, -E.sum(f), 'عمولات بنك مسقط وضريبتها ورسومها للفترة من ' + E.fmtDay(Math.min(...f.map(r => r.date))) + ' إلى ' + E.fmtDay(Math.max(...f.map(r => r.date)))); }
  needs().forEach(g => {
    const r = all(g)[0];
    if (g.type === 'open' && r.cat === 'massarah') add(r.date, bankAc, 'NS-10013 صندوق حجوزات تطبيق مسرة', r.amt, r.desc);
    if (g.type === 'near') add(g.bank[0].date, bankAc, 'نفس حساب السند ' + g.book[0].num, g.diff, 'تصحيح فرق السند ' + g.book[0].num + ' ليطابق البنك');
  });
  return out;
}
function paneFees() {
  const tot = R.fees.reduce((s, f) => ({ g: s.g + f.gross, c: s.c + f.commission, v: s.v + f.vat, o: s.o + f.other }), { g: 0, c: 0, v: 0, o: 0 });
  const nm = f => f.tid === E.VISA_TID ? 'ماكينة الفيزا' : f.tid === E.LINK_TID ? 'روابط الدفع' : f.tid ? 'ماكينة ' + f.tid : { atm: 'رسوم الصراف', cheque: 'رسوم الشيكات الراجعة', vat: 'ضريبة على الرسوم' }[f.fee] || 'رسوم أخرى';
  const J = journals(), due = -E.sum(R.groups.filter(g => g.type === 'charges').flatMap(g => g.bank).filter(r => r.date <= R.cutoff)), all3 = tot.c + tot.v + tot.o;
  return '<h3>ما خصمه البنك حتى ' + D(R.cutoff) + '</h3><div class="wrap"><table><thead><tr><th>المصدر</th><th class="num">المبيعات</th><th class="num">العمولة</th><th class="num">نسبة العمولة</th><th class="num">الضريبة</th><th class="num">رسوم</th><th class="num">المجموع</th></tr></thead><tbody>' + R.fees.map(f => '<tr><td>' + nm(f) + '</td><td class="num">' + money(f.gross) + '</td><td class="num">' + money(f.commission) + '</td><td class="num">' + (f.gross ? (f.commission / f.gross * 100).toFixed(2) + '%' : '') + '</td><td class="num">' + money(f.vat) + '</td><td class="num">' + money(f.other) + '</td><td class="num">' + money(f.commission + f.vat + f.other) + '</td></tr>').join('') + '<tr class="sum"><td>المجموع</td><td class="num">' + money(tot.g) + '</td><td class="num">' + money(tot.c) + '</td><td class="num">' + (tot.g ? (tot.c / tot.g * 100).toFixed(2) + '%' : '') + '</td><td class="num">' + money(tot.v) + '</td><td class="num">' + money(tot.o) + '</td><td class="num">' + money(tot.c + tot.v + tot.o) + '</td></tr></tbody></table></div><p class="sub gap">من هذا المجموع ' + M(all3 - due) + ' مقيد في نتسويت، و' + M(due) + ' ينتظر القيد.</p>' +
    '<h3 class="gap">القيود المقترحة</h3>' + (J.length ? '<div class="wrap"><table><thead><tr><th>التاريخ</th><th>من حساب</th><th>إلى حساب</th><th class="num">المبلغ</th><th>البيان</th></tr></thead><tbody>' + J.map(j => '<tr><td>' + D(j.date) + '</td><td>' + esc(j.dr) + '</td><td>' + esc(j.cr) + '</td><td class="num">' + money(j.v) + '</td><td class="desc">' + esc(j.memo) + '</td></tr>').join('') + '</tbody></table></div><p class="sub">راجع القيود قبل إدخالها في نتسويت. النظام لا يرسل شيئاً إليه.</p>' : '<p class="empty">لا توجد قيود مقترحة.</p>');
}
function panePrior() {
  const gs = priors();
  return '<p class="lead sub" style="max-width:80ch;margin-bottom:12px">حركات تخص ما قبل بداية الملفين. لا تدخل في بنود هذه الفترة، بل تفسّر الفرق الافتتاحي. ' + (R.first ? 'الفرق الافتتاحي بين الملفين ' + M(R.openDiff) + '، فسّرت منه هذه الحركات ما أبقى ' + M(R.unexplained) + '.' : '') + '</p>' + (gs.length ? '<div class="wrap"><table><thead><tr><th>التاريخ</th><th>البيان</th><th>السبب</th><th class="num">الأثر</th><th></th></tr></thead><tbody>' + gs.map(g => '<tr><td>' + D(g.date) + '</td><td class="desc">' + all(g).map(r => face(r) + ' ' + words(r)).join('<br>') + '</td><td>' + esc(g.why) + '</td><td class="num">' + money(g.effect) + '</td><td><button class="link" data-split="' + g.id + '">إرجاع</button></td></tr>').join('') + '</tbody></table></div>' : '<p class="empty">لا توجد حركات مصنفة كفترة سابقة.</p>');
}

/* ---------- المطابقة اليدوية ---------- */
function dock() {
  const o = $('.dock'); if (o) o.remove();
  if (!R || !view.sel.size || view.tab !== 'todo' || past >= 0) return;
  const rs = R.groups.flatMap(all).filter(r => view.sel.has(r.id)), b = E.sum(rs.filter(r => r.side === 'bank')), k = E.sum(rs.filter(r => r.side === 'book')), d = b - k;
  const e = document.createElement('div'); e.className = 'dock';
  e.innerHTML = '<div><small>البنك</small>' + M(b) + '</div><div><small>نتسويت</small>' + M(k) + '</div><div><small>الفرق</small>' + M(d) + '</div><div class="push"><button class="btn" data-a="join"' + (rs.length < 2 ? ' disabled' : '') + '>' + (Math.abs(d) <= E.TOL ? 'طابق المحدد' : 'طابق مع فرق ' + money(d)) + '</button><button class="btn ghost" data-a="prior">يخص فترة سابقة</button><button class="btn ghost" data-a="clear">إلغاء التحديد</button></div>';
  document.body.appendChild(e);
}
function drop(ids) { const m = S.draft.manual, s = new Set(ids); m.groups = m.groups.filter(g => !g.some(i => s.has(i))); m.prior = m.prior.filter(i => !s.has(i)); m.open = m.open.filter(i => !s.has(i)); }
function redo(msg) { const y = scrollY; run(); save(); render(); scrollTo(0, y); toast(msg); }

/* ---------- الاعتماد والسجل ---------- */
async function locked(work) {
  if (busy) return; busy = true; document.body.classList.add('busy'); clearTimeout(timer); await saving; pill('', 'جارٍ الحفظ في مرسى');
  try { await work(); dirty = false; pill('good', 'حُفظ السجل في مرسى'); return true; }
  catch (e) { console.error(e); pill('bad', 'لم يُحفظ'); toast(e.message || 'تعذّر الحفظ'); if (dirty) save(); return false; }
  finally { busy = false; document.body.classList.remove('busy'); }
}
async function approve() {
  const un = carriedOpen(), n = needs().length;
  const ok = await ask('اعتماد المطابقة حتى ' + E.fmtDay(R.cutoff), 'تُحفظ في سجل مرسى ويُرحَّل ' + count(n, 'بند واحد', 'بندان', 'بنود', 'بنداً') + ' إلى المطابقة القادمة ليُقفل تلقائياً عند إدخال قيوده.' + (Math.abs(un) > 50 ? ' يوجد فرق افتتاحي غير مفسَّر قدره ' + money(un) + ' ويبقى ظاهراً حتى تفسيره.' : ''), 'اعتماد');
  if (!ok || busy) return;
  const d = S.draft, st = E.approve(R, d.bank, d.book, last(), d.notes);
  st.account = d.bank.account; st.summary = { open: n, at: new Date().toLocaleDateString('en-GB'), by: user.name || '' }; st.draft = d;
  if (!await locked(() => Store.approve(st, E.iso(st.cutoff)))) return;
  S.history.push(st); S.draft = null; R = null; cut = ''; render(); scrollTo(0, 0); toast('اعتُمدت المطابقة وحُفظت في مرسى');
}
async function undo() {
  const l = last(); if (!l || !await ask('إلغاء اعتماد ' + E.fmtDay(l.cutoff), 'تُحذف من السجل وتعود مفتوحة للتعديل كما كانت قبل الاعتماد.' + (S.draft && (S.draft.bank || S.draft.book) ? ' الملفات المرفوعة الآن ستُزال من الشاشة.' : ''), 'إلغاء الاعتماد') || busy) return;
  if (!await locked(() => Store.undo(E.iso(l.cutoff), l.draft))) return;
  S.history.pop(); S.draft = l.draft || null; if (S.draft && S.draft.run) run(); render();
}
function openPast(i) {
  past = i; view.tab = 'sum'; view.open.clear(); view.jump = ''; run(); render(); scrollTo(0, 0);
  const p = S.history[i]; if (R.bankBal !== p.bankBal || R.bookBal !== p.bookBal) toast('تنبيه: العرض لا يطابق الأرصدة المعتمدة');
}
function closePast() { past = -1; R = null; view.tab = 'sum'; view.open.clear(); view.jump = ''; if (S.draft && S.draft.run) run(); render(); scrollTo(0, 0); }
const stampName = () => new Date().toISOString().slice(0, 10);
function backup() { download(new Blob([JSON.stringify({ app: 'nassayem-muscat', v: 1, state: S })], { type: 'application/json' }), 'نسخة مطابقة بنك مسقط ' + stampName() + '.json'); }
async function restore(f) {
  let j; try { j = JSON.parse(await f.text()); if (j.app !== 'nassayem-muscat' || !j.state || !Array.isArray(j.state.history)) throw 0; } catch (e) { error = 'هذا الملف ليس نسخة احتياطية من هذا النظام'; render(); return; }
  if (S.history.length || !await ask('استيراد النسخة', 'تُضاف ' + count(j.state.history.length, 'مطابقة واحدة', 'مطابقتان', 'مطابقات', 'مطابقة') + ' إلى سجل مرسى.', 'استيراد')) return;
  if (await locked(async () => { for (const st of j.state.history) { await Store.approve(st, E.iso(st.cutoff)); S.history.push(st); } })) toast('استُوردت النسخة إلى مرسى');
  render();
}

/* ---------- تصدير إكسل ---------- */
async function excel() {
  await lib('muscat/lib/exceljs-4.4.0.min.js', 'ExcelJS');
  const W = new ExcelJS.Workbook(), F = '#,##0.000;[Red]-#,##0.000;0.000', dt = d => new Date(d * 86400000), v = x => x / 1000, X = { teal: 'FF1F6562', co: 'FF17777A', soft: 'FFE3EFEE', line: 'FFD3E0DF' };
  const sheet = (name, title, heads, widths) => {
    const s = W.addWorksheet(name, { views: [{ rightToLeft: true, showGridLines: false, state: 'frozen', ySplit: 3 }], pageSetup: { paperSize: 9, orientation: heads.length > 4 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    s.columns = widths.map(w => ({ width: w })); s.addRow([title]).font = { name: 'Arial', size: 14, bold: true, color: { argb: X.teal } }; s.addRow([]);
    s.addRow(heads).eachCell(c => { c.font = { name: 'Arial', bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: X.teal } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; });
    return s;
  };
  const dress = (s, money = [], dates = []) => s.eachRow((r, i) => { if (i < 4) return; r.eachCell({ includeEmpty: true }, (c, j) => { c.font = Object.assign({ name: 'Arial', size: 10 }, c.font && c.font.bold ? { bold: true } : {}); c.border = { bottom: { style: 'thin', color: { argb: X.line } } }; c.alignment = { vertical: 'top', wrapText: true, horizontal: 'right' }; if (money.includes(j)) { c.numFmt = F; c.alignment = { vertical: 'top', horizontal: 'left' }; } if (dates.includes(j)) c.numFmt = 'dd/mm/yyyy'; }); });
  const T = 'نسائم صلالة. مطابقة بنك مسقط حتى ' + E.fmtDay(R.cutoff), L = lines(), nd = L.flatMap(l => l.gs.map(g => [l.t, g]));
  const txt = r => (r.side === 'bank' ? r.desc : r.num + ' | ' + r.memo + (r.payee ? ' | ' + r.payee : ''));
  const say = g => (g.type === 'machine' ? 'تسوية ' + g.label + ' ' + g.days.map(E.fmtDay).join(' و') : g.type === 'charges' ? g.bank.length + ' خصم عمولة وضريبة ورسوم' : all(g).slice(0, 4).map(txt).join('\n'));

  const s1 = sheet('التسوية', T, ['البيان', 'عدد البنود', 'المبلغ (ر.ع)'], [54, 14, 20]);
  const endB = 3 + nd.length;
  s1.addRow(['رصيد نتسويت في ' + E.fmtDay(R.cutoff), '', v(R.bookBal)]).font = { bold: true };
  L.forEach(l => { const n = s1.rowCount + 1; s1.addRow([l.t, { formula: "COUNTIF('بنود التسوية'!$A$4:$A$" + endB + ',A' + n + ')', result: l.n }, { formula: "SUMIF('بنود التسوية'!$A$4:$A$" + endB + ',A' + n + ",'بنود التسوية'!$G$4:$G$" + endB + ')', result: v(l.v) }]); });
  s1.addRow(['فروق تقريب', '', v(rounding())]); s1.addRow(['فرق افتتاحي غير مفسَّر', '', v(carriedOpen())]);
  if (drift()) s1.addRow(['تغيّر في قيود سبق اعتمادها', '', v(drift())]);
  const e = s1.rowCount;
  s1.addRow(['الرصيد بعد التسوية', '', { formula: 'SUM(C4:C' + e + ')', result: v(R.bankBal) }]).font = { bold: true };
  s1.addRow(['رصيد بنك مسقط في ' + E.fmtDay(R.cutoff), '', v(R.bankBal)]).font = { bold: true };
  s1.addRow(['الفرق', '', { formula: 'ROUND(C' + (e + 1) + '-C' + (e + 2) + ',3)', result: v(proof()) }]).font = { bold: true };
  dress(s1, [3]); [4, e + 1, e + 2, e + 3].forEach(n => s1.getRow(n).eachCell({ includeEmpty: true }, c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: X.soft } }; }));
  s1.addRow([]); s1.addRow([]); s1.addRow(['أعدّه: ........................', '', 'اعتمده: ........................']).font = { name: 'Arial', size: 10 };

  const s2 = sheet('بنود التسوية', T, ['النوع', 'التاريخ', 'البيان', 'مبلغ البنك', 'مبلغ نتسويت', 'الإجراء المقترح', 'الأثر', 'ملاحظة'], [28, 13, 62, 15, 15, 46, 15, 28]);
  const cutSum = rs => E.sum(rs.filter(r => r.date <= R.cutoff));
  nd.forEach(([t, g]) => { const n = s2.rowCount + 1; s2.addRow([t, dt(g.date), say(g), v(cutSum(g.book) + g.effect), v(cutSum(g.book)), g.action || g.why, { formula: 'D' + n + '-E' + n, result: v(g.effect) }, (doc().notes || {})[key(g)] || '']); });
  dress(s2, [4, 5, 7], [2]); s2.autoFilter = 'A3:H3';

  const s3 = sheet('الماكينات اليومية', T, ['الماكينة', 'النوع', 'من يوم', 'إلى يوم', 'البنك', 'نتسويت', 'عدد السندات', 'الفرق', 'النتيجة'], [17, 13, 13, 13, 15, 15, 12, 14, 58]);
  R.groups.filter(g => g.type === 'machine' && !g.future).sort((a, b) => a.tid < b.tid ? 1 : a.tid > b.tid ? -1 : a.days[0] - b.days[0]).forEach(g => { const n = s3.rowCount + 1; s3.addRow([g.tid, g.label, dt(g.days[0]), dt(g.days[g.days.length - 1]), v(E.sum(g.bank)), v(E.sum(g.book)), g.book.length, { formula: 'E' + n + '-F' + n, result: v(g.diff) }, Math.abs(g.diff) <= E.TOL ? g.why : g.title + '. ' + g.action]); });
  dress(s3, [5, 6, 8], [3, 4]);

  const s4 = sheet('المطابق', T, ['رقم المطابقة', 'الثقة', 'الطرف', 'التاريخ', 'رقم السند', 'البيان', 'المبلغ', 'سبب المطابقة'], [12, 11, 11, 13, 15, 72, 15, 44]);
  good().sort((a, b) => a.date - b.date).forEach((g, i) => all(g).forEach(r => s4.addRow([i + 1, { sure: 'مؤكد', likely: 'مرجّح', manual: 'يدوي', diff: 'بفارق بسيط' }[g.conf], r.side === 'bank' ? 'البنك' : 'نتسويت', dt(r.date), r.num || '', r.side === 'bank' ? r.desc : r.memo, v(r.amt), NAMES[g.type] + '. ' + g.why])));
  dress(s4, [7], [4]); s4.autoFilter = 'A3:H3';

  const s5 = sheet('القيود المقترحة', T, ['التاريخ', 'من حساب', 'إلى حساب', 'المبلغ', 'البيان'], [13, 36, 36, 15, 70]);
  journals().forEach(j => s5.addRow([dt(j.date), j.dr, j.cr, v(j.v), j.memo])); dress(s5, [4], [1]);

  const s6 = sheet('العمولات', T, ['التاريخ', 'الماكينة', 'النوع', 'البيان', 'المبلغ'], [13, 17, 16, 72, 15]);
  R.groups.flatMap(g => g.bank).filter(r => r.cat === 'fee' && r.date <= R.cutoff).sort((a, b) => a.date - b.date).forEach(r => s6.addRow([dt(r.date), r.tid || '', { commission: 'عمولة', vat: 'ضريبة', atm: 'رسوم صراف', cheque: 'شيك راجع' }[r.fee] || 'رسوم', r.desc, v(r.amt)]));
  const m = s6.rowCount; if (m > 3) s6.addRow(['', '', '', 'المجموع', { formula: 'SUM(E4:E' + m + ')', result: v(E.sum(R.groups.flatMap(g => g.bank).filter(r => r.cat === 'fee' && r.date <= R.cutoff))) }]).font = { bold: true };
  dress(s6, [5], [1]);
  const extra = priors(); const s7 = sheet('فترة سابقة وتنبيهات', T, ['التاريخ', 'الطرف', 'البيان', 'الأثر', 'السبب'], [13, 11, 72, 15, 46]);
  extra.forEach(g => s7.addRow([dt(g.date), g.bank.length ? 'البنك' : 'نتسويت', say(g), v(g.effect), g.why])); R.warnings.forEach(w => s7.addRow(['', 'تنبيه', w.text, '', ''])); dress(s7, [4], [1]);
  return W.xlsx.writeBuffer();
}

/* ---------- الأحداث ---------- */
document.addEventListener('click', async e => {
  const t = e.target.closest('button,tr[data-jump],input[data-id]'); if (!t || busy) return;
  if (t.dataset.past) { openPast(+t.dataset.past); return; }
  if (past >= 0 && (t.dataset.split || t.dataset.id)) return;
  if (t.dataset.tab) { view.tab = t.dataset.tab; view.jump = ''; render(); return; }
  if (t.dataset.jump) { const mach = /^فروق تسوية/.test(t.dataset.jump); view.tab = mach ? 'mach' : 'todo'; view.jump = mach ? '' : t.dataset.jump; render(); return; }
  if (t.dataset.id) { view.sel[t.checked ? 'add' : 'delete'](t.dataset.id); dock(); return; }
  if (t.dataset.open) { const i = +t.dataset.open; view.open[view.open.has(i) ? 'delete' : 'add'](i); const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.split) { const ids = all(R.groups.find(g => g.id === +t.dataset.split)).map(r => r.id); drop(ids); S.draft.manual.open.push(...ids); view.open.clear(); redo('فُكّت المطابقة، والحركات الآن في «يحتاج إجراء»'); return; }
  switch (t.dataset.a) {
    case 'back': closePast(); break;
    case 'reload': location.reload(); break;
    case 'pick': pickFiles(); break;
    case 'begin': begin(); break;
    case 'new': S.draft.run = false; R = null; cut = E.iso(S.draft.cutoff); save(); render(); break;
    case 'print': view.tab = 'sum'; render(); window.print(); break;
    case 'xlsx': t.disabled = true; try { download(new Blob([await excel()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'مطابقة بنك مسقط ' + E.iso(R.cutoff) + '.xlsx'); toast('صُدّر ملف الإكسل'); } catch (x) { console.error(x); toast('تعذّر إنشاء ملف الإكسل'); } t.disabled = false; break;
    case 'approve': approve(); break;
    case 'undo': undo(); break;
    case 'backup': backup(); break;
    case 'restore': pickFiles('.json'); break;
    case 'join': { const ids = [...view.sel]; drop(ids); S.draft.manual.groups.push(ids); redo('طوبقت الحركات المحددة'); break; }
    case 'prior': { const ids = [...view.sel]; drop(ids); S.draft.manual.prior.push(...ids); redo('نُقلت إلى «فترة سابقة»'); break; }
    case 'clear': view.sel.clear(); render(); break;
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cut') cut = t.value;
  else if (t.id === 'q') { view.q = t.value; $('#mlist').innerHTML = matchList(); }
  else if (t.id === 'conf') { view.conf = t.value; $('#mlist').innerHTML = matchList(); }
  else if (t.id === 'jump') { view.jump = t.value; render(); }
  else if (t.dataset.note !== undefined && past < 0) { S.draft.notes[t.dataset.note] = t.value; save(); }
});
['dragover', 'dragleave', 'drop'].forEach(n => document.addEventListener(n, e => {
  e.preventDefault(); const on = n === 'dragover'; document.querySelectorAll('.face').forEach(f => f.classList.toggle('over', on));
  if (n === 'drop' && e.dataTransfer.files.length && !(S.draft && S.draft.run) && past < 0 && !stop && !busy) take([...e.dataTransfer.files]);
}));

Store.open().then(s => {
  user = s.user; S = { history: s.history, draft: s.draft }; const d = S.draft, l = last();
  if (d && d.run && l && d.cutoff <= l.cutoff) d.run = false;
  if (d && d.run) run(); else if (d && d.bank && d.book) cut = E.iso(suggest(d));
  pill('', S.draft ? 'لديك مسودة لم تُعتمد بعد' : 'متصل بمرسى');
}).catch(e => { console.error(e); stop = e; pill('', ''); }).then(render);
})();

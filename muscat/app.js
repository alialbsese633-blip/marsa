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
let S = { history: [], draft: null, track: {} }, user = null, past = -1, stop = null, busy = false;
let R = null, view = { tab: 'home', st: '', from: '', to: '', sel: new Set(), q: '', conf: '', open: new Set(), jump: '' };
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
addEventListener('beforeunload', e => { if (dirty || busy || waiting.size) { e.preventDefault(); e.returnValue = ''; } });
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
        if (kind === 'book') d.newBook = true;
        d[kind] = data; // القرارات اليدوية تبقى، لأن رقم كل حركة ثابت مهما أُعيد تصدير الملف
      }
    } catch (e) { error += (error ? '\n' : '') + f.name + ': ' + (e.user ? e.message : 'تعذّر فتح الملف. تأكد أنه ملف إكسل سليم وغير محمي بكلمة مرور'); if (!e.user) console.error(e); }
  }
  const d = draft(); if (d.bank && d.book) cut = E.iso(d.redo || suggest(d));
  save(); render();
}
/* آخر يوم مكتمل: تسوية الفيزا تظهر في كشف البنك في اليوم التالي */
function suggest(d) {
  const t = Math.max(...d.bank.rows.map(r => r.txn)), b = Math.max(...d.book.rows.map(r => r.date));
  return Math.min(t - 1, b);
}
function pickFiles(extra) { const i = document.createElement('input'); i.type = 'file'; i.multiple = !extra; i.accept = extra || '.xls,.xlsx,.xlsm,.csv,.html,.htm'; i.onchange = () => (extra ? restore(i.files[0]) : take([...i.files])); i.click(); }

/* المطابقة السابقة: عند تحديث آخر مطابقة تكون التي قبلها */
const before = () => (S.draft && S.draft.redo ? S.history[S.history.length - 2] || null : last());
function run() {
  view.from = view.to = ''; view.open.clear();
  const d = doc();
  R = E.reconcile({ bank: d.bank, book: d.book, cutoff: d.cutoff, prev: past >= 0 ? S.history[past - 1] || null : before(), manual: d.manual });
  view.sel.clear();
}
function begin() {
  const d = S.draft, c = d.redo || E.fromIso(cut), l = before();
  if (isNaN(c) || (!cut && !d.redo)) error = 'اختر تاريخ الإقفال';
  else if (l && c <= l.cutoff) error = 'تاريخ الإقفال يجب أن يكون بعد آخر مطابقة معتمدة (' + E.fmtDay(l.cutoff) + ')';
  else if (c > Math.max(...d.bank.rows.map(r => r.date))) error = 'تاريخ الإقفال بعد آخر حركة في كشف البنك. صدّر كشفاً أحدث أو اختر تاريخاً أقدم';
  else { error = ''; d.cutoff = c; d.run = true; view.tab = 'home'; view.st = ''; run(); save(); }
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

/* ---------- متابعة الناقص ----------
   نحفظ ما يكتبه الناس فقط (المسؤول والحالة والرد). البند نفسه يُحسب من المطابقة، فلا يُغلق إلا إذا سُجّل فعلاً في نتسويت */
const today = () => E.fromIso(E.iso(Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000)));
const days = n => count(n, 'يوم واحد', 'يومين', 'أيام', 'يوماً');
const latest = () => past < 0 || past === S.history.length - 1; // لا نتابع بنود مطابقة قديمة بعدها مطابقة أحدث
const STEP = { new: 'لم نبدأ', sent: 'أُرسل وننتظر الرد', ready: 'وصل الرد، جاهز للتسجيل' };
/* مفتاح ثابت للبند ينتقل معه من مطابقة إلى التي بعدها */
const tkey = g => (g.type === 'charges' ? 'fee|' + inCut(g.bank).map(r => r.id).sort()[0] : all(g)[0].id.replace(/^(d:)+/, ''));
const track = g => S.track[tkey(g)] || {};
const due = () => needs().filter(g => state(g) === 'act');
function suggested(g) { const b = g.bank[0]; return b && g.type === 'open' && !b.carriedDiff && b.amt > 0 && b.cat !== 'massarah' ? 'الاستقبال' : 'المحاسب'; }
const owner = g => track(g).who || suggested(g);
const since = g => (g.type === 'charges' ? 0 : Math.max(0, today() - (g.type === 'fee' ? g.book[0].date : g.date)));
let waiting = new Set(), trackTimer = null;
function follow(g, change) {
  const k = tkey(g), t = S.track[k] = Object.assign({ who: '', st: 'new', note: '' }, S.track[k], change);
  t.k = k; t.snap = { date: g.date, amt: g.effect, name: subject(g) };
  waiting.add(k); pill('', 'جارٍ الحفظ في مرسى'); clearTimeout(trackTimer); trackTimer = setTimeout(sendTrack, 700);
}
async function sendTrack() {
  const ks = [...waiting]; waiting.clear(); if (!ks.length) return;
  try { await Store.saveTrack(ks.map(k => S.track[k])); if (!waiting.size) pill('good', 'حُفظت المتابعة في مرسى'); }
  catch (e) { ks.forEach(k => waiting.add(k)); pill('bad', 'لم تُحفظ المتابعة. ' + e.message); if (e.code === 'net' || e.code === 'auth') { clearTimeout(trackTimer); trackTimer = setTimeout(sendTrack, 8000); } }
}
const byG = id => R.groups.find(g => g.id === +id);
function followBox(g) {
  if (!latest()) return '';
  const t = track(g), n = since(g), id = ' data-g="' + g.id + '"';
  return '<div class="follow"><label>المسؤول<input list="people" data-f="who"' + id + ' value="' + esc(owner(g)) + '"></label><label>الحالة<select data-f="st"' + id + '>' + Object.keys(STEP).map(s => '<option value="' + s + '"' + ((t.st || 'new') === s ? ' selected' : '') + '>' + STEP[s] + '</option>').join('') + '</select></label><label class="wide">الرد أو الملاحظة<input data-f="note"' + id + ' value="' + esc(t.note || '') + '" placeholder="مثال: إيجار شقة 328"></label><button class="btn" data-send="' + g.id + '">أرسل للمسؤول</button>' + (n > 7 ? '<span class="tag bad">مضى عليه ' + days(n) + '</span>' : '') + '</div>';
}
/* رسالة جاهزة للمسؤول: ماذا حدث وما المطلوب */
function tell(g) {
  const what = g.type === 'charges' ? 'عمولات البنك حتى ' + E.fmtDay(R.cutoff) + ': ' + money(Math.abs(g.effect)) + ' ريال، غير مسجلة في نتسويت.' : g.type === 'open' && g.bank.length && !g.bank[0].carriedDiff ? kind(g.bank[0]) + ' ' + money(Math.abs(g.effect)) + ' ريال يوم ' + E.fmtDay(g.date) + '. المبلغ غير مسجل في نتسويت.' : subject(g) + ': الفرق ' + money(Math.abs(g.effect)) + ' ريال. ' + story(g);
  return what + (raw(g) ? '\nفي كشف البنك: ' + raw(g) : '') + '\nالمطلوب: ' + advice(g) + '.';
}
const letter = (who, gs) => 'السلام عليكم' + (who ? '، إلى ' + who : '') + '\nمتابعة حساب بنك مسقط\n\n' + gs.map((g, i) => (gs.length > 1 ? i + 1 + ') ' : '') + tell(g)).join('\n\n');
async function share(text) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ text }); return true; } catch (e) { if (e.name === 'AbortError') return false; } }
  try { await navigator.clipboard.writeText(text); }
  catch (e) { const a = document.createElement('textarea'); a.value = text; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) { toast('تعذّر نسخ الرسالة'); return false; } }
  toast('نُسخت الرسالة. الصقها في واتساب أو البريد'); return true;
}
async function send(gs, who) {
  if (!gs.length || !await share(letter(who, gs))) return;
  gs.forEach(g => { if ((track(g).st || 'new') === 'new') follow(g, { who, st: 'sent' }); });
  const y = scrollY; render(); scrollTo(0, y);
}
function senders() {
  const m = {}; due().forEach(g => { (m[owner(g)] = m[owner(g)] || []).push(g); });
  const L = Object.entries(m).filter(x => x[1].length > 1); if (!latest() || !L.length) return '';
  return '<div class="senders"><span>رسالة واحدة بكل البنود:</span>' + L.map(([w, gs]) => '<button class="btn small" data-who="' + esc(w) + '">' + esc(w) + ' (' + gs.length + ')</button>').join('') + '</div>';
}
/* بنود كانت ناقصة في المطابقة السابقة واكتملت الآن */
function closed() {
  if (R.prevCutoff == null) return [];
  return good().filter(g => all(g).some(r => r.carried && !r.pin && r.date <= R.prevCutoff));
}

/* ---------- تنبيهات ---------- */
function alerts() {
  const out = [], D1 = E.fmtDay, A = due(), sumAbs = gs => money(Math.abs(gs.reduce((s, g) => s + g.effect, 0)));
  const ob = A.filter(g => g.type === 'open' && g.bank.length && !g.bank[0].carriedDiff), n = (k, a, b, c, d) => count(k, a, b, c, d);
  const card = ob.filter(g => g.bank[0].amt < 0 && ['card', 'atm'].includes(g.bank[0].cat));
  if (card.length) out.push(['bad', n(card.length, 'مبلغ واحد خرج', 'مبلغان خرجا', 'مبالغ خرجت', 'مبلغاً خرجت') + ' بالبطاقة أو من الصراف بدون سند، المجموع ' + sumAbs(card), 'اسأل من استخدم البطاقة، واطلب الفاتورة. لا تُسجل ضمن عمولات البنك.']);
  /* قيد عمولات أكبر أو أصغر مما خصمه البنك */
  const ch = R.groups.find(g => g.type === 'charges' && inCut(g.bank).length), bankFee = ch ? -E.sum(inCut(ch.bank)) : 0;
  A.filter(g => g.type === 'fee' || (g.type === 'open' && g.book[0] && g.book[0].kind === 'fee' && ch)).forEach(g => {
    const k = g.book[0], b = g.type === 'fee' ? -E.sum(g.bank) : bankFee, d = -k.amt - b; if (Math.abs(d) <= E.TOL) return;
    out.push(['bad', 'قيد العمولات ' + k.num + ' مبلغه ' + money(-k.amt) + '، وما خصمه البنك ' + money(b), 'الفرق ' + money(Math.abs(d)) + '. ' + (d > 0 ? 'اسأل المحاسب ما الذي أدخله في القيد غير العمولات.' : 'توجد عمولات لم تدخل في القيد.')]);
  });
  const dup = A.filter(g => g.title === 'قيد مكرر');
  if (dup.length) out.push(['bad', n(dup.length, 'سند واحد قد يكون مكرراً', 'سندان قد يكونان مكررين', 'سندات قد تكون مكررة', 'سنداً قد تكون مكررة') + ': ' + dup.slice(0, 4).map(g => g.book[0].num).join('، '), 'قارن السندين قبل عكس أي واحد منهما.']);
  const late = A.filter(g => since(g) > 7);
  if (late.length) out.push(['warn', n(late.length, 'بند واحد ناقص', 'بندان ناقصان', 'بنود ناقصة', 'بنداً ناقصاً') + ' من أكثر من أسبوع', 'أقدمها من ' + days(Math.max(...late.map(since))) + '.']);
  const chg = R.warnings.filter(w => w.kind === 'changed').length;
  if (chg) out.push(['bad', n(chg, 'قيد واحد تغيّر', 'قيدان تغيّرا', 'قيود تغيّرت', 'قيداً تغيّرت') + ' في نتسويت بعد اعتماد المطابقة', 'اسأل من عدّلها أو حذفها. القائمة في «تفاصيل المحاسب».']);
  R.warnings.filter(w => w.kind === 'tid' || w.kind === 'fee').slice(0, 3).forEach(w => out.push(['warn', w.text, '']));
  return out;
}
const alertBox = L => (L.length ? '<section class="alerts"><h3>انتبه</h3><ul>' + L.map(a => '<li class="' + a[0] + '"><b>' + esc(a[1]) + '</b>' + (a[2] ? '<span>' + esc(a[2]) + '</span>' : '') + '</li>').join('') + '</ul></section>' : '');

/* ---------- الملخص ---------- */
function digest() {
  const A = due(), fee = A.filter(g => g.type === 'charges'), rest = A.filter(g => g.type !== 'charges'), plus = rest.filter(g => g.bank.length && g.effect > 0), minus = rest.filter(g => g.bank.length && g.effect < 0), other = rest.filter(g => !g.bank.length), tot = gs => Math.abs(gs.reduce((s, g) => s + g.effect, 0));
  const odd = carriedOpen() + drift(), known = proof() === 0 && Math.abs(odd) <= 50, old = rest.length ? Math.max(...rest.map(since)) : 0, gap = today() - R.cutoff;
  const head = known ? (rest.length ? 'الحساب مطابق حتى ' + E.fmtDay(R.cutoff) + '، ما عدا ' + count(rest.length, 'حركة واحدة ناقصة', 'حركتين ناقصتين', 'حركات ناقصة', 'حركة ناقصة') : 'الحساب مطابق حتى ' + E.fmtDay(R.cutoff) + '، ولا توجد حركات ناقصة') : 'يوجد فرق غير معروف السبب حتى ' + E.fmtDay(R.cutoff) + ': ' + money(odd || proof());
  const L = ['الرصيد في البنك ' + money(R.bankBal) + ' ريال'];
  if (plus.length) L.push('وصل البنك ولم يُسجل: ' + bnd(plus.length) + '، المجموع ' + money(tot(plus)) + ' ريال');
  if (minus.length) L.push('خرج من البنك ولم يُسجل: ' + bnd(minus.length) + '، المجموع ' + money(tot(minus)) + ' ريال');
  if (other.length) L.push('مسجل في نتسويت ولم يظهر في البنك: ' + bnd(other.length));
  if (old) L.push('أقدم حركة ناقصة من ' + days(old));
  if (fee.length) L.push('عمولات بنك تنتظر التسجيل: ' + money(tot(fee)) + ' ريال');
  const ready = A.filter(g => track(g).st === 'ready').length, sent = A.filter(g => track(g).st === 'sent').length;
  if (sent || ready) L.push('المتابعة: ' + [sent && sent + ' ننتظر الرد', ready && ready + ' جاهز للتسجيل'].filter(Boolean).join('، '));
  if (gap > 7) L.push('مضى على هذا التاريخ ' + days(gap) + '. حان وقت مطابقة جديدة');
  return { head, L, al: alerts(), n: A.length, ok: known && !rest.length };
}
const digestText = d => 'ملخص بنك مسقط\n' + d.head + '.\n\n' + d.L.map(x => '- ' + x).join('\n') + (d.al.length ? '\n\nانتبه:\n' + d.al.map(a => '- ' + a[1]).join('\n') : '') + (past < 0 ? '\n\nهذه نتيجة أولية لم تُعتمد بعد.' : '');
/* ملخص آخر مطابقة معتمدة في الصفحة الأولى، دون فتحها */
const onLast = work => onPast(S.history.length - 1, work);
function onPast(i, work) {
  const l = S.history[i]; if (!l || !l.draft || !l.draft.bank) return null;
  const keep = [R, past];
  try { past = i; const d = l.draft; if (!runs.has(l)) runs.set(l, E.reconcile({ bank: d.bank, book: d.book, cutoff: d.cutoff, prev: S.history[i - 1] || null, manual: d.manual })); R = runs.get(l); return work(); }
  catch (e) { console.error(e); return null; }
  finally { [R, past] = keep; }
}
const runs = new WeakMap();
/* ---------- سجل المعالجات: ما كان ناقصاً في كل مطابقة، وكيف اكتمل ---------- */
const plain = id => id.replace(/^(d:)+/, '');
const items = () => needs().map(g => ({ s: state(g), ids: (g.type === 'charges' ? inCut(g.bank) : all(g).slice(0, 1)).map(r => plain(r.id)), name: subject(g), text: story(g), date: g.date, amt: g.effect, note: [(doc().notes || {})[key(g)], track(g).note].filter(Boolean).join('. ') }));
/* هل اكتمل البند في المطابقة المعروضة؟ يرجع نص المعالجة، أو فراغاً إن بقي ناقصاً */
function cure(x, had, gone) {
  const gs = [...new Set(R.groups.filter(g => all(g).some(r => x.ids.includes(plain(r.id)))))];
  if (!gs.length) return gone ? 'السند عُدّل أو حُذف من نتسويت' : '';
  const rest = gs.filter(g => g.type === 'charges').flatMap(g => g.bank).filter(r => x.ids.includes(plain(r.id))); // عمولات سُجل جزء منها فقط
  if (rest.length && rest.length < x.ids.length && gs.some(g => state(g) === 'act')) x.amt = E.sum(rest);
  if (gs.some(g => state(g) === 'act' || g.type === 'open') || gs.every(g => g.type === 'charges')) return '';
  const ks = gs.flatMap(g => g.book).filter(k => !had.has(k.id) && !k.carriedDiff), nums = [...new Set(ks.map(k => k.num))];
  return nums.length ? (nums.length === 1 ? 'سُجل في السند ' : 'سُجل في السندات ') + nums.slice(0, 4).join('، ') + ' يوم ' + E.fmtDay(Math.max(...ks.map(k => k.date))) : 'اكتمل: ' + gs[0].why;
}
const hadBook = l => new Set(l.draft.book.rows.map(r => r.id));
function story1(i) {
  const l = S.history[i], x = onPast(i, () => ({ list: items(), odd: carriedOpen() + drift(), proof: proof() })); if (!x) return null;
  const act = x.list.filter(t => t.s === 'act'), had = hadBook(l);
  for (let j = i + 1; j < S.history.length; j++) onPast(j, () => act.filter(t => !t.cure).forEach(t => { t.cure = cure(t, had); }));
  const done = (l.fixed || []).concat(act.filter(t => t.cure)), left = act.filter(t => !t.cure);
  return { done, left, time: x.list.filter(t => t.s !== 'act' && !done.some(d => d.ids.some(id => t.ids.includes(id)))), odd: x.proof === 0 && Math.abs(x.odd) <= 50 ? 0 : x.odd || x.proof };
}
const sumOf = L => L.reduce((s, t) => s + t.amt, 0);
let shownPast = new Set();
function pastRows() {
  return S.history.map((p, i) => {
    const x = story1(i), end = i === S.history.length - 1, gap = p.bankBal - p.bookBal, ok = x && !x.left.length && !x.odd, open = shownPast.has(p.cutoff);
    const li = (t, c, how) => '<li><div><b>' + esc(t.name) + '</b><span class="tag ' + c[1] + '">' + c[0] + '</span><p>' + esc(how) + '</p>' + (t.note ? '<p>الرد: ' + esc(t.note) + '</p>' : '') + '</div><span class="num' + (t.amt < 0 ? ' neg' : '') + '">' + money(t.amt) + '</span></li>';
    const part = (h, L) => (L.length ? '<h4>' + h + '</h4><ul>' + L.join('') + '</ul>' : '');
    return '<tr><td>' + D(p.cutoff) + '</td><td class="num">' + money(p.bankBal) + '</td><td class="num">' + money(p.bookBal) + '</td><td class="num">' + money(gap) + '</td><td>' +
      (!x ? '' : ok ? '<b class="num">0.000</b> <span class="tag book">مطابقة</span>' : '<b class="num">' + money(sumOf(x.left) + x.odd) + '</b><span class="sub">' + (x.left.length ? count(x.left.length, 'بند واحد', 'بندان', 'بنود', 'بنداً') + ' بلا معالجة' : 'فرق غير معروف السبب') + '</span>') + '</td><td>' +
      (!x ? '' : (x.done.length ? 'عولج ' + x.done.length + ' من ' + (x.done.length + x.left.length) : x.left.length ? 'لم يُعالج شيء بعد' : 'لا تحتاج') + '<br><button class="link" data-log="' + p.cutoff + '" aria-expanded="' + open + '">' + (open ? 'إخفاء' : 'عرض التفاصيل') + '</button>') + '</td><td>' + esc(p.summary.by || '') + '<span class="sub">' + esc(p.summary.at) + '</span></td><td>' + (p.draft ? '<button class="link" data-past="' + i + '">فتح</button>' : '') + '</td><td>' + (end ? (i && x && !ok ? '<button class="btn small" data-a="renew">حدّث بعد المعالجة</button><br>' : '') + '<button class="link" data-a="undo">إلغاء الاعتماد</button>' : '') + '</td></tr>' +
      (open && x ? '<tr class="detail"><td colspan="9"><div class="log">' + part('بلا معالجة', x.left.map(t => li(t, ['باقٍ', 'bad'], t.text))) + part('المعالجات', x.done.map(t => li(t, ['تمت', 'book'], t.cure))) + part('فرق وقت فقط، لا يحتاج معالجة', x.time.map(t => li(t, ['فرق وقت', 'warn'], t.text))) + (x.odd ? '<p>فرق غير معروف السبب: ' + M(x.odd) + '</p>' : '') + '<p>الفارق بين الرصيدين ' + M(gap) + '، منه ' + M(gap - sumOf(x.left) - x.odd) + ' فرق وقت' + (x.done.length > (p.fixed || []).length ? ' وبنود عولجت بعدها' : '') + ' وكسور بسيطة.</p></div></td></tr>' : '');
  }).reverse().join('');
}
/* تحديث آخر مطابقة بسجل نتسويت جديد، والمعتمدة تبقى محفوظة حتى يُعتمد التحديث */
async function renew() {
  const l = last(); if (!l || S.history.length < 2) return;
  if (S.draft && (S.draft.bank || S.draft.book) && !await ask('تحديث مطابقة ' + E.fmtDay(l.cutoff), 'لديك ملفات مرفوعة لمطابقة لم تُعتمد. ستُزال من الشاشة وتحل محلها هذه المطابقة.', 'متابعة')) return;
  past = -1; R = null; error = ''; const c = JSON.parse(JSON.stringify({ manual: l.draft.manual, notes: l.draft.notes || {} }));
  S.draft = { bank: l.draft.bank, book: l.draft.book, cutoff: l.cutoff, manual: c.manual, notes: c.notes, run: false, redo: l.cutoff }; cut = E.iso(l.cutoff);
  view.tab = 'home'; view.st = ''; view.open.clear(); save(); render(); scrollTo(0, 0);
}
function digestCard() {
  const d = onLast(digest); if (!d) return '';
  return '<section class="digest ' + (d.ok ? 'full' : 'part') + '"><h2>' + esc(d.head) + '</h2><ul>' + d.L.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' + alertBox(d.al) + '<div class="row"><button class="btn main" data-past="' + (S.history.length - 1) + '">' + (d.n ? 'افتح الناقص وتابعه' : 'افتح المطابقة') + '</button><button class="btn" data-a="digest">أرسل الملخص</button></div></section>';
}
/* ---------- الشاشات ---------- */
function render() {
  if (stop) { $('#acts').innerHTML = ''; $('#where').textContent = ''; app.innerHTML = '<div class="empty"><p>' + esc(stop.message) + '</p><p class="gap">' + (stop.code === 'auth' || stop.code === 'role' ? '<a class="btn main" href="./">الصفحة الرئيسية لمرسى</a>' : '<button class="btn main" data-a="reload">إعادة المحاولة</button>') + '</p></div>'; return; }
  const live = R && (past >= 0 || (S.draft && S.draft.run));
  document.body.classList.toggle('ro', past >= 0);
  $('#acts').innerHTML = past >= 0 ? '<button class="btn" data-a="print">طباعة</button><button class="btn" data-a="xlsx">تصدير إكسل</button><button class="btn main" data-a="back">رجوع إلى السجل</button>' : live
    ? '<button class="btn" data-a="new">تغيير التاريخ أو الملفات</button><button class="btn" data-a="print">طباعة</button><button class="btn" data-a="xlsx">تصدير إكسل</button><button class="btn main" data-a="approve">اعتماد المطابقة</button>'
    : (S.history.length ? '' : '<button class="btn" data-a="restore">استيراد نسخة من النظام السابق</button>') + '<button class="btn" data-a="backup"' + (S.history.length ? '' : ' disabled') + '>نسخة احتياطية</button>';
  $('#where').textContent = past >= 0 ? 'مطابقة معتمدة حتى ' + E.fmtDay(R.cutoff) + '، للعرض فقط' : live ? 'مطابقة حتى ' + E.fmtDay(R.cutoff) : last() ? 'آخر مطابقة معتمدة: ' + E.fmtDay(last().cutoff) : 'أول مطابقة';
  app.innerHTML = (live ? result() : start()) + '<datalist id="people">' + [...new Set(['الاستقبال', 'المحاسب', 'رئيس الحسابات'].concat(Object.values(S.track).map(x => x.who).filter(Boolean)))].map(w => '<option value="' + esc(w) + '">').join('') + '</datalist>';
  dock();
}
function start() {
  const d = S.draft || {}, l = last();
  const face = (k, title, how) => '<button class="face ' + k + '" data-a="pick"><b>' + title + '</b><span>' + how + '</span>' + (d[k] ? '<span class="got">' + esc(d[k].file) + '<br>' + d[k].rows.length + ' حركة، من ' + D(Math.min(...d[k].rows.map(r => k === 'bank' ? r.txn : r.date))) + ' إلى ' + D(Math.max(...d[k].rows.map(r => k === 'bank' ? r.txn : r.date))) + '</span>' : '') + '</button>';
  const rd = d.redo, stay = rd && !d.newBook;
  let h = rd ? '<section class="start"><h2>تحديث مطابقة ' + E.fmtDay(rd) + ' بعد المعالجة</h2><p class="lead">بعد تسجيل البنود في نتسويت، صدّر سجل نتسويت من جديد من ' + E.fmtDay(before() ? before().cutoff + 1 : rd) + ' حتى اليوم، وارفعه هنا. كشف البنك محفوظ، فلا ترفعه مرة ثانية. المطابقة المعتمدة تبقى كما هي حتى تعتمد التحديث.</p><p class="lead"><button class="link" data-a="norenew">إلغاء التحديث</button></p><div class="faces">' + face('book', 'سجل نتسويت', stay ? 'هذا السجل القديم. اضغط هنا وارفع الجديد' : 'السجل الجديد جاهز') + face('bank', 'كشف بنك مسقط', 'محفوظ من المطابقة المعتمدة') + '</div>' : digestCard() + '<section class="start"><h2>' + (l ? 'مطابقة جديدة بعد ' + E.fmtDay(l.cutoff) : 'ارفع الملفين لبدء أول مطابقة') + '</h2><p class="lead">' + (l ? 'مضى عليها ' + count(Math.max(0, today() - l.cutoff), 'يوم واحد', 'يومان', 'أيام', 'يوماً') + '. للمطابقة التالية صدّر الملفين من ' + E.fmtDay(l.cutoff + 1) + ' حتى اليوم، ولا يضر أن يشملا أياماً أقدم. ' : '') + 'اسحب الملفين معاً إلى أي مكان في الصفحة، والنظام يعرف كل ملف من محتواه.</p><div class="faces">' +
    face('book', 'سجل نتسويت', 'تقرير Register لحساب بنك مسقط، مصدّر إلى إكسل') + face('bank', 'كشف بنك مسقط', 'كشف My Transactions من موقع البنك، مصدّر إلى إكسل') + '</div>';
  if (error) h += '<div class="err" role="alert">' + esc(error) + '</div>';
  if (rd) h += '<div class="go"><button class="btn main" data-a="begin"' + (stay ? ' disabled' : '') + '>حدّث المطابقة</button><span class="hint">' + (stay ? 'ارفع سجل نتسويت الجديد أولاً.' : 'ستظهر النتيجة أولاً، ثم تعتمدها.') + '</span></div>';
  else if (d.bank && d.book) h += '<div class="go"><label>المطابقة حتى تاريخ<input type="date" id="cut" value="' + cut + '"></label><button class="btn main" data-a="begin">ابدأ المطابقة</button><span class="hint">اخترنا آخر يوم مكتمل. تسوية الفيزا تظهر في كشف البنك في اليوم التالي، لذلك صدّر الكشف حتى يوم أو يومين بعد الإقفال.</span></div>';
  h += '</section>';
  if (S.history.length) h += '<section class="past"><h3>المطابقات المعتمدة</h3><div class="wrap"><table><thead><tr><th>حتى تاريخ</th><th class="num">رصيد البنك</th><th class="num">رصيد نتسويت</th><th class="num">الفارق بينهما</th><th>الباقي بلا معالجة</th><th>المعالجات</th><th>اعتمدها</th><th></th><th></th></tr></thead><tbody>' + pastRows() + '</tbody></table></div></section>';
  return h;
}
/* ---------- النتيجة بلغة بسيطة ---------- */
const inCut = rs => rs.filter(r => r.date <= R.cutoff);
const bnd = n => count(n, 'بند واحد', 'بندان', 'بنود', 'بنداً');
const KIND = { transfer: ['حوالة وصلت البنك', 'حوالة خرجت من البنك'], card: ['مبلغ مرتجع على البطاقة', 'دفع بالبطاقة'], atm: ['إيداع في الصراف', 'سحب نقدي من الصراف'], cdm: ['إيداع نقدي', 'سحب نقدي'], massarah: ['تحويل من تطبيق مسرة', 'تحويل إلى تطبيق مسرة'], settle: ['تسوية ماكينة', 'خصم تسوية ماكينة'] };
const kind = r => (KIND[r.cat] || ['مبلغ دخل البنك', 'مبلغ خرج من البنك'])[r.amt < 0 ? 1 : 0];
/* الحالة: ok مطابقة، sure? مطابقة تحتاج نظرة، time فرق وقت، act تحتاج تسجيلاً، old فترة أقدم */
function state(g) {
  if (g.type === 'prior') return 'old';
  if (isBal(g)) return g.conf === 'likely' ? 'look' : 'ok';
  return g.timing || g.pending || g.title === 'شيك معلّق' || feeNext(g) ? 'time' : 'act';
}
const STATE = { act: ['تحتاج تسجيلاً', 'bad'], time: ['فرق وقت فقط', 'warn'], look: ['مطابقة، ألقِ نظرة', 'warn'], ok: ['مطابقة', 'book'], old: ['تخص فترة أقدم', 'bank'] };
const shown = () => R.groups.filter(g => !g.future);
/* اسم الحركة كما يعرفها صاحب العمل */
function subject(g) {
  const b = g.bank[0], k = g.book[0];
  if (g.type === 'charges') return 'عمولات ورسوم خصمها البنك';
  if (g.type === 'open' && b && b.carriedDiff) return 'فرق باقٍ من مطابقة سابقة';
  if (g.type === 'machine') return (g.label === 'فيزا' ? 'مبيعات ماكينة الفيزا' : 'روابط الدفع') + ' ليوم ' + g.days.map(E.fmtDay).join(' و');
  if (k) { const who = (k.payee || '').replace(/^(CUS|VEN|EMP)\d+\s*/, ''); return who && !/^موردين/.test(who) ? who : k.memo || 'سند ' + k.num; }
  if (b && b.cat === 'fee') return 'عمولة أو رسوم بنكية';
  return b ? kind(b) : '';
}
/* ماذا حدث، وماذا تفعل */
function story(g) {
  const b = g.bank[0], k = g.book[0], day = r => E.fmtDay(r.date), s = state(g);
  if (s === 'time') {
    if (g.type === 'charges') return 'ظهرت في البنك بعد ' + E.fmtDay(R.cutoff) + '، فتدخل في عمولات الفترة التالية.';
    if (k && !b) return g.pending ? 'خصمه البنك قبل ' + E.fmtDay(R.cutoff + 1) + '، وسُجل في نتسويت يوم ' + day(k) + ' في السند ' + k.num + '.' : 'سُجل في نتسويت يوم ' + day(k) + '، ولم يصرفه البنك بعد.';
    if (k && b && k.date > R.cutoff && b.date <= R.cutoff) return (b.amt > 0 ? 'وصل البنك' : 'خرج من البنك') + ' يوم ' + day(b) + '، وسُجل في نتسويت يوم ' + day(k) + '.';
    if (k && b && b.date > R.cutoff) return 'سُجل في نتسويت يوم ' + day(k) + '، و' + (b.amt > 0 ? 'وصل البنك' : 'خرج من البنك') + ' يوم ' + day(b) + '.';
    return g.action;
  }
  if (g.type === 'charges') return 'خصمها البنك حتى ' + E.fmtDay(R.cutoff) + ' ولم تُسجل في نتسويت.';
  if (g.type === 'machine') return 'في البنك ' + money(E.sum(g.bank)) + '، والمسجل في نتسويت ' + money(E.sum(g.book)) + '.';
  if (b && !k && b.carriedDiff) return (b.amt > 0 ? 'البنك أكثر من نتسويت' : 'نتسويت أكثر من البنك') + ' منذ ' + day(b) + '.';
  if (b && !k) return (b.amt > 0 ? 'وصل البنك' : 'خرج من البنك') + ' يوم ' + day(b) + '، وغير مسجل في نتسويت.';
  if (k && !b) return 'مسجلة في نتسويت يوم ' + day(k) + ' في السند ' + k.num + '، ولم تظهر في البنك.';
  return g.title + '.';
}
const advice = g => {
  if (g.type === 'open' && g.bank[0] && g.bank[0].carriedDiff) return g.effect > 0 ? 'ابحث عن السند الناقص وسجّله في نتسويت' : 'ابحث عن السند الزائد أو المكرر وصححه في نتسويت';
  if (g.type !== 'charges') return g.action || 'راجع الحركة';
  if (feeNext(g)) return 'لا شيء الآن. تُسجل مع عمولات الفترة التالية';
  const p = feeParts(inCut(g.bank)), of = x => money(Math.abs(E.sum(x.rs)));
  return 'سجّل في نتسويت مصروف عمولات بنكية بمبلغ ' + money(Math.abs(g.effect)) + (p.length > 1 ? p.filter(x => x.k !== 'new').map(x => '، منها ' + of(x) + (x.k === 'slid' ? ' ظهرت في البنك بعد مطابقة ' : ' حتى ') + E.fmtDay(x.to)).join('') : '');
};
const raw = g => { const b = g.bank[0], one = g.bank.length + g.book.length === 1; return g.type === 'charges' || g.type === 'machine' ? '' : one && b ? b.desc : ''; };

function result() {
  const acc = !['home', 'list'].includes(view.tab), n = needs().length;
  const top = [['home', 'النتيجة'], ['list', 'كل الحركات'], ['sum', 'تفاصيل المحاسب']];
  const sub = [['sum', 'التسوية'], ['todo', 'البنود المفتوحة', n], ['mach', 'الماكينات'], ['match', 'المطابق', good().length], ['fees', 'العمولات والقيود'], ['prior', 'فترة سابقة', priors().length]];
  const on = t => (t === 'sum' ? acc : view.tab === t);
  return '<nav class="tabs" role="tablist">' + top.map(t => '<button role="tab" aria-selected="' + on(t[0]) + '" data-tab="' + t[0] + '" data-st="">' + t[1] + '</button>').join('') + '</nav>' +
    (acc ? '<nav class="subtabs">' + sub.map(t => '<button aria-pressed="' + (view.tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + (t[2] !== undefined ? '<em>' + t[2] + '</em>' : '') + '</button>').join('') + '<button data-a="xlsx2">تقرير تفصيلي إكسل</button></nav>' : '') +
    '<div class="pane">' + ({ home: paneHome, list: paneList, sum: paneSum, todo: paneTodo, mach: paneMach, match: paneMatch, fees: paneFees, prior: panePrior }[view.tab])() + '</div>';
}
/* من أين جاء رصيد البنك: آخر سطر يخص التاريخ في الكشف، ناقص ما دخل بينه من أيام لاحقة */
function source() {
  const bk = doc().bank, rs = bk.rows, i = rs.reduce((p, r, n) => (r.date <= R.cutoff ? n : p), -1), end = rs[i], mix = i < 0 ? [] : rs.slice(0, i).filter(r => r.date > R.cutoff);
  const line = (a, v, c) => '<tr' + (c ? ' class="sum"' : '') + '><td class="desc">' + a + '</td><td class="num">' + money(v) + '</td></tr>', what = r => '<span class="sub" dir="auto">' + esc(r.desc) + '</span>';
  let body;
  if (end && end.bal != null && end.bal - E.sum(mix) === R.bankBal) {
    body = line('رصيد البنك بعد آخر حركة تخص ' + D(end.date) + what(end), end.bal) + (mix.length > 8 ? line('نستبعد ' + mix.length + ' حركة من أيام بعد ' + D(R.cutoff) + ' جاءت قبلها في الكشف', -E.sum(mix)) : mix.map(r => line('نستبعد حركة يوم ' + D(r.date) + ' لأنها جاءت قبلها في الكشف' + what(r), -r.amt)).join(''));
  } else {
    const c = inCut(rs), a = E.sum(c.filter(r => r.amt > 0)), b = E.sum(c.filter(r => r.amt < 0));
    if (bk.open + a + b !== R.bankBal) return '';
    body = line('الرصيد في بداية الكشف', bk.open) + line('كل ما دخل البنك حتى ' + D(R.cutoff), a) + line('كل ما خرج منه حتى ' + D(R.cutoff), b);
  }
  return '<details class="source"><summary>من أين جاء رصيد البنك ' + money(R.bankBal) + '؟</summary><p>من كشف البنك الذي رفعته' + (bk.file ? ' (<span dir="ltr">' + esc(bk.file) + '</span>)' : '') + '. نحسب كل حركة بيوم حدوثها، وليس بيوم ظهورها في الكشف.' + (mix.length ? ' لذلك لا يظهر هذا الرصيد كسطر جاهز في شاشة البنك.' : '') + '</p><table><tbody>' + body + line('رصيد البنك في ' + D(R.cutoff), R.bankBal, 1) + '</tbody></table></details>';
}
function paneHome() {
  const big = (a, b) => (a.type === 'charges') - (b.type === 'charges') || a.date - b.date, act = needs().filter(g => state(g) === 'act').sort(big), time = needs().filter(g => state(g) === 'time').sort(big);
  const diff = R.bankBal - R.bookBal, odd = carriedOpen() + drift(), known = proof() === 0 && Math.abs(odd) <= 50, small = rounding() + (known ? odd : 0), upto = D(R.cutoff);
  const c = {}, done = closed(); shown().forEach(g => { c[state(g)] = (c[state(g)] || 0) + 1; });
  const item = g => '<li class="tap" data-open="' + g.id + '"><div><b>' + esc(subject(g)) + '</b><p>' + esc(story(g)) + '</p>' + (raw(g) ? '<p class="raw" dir="auto">' + esc(raw(g)) + '</p>' : '') + (state(g) === 'act' ? '<p class="do">المطلوب: ' + esc(advice(g)) + '</p>' + followBox(g) : '') + toggle(g) + '</div><span class="num' + (g.effect < 0 ? ' neg' : '') + '">' + money(g.effect) + '</span></li>' + (view.open.has(g.id) ? '<li class="more"><div>' + inside(g) + '</div></li>' : '');
  const tot = gs => gs.reduce((s, g) => s + g.effect, 0);
  let h = '<section class="answer ' + (!known ? 'bad' : act.length ? 'part' : 'full') + '"><h2>' + (known ? 'الحساب مطابق حتى ' + upto + (act.length ? '، ما عدا ' + count(act.length, 'بنداً واحداً', 'بندين', 'بنود', 'بنداً') : '') : 'يوجد فرق غير معروف السبب: ' + M(odd || proof())) + '</h2>' +
    '<p>راجعنا كل حركة من ' + D(R.start) + ' إلى ' + upto + '.' + (R.first ? ' ما قبل ذلك لم نراجعه حركة حركة، لأن كشف البنك لا يشمله.' : '') + '</p>' +
    (past >= 0 ? '<p class="state">معتمدة ومحفوظة في مرسى</p>' : '<p class="state">لم تُعتمد بعد. إذا كانت النتيجة صحيحة فاضغط «اعتماد المطابقة» في الأعلى، فتُحفظ في مرسى.</p>') + (latest() ? '<button class="btn" data-a="digest">أرسل الملخص</button>' : '') + '</section>' + (latest() ? alertBox(alerts()) : '');
  h += '<ol class="path"><li><small>' + (past >= 0 ? 'المطابقة التي قبلها' : 'آخر مطابقة معتمدة') + '</small><b>' + (R.first ? (past >= 0 ? 'لا توجد' : 'لا توجد بعد') : D(R.start - 1)) + '</b></li><li><small>' + (past >= 0 ? 'هذه المطابقة حتى' : 'وصلنا الآن إلى') + '</small><b>' + upto + '</b></li><li><small>الناقص في هذه الفترة</small><b>' + (act.length ? bnd(act.length) : 'لا شيء') + '</b></li></ol>';
  h += '<div class="bridge"><div class="end book"><small>الرصيد في نتسويت</small><b class="num">' + money(R.bookBal) + '</b></div><div class="mid"><small>الفرق بينهما</small><b class="num">' + money(diff) + '</b><span>' + (known ? (diff ? 'معروف سببه بالكامل، والتفصيل تحت' : 'لا يوجد فرق') : 'جزء منه غير معروف السبب') + '</span></div><div class="end bank"><small>الرصيد في البنك</small><b class="num">' + money(R.bankBal) + '</b></div></div>';
  h += source();
  h += '<div class="why"><section><header><h3>الناقص والمطلوب منك</h3>' + (past > 0 && latest() && act.length ? '<button class="btn small" data-a="renew">سجّلتها في نتسويت؟ حدّث المطابقة</button>' : '') + '</header>' + (act.length ? senders() + '<ul>' + act.map(item).join('') + '</ul>' : '<p class="none">لا شيء. كل حركات البنك مسجلة في نتسويت.</p>') + (done.length ? '<details class="done"><summary>' + count(done.length, 'بند واحد كان ناقصاً واكتمل', 'بندان كانا ناقصين واكتملا', 'بنود كانت ناقصة واكتملت', 'بنداً كانت ناقصة واكتملت') + '</summary><ul>' + done.map(g => '<li><div><b>' + esc(subject(g)) + '</b><p>' + (g.book[0] ? 'سُجل في السند ' + esc(g.book[0].num) + ' يوم ' + D(g.book[0].date) : esc(g.why)) + '</p></div><span class="num">' + money(E.sum(g.bank.length ? g.bank : g.book)) + '</span></li>').join('') + '</ul></details>' : '') + '</section>' +
    '<section><header><h3>فرق وقت، لا يحتاج منك شيئاً</h3></header>' + (time.length ? '<ul>' + time.map(item).join('') + '</ul>' : '<p class="none">لا يوجد.</p>') + '</section>' +
    (small ? '<p class="rest"><span>كسور بسيطة، لأن البنك يحسب بثلاث خانات</span><span class="num">' + money(small) + '</span></p>' : '') +
    (!known ? '<p class="rest"><span>فرق غير معروف السبب، يراجعه المحاسب في «تفاصيل المحاسب»</span><span class="num neg">' + money(odd) + '</span></p>' : '') +
    '<p class="rest total"><span>المجموع، ويساوي الفرق بين الرصيدين</span><span class="num">' + money(tot(act) + tot(time) + rounding() + odd) + '</span></p></div>';
  h += '<section class="where"><h3>أين الحركات؟</h3><p>اضغط أي رقم لترى حركاته، أو <button class="link" data-tab="list" data-st="">اعرض حركات يوم أو فترة محددة</button>.</p><div>' + ['ok', 'look', 'act', 'time', 'old'].filter(s => c[s]).map(s => '<button data-tab="list" data-st="' + s + '"><b class="num">' + c[s] + '</b>' + STATE[s][0] + '</button>').join('') + '</div></section>';
  return h;
}
const span = () => [view.from ? E.fromIso(view.from) : -Infinity, view.to ? E.fromIso(view.to) : R.cutoff];
const ranged = () => !!(view.from || view.to);
const within = rs => { const [f, u] = span(); return inCut(rs).filter(r => r.date >= f && r.date <= u); };
const picked = () => (ranged() ? shown().filter(g => within(all(g)).length) : shown());
function paneList() {
  const lim = ' min="' + E.iso(R.start) + '" max="' + E.iso(R.cutoff) + '"';
  return '<div class="range"><label>من<input type="date" id="from" value="' + view.from + '"' + lim + '></label><label>إلى<input type="date" id="to" value="' + view.to + '"' + lim + '></label><button class="btn" data-a="allDays">كل الأيام</button><span class="sub">ليوم واحد، اختر التاريخ نفسه في الخانتين.</span></div><div class="tools"><input type="search" id="mq" placeholder="ابحث بالاسم أو المبلغ أو رقم السند" value="' + esc(view.q) + '" aria-label="بحث"></div><div id="moves">' + moves() + '</div>';
}
function moves() {
  const gs = picked(), c = {}; gs.forEach(g => { c[state(g)] = (c[state(g)] || 0) + 1; });
  const [f, u] = span(); if (f > u) return '<p class="empty">تاريخ «من» بعد تاريخ «إلى». عدّل أحدهما.</p>';
  let h = '';
  if (ranged()) {
    const bk = within(R.groups.filter(g => !g.future).flatMap(g => g.bank)), fee = gs.some(g => g.type === 'charges'), bad = (c.act || 0) - (fee ? 1 : 0);
    h = '<p class="day"><b>' + (f === u ? 'يوم ' + D(f) : (view.from ? 'من ' + D(f) + ' ' : '') + 'إلى ' + D(u)) + ': ' + (!gs.length ? 'لا توجد حركات' : bad ? count(bad, 'بند واحد ناقص', 'بندان ناقصان', 'بنود ناقصة', 'بنداً ناقصاً') : fee ? 'لا ينقص إلا تسجيل العمولات' : 'لا يوجد ناقص') + '.</b>' + (bk.length ? ' دخل البنك ' + M(E.sum(bk.filter(r => r.amt > 0))) + ' وخرج منه ' + M(-E.sum(bk.filter(r => r.amt < 0))) + '.' : '') + '</p>';
  }
  return h + '<div class="chips">' + [['', 'الكل', gs.length]].concat(['ok', 'look', 'act', 'time', 'old'].filter(s => c[s] || view.st === s).map(s => [s, STATE[s][0], c[s] || 0])).map(x => '<button aria-pressed="' + (view.st === x[0]) + '" data-tab="list" data-st="' + x[0] + '">' + x[1] + ' <span class="num">' + x[2] + '</span></button>').join('') + '</div>' + moveRows();
}
function moveRows() {
  const q = view.q.trim().toLowerCase(), hit = r => (r.desc || r.num + ' ' + r.memo + ' ' + r.payee).toLowerCase().includes(q) || money(Math.abs(r.amt)).replace(/,/g, '').startsWith(q.replace(/,/g, ''));
  const gs = picked().filter(g => (!view.st || state(g) === view.st) && (!q || all(g).some(hit))).sort((a, b) => a.date - b.date);
  if (!gs.length) return '<p class="empty">لا توجد حركات هنا.</p>';
  const side = (g, k) => {
    const rs = g.type === 'charges' ? (ranged() ? within(g[k]) : inCut(g[k])) : g[k], s = state(g), bank = k === 'bank';
    if (!rs.length) return s === 'old' || g.pending ? '<span class="sub">قبل بداية الملفين</span>' : g.type === 'reversal' ? '<span class="sub">قيد وعكسه في الطرف الآخر</span>' : '<span class="miss">' + (bank ? 'لم تظهر في البنك' : 'غير مسجلة') + '</span>';
    const late = rs.every(r => r.date > R.cutoff), ds = [...new Set(rs.map(r => r.date))].sort((a, b) => a - b);
    return M(E.sum(rs)) + '<span class="sub">' + (late ? 'بعد التاريخ، يوم ' : '') + D(ds[0]) + (ds.length > 1 ? ' إلى ' + D(ds[ds.length - 1]) : '') + (bank ? '' : rs.length === 1 ? '، السند ' + esc(rs[0].num) : '، ' + count(rs.length, 'سند', 'سندان', 'سندات', 'سنداً')) + '</span>';
  };
  return '<div class="wrap"><table class="moves"><thead><tr><th>الحركة</th><th>في البنك</th><th>في نتسويت</th><th>النتيجة</th></tr></thead><tbody>' + gs.map(g => { const s = state(g), x = STATE[s]; return '<tr class="tap" data-open="' + g.id + '"><td class="desc"><b>' + esc(subject(g)) + '</b>' + (raw(g) ? '<span class="sub" dir="auto">' + esc(raw(g)) + '</span>' : '') + '<br>' + toggle(g) + '</td><td data-l="في البنك">' + side(g, 'bank') + '</td><td data-l="في نتسويت">' + side(g, 'book') + '</td><td data-l="النتيجة"><span class="tag ' + x[1] + '">' + x[0] + '</span>' + (s === 'act' ? '<span class="sub">' + esc(g.type === 'charges' && ranged() ? 'تُسجل ضمن عمولات الفترة كلها، ومجموعها ' + money(Math.abs(g.effect)) : advice(g)) + '</span>' : s === 'old' || s === 'look' ? '<span class="sub">' + esc(g.why) + '</span>' : '') + '</td></tr>' + detail(g, 4); }).join('') + '</tbody></table></div>';
}function paneSum() {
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
/* اسم الخصم بلغة واضحة */
function feeName(r) {
  const id = r.tid || (r.desc.match(/POS-(\d+)/) || [])[1], at = id === E.VISA_TID ? 'ماكينة الفيزا' : id === E.LINK_TID ? 'روابط الدفع' : id ? 'ماكينة ' + id : '';
  if (r.fee === 'commission') return 'عمولة ' + at;
  if (r.fee === 'vat') return at ? 'ضريبة ' + at : 'ضريبة رسوم أخرى';
  if (r.fee === 'atm') return 'رسوم سحب من الصراف';
  if (r.fee === 'cheque') return 'رسوم شيك راجع';
  return at ? 'رسوم خدمة ' + at : 'رسوم أخرى';
}
function rowsTable(rs) { return '<div class="inner"><table><thead><tr><th>الطرف</th><th>يوم الحركة</th><th>البيان</th><th class="num">المبلغ</th></tr></thead><tbody>' + rs.map(r => '<tr><td>' + face(r) + '</td><td>' + D(r.date) + (r.side === 'bank' && r.txn && r.txn !== r.date ? '<span class="sub">ظهرت في الكشف ' + D(r.txn) + '</span>' : '') + '</td><td class="desc">' + (r.cat === 'fee' ? '<b>' + feeName(r) + '</b><span class="sub" dir="auto">' + esc(r.desc) + '</span>' : words(r)) + '</td><td class="num' + (r.amt < 0 ? ' neg' : '') + '">' + money(r.amt) + '</td></tr>').join('') + '</tbody></table></div>'; }
/* العمولات: ما فات المطابقة السابقة، وما ظهر في البنك بعدها، وما يخص الفترة الجديدة */
function feeParts(rs) {
  const p = R.prevCutoff; if (p == null) return [{ t: 'حتى ' + E.fmtDay(R.cutoff), to: R.cutoff, rs }];
  const seen = r => r.txn > p, P = E.fmtDay(p);
  return [
    { k: 'old', t: 'حتى ' + P + ' (قبل آخر مطابقة)', to: p, rs: rs.filter(r => r.date <= p && !seen(r)) },
    { k: 'slid', t: 'وظهرت في البنك بعد مطابقة ' + P, to: p, rs: rs.filter(r => r.date <= p && seen(r)) },
    { k: 'new', t: 'من ' + E.fmtDay(p + 1) + ' إلى ' + E.fmtDay(R.cutoff), to: R.cutoff, rs: rs.filter(r => r.date > p) }
  ].filter(x => x.rs.length);
}
/* عمولات لم يظهرها البنك إلا بعد تاريخ الإقفال: تدخل في قيد الفترة التالية */
const feeNext = g => g.type === 'charges' && inCut(g.bank).length > 0 && inCut(g.bank).every(r => r.txn > R.cutoff);
function feeDetail(rs) {
  return feeParts(rs).map(x => {
    const m = {}; x.rs.forEach(r => { const k = feeName(r); (m[k] = m[k] || { n: 0, v: 0 }).n++; m[k].v += r.amt; });
    const late = x.rs.every(r => r.txn > x.to), rows = x.rs.slice().sort((a, b) => a.date - b.date);
    return '<section class="part"><h4><span>عمولات لم تُسجل ' + x.t + '</span><span class="num">' + money(Math.abs(E.sum(x.rs))) + '</span></h4>' + (late ? '<p>خصمها البنك عن يوم ' + D(rows[rows.length - 1].date) + '، لكنها لم تظهر في الكشف إلا بعده.</p>' : '') +
      (rows.length <= 8 ? rowsTable(rows) : '<div class="inner"><table><thead><tr><th>النوع</th><th>عدد الخصومات</th><th class="num">المبلغ</th></tr></thead><tbody>' + Object.entries(m).sort((a, b) => a[1].v - b[1].v).map(([k, v]) => '<tr><td>' + k + '</td><td class="num">' + v.n + '</td><td class="num">' + money(Math.abs(v.v)) + '</td></tr>').join('') + '<tr class="sum"><td>المجموع</td><td class="num">' + rows.length + '</td><td class="num">' + money(Math.abs(E.sum(rows))) + '</td></tr></tbody></table></div><details><summary>كل خصم على حدة (' + rows.length + ')</summary>' + rowsTable(rows) + '</details>') + '</section>';
  }).join('');
}
const feeRows = g => (view.tab === 'list' && ranged() ? within(g.bank) : inCut(g.bank));
const inside = g => (g.type === 'charges' ? feeDetail(feeRows(g)) : rowsTable(all(g)) + (g.bank.length && g.book.length && g.why ? '<p>كيف ربطناهما: ' + esc(g.why) + '</p>' : ''));
const toggle = g => '<button class="link" data-open="' + g.id + '" aria-expanded="' + view.open.has(g.id) + '">' + (view.open.has(g.id) ? 'إخفاء' : 'التفاصيل') + '</button>';
const detail = (g, n) => (view.open.has(g.id) ? '<tr class="detail"><td colspan="' + n + '">' + inside(g) + '</td></tr>' : '');

function paneTodo() {
  const L = lines().filter(l => !view.jump || l.t === view.jump), lat = later().filter(g => g.type === 'open');
  let h = '<div class="tools"><select id="jump" aria-label="نوع البند"><option value="">كل الأنواع</option>' + lines().map(l => '<option' + (l.t === view.jump ? ' selected' : '') + '>' + esc(l.t) + '</option>').join('') + '</select><span class="sub">اختر حركة من البنك وما يقابلها من نتسويت لمطابقتها يدوياً.</span></div>';
  if (!L.length) return h + '<p class="empty">لا توجد بنود تحتاج إجراء.</p>';
  h += '<div class="wrap"><table><thead><tr><th></th><th>التاريخ</th><th>البيان</th><th>الإجراء المقترح</th><th>ملاحظة</th><th class="num">الأثر</th></tr></thead><tbody>';
  L.forEach(l => {
    h += '<tr class="sec"><td colspan="5">' + esc(l.t) + '</td><td class="num">' + money(l.v) + '</td></tr>';
    l.gs.sort((a, b) => a.date - b.date).forEach(g => {
      const one = all(g).length === 1, r = all(g)[0];
      h += '<tr><td>' + (one ? box(r) : '') + '</td><td>' + D(g.date) + '</td><td class="desc">' + (one ? face(r) + ' ' + words(r) : g.type === 'machine' ? 'تسوية ' + esc(g.label) + ' ' + g.days.map(D).join(' و') + '<span class="sub">البنك ' + M(E.sum(g.bank)) + '، نتسويت ' + M(E.sum(g.book)) + ' في ' + g.book.length + ' سند</span>' + toggle(g) : g.type === 'charges' ? inCut(g.bank).length + ' خصم عمولة وضريبة ورسوم ' + toggle(g) : (g.bank[0] ? face(g.bank[0]) + ' ' + words(g.bank[0]) + '<br>' : '') + (g.book[0] ? face(g.book[0]) + ' ' + words(g.book[0]) : '') + (all(g).length > 2 ? '<br>' + toggle(g) : '')) + '</td><td class="desc">' + esc(g.type === 'charges' ? advice(g) : g.action || g.why) + (one || g.type === 'charges' ? '' : '<br><button class="link" data-split="' + g.id + '">فك المطابقة</button>') + '</td><td>' + noteBox(g) + '</td><td class="num' + (g.effect < 0 ? ' neg' : '') + '">' + money(g.effect) + '</td></tr>' + detail(g, 6);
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
  if (ch && !feeNext(ch)) {
    const p = feeParts(inCut(ch.bank)), slid = p.find(x => x.k === 'slid'), book = (rs, to, more) => add(to, 'مصروف عمولات بنكية', bankAc, -E.sum(rs), 'عمولات بنك مسقط وضريبتها ورسومها للفترة من ' + E.fmtDay(Math.min(...rs.map(r => r.date))) + ' إلى ' + E.fmtDay(Math.max(...rs.map(r => r.date))) + more);
    p.filter(x => x.k === 'old').forEach(x => book(x.rs, x.to, ''));
    const rest = p.filter(x => x.k !== 'old').flatMap(x => x.rs);
    if (rest.length) book(rest, R.cutoff, slid && slid.rs.length < rest.length ? '، منها ' + money(-E.sum(slid.rs)) + ' ظهرت في البنك بعد مطابقة ' + E.fmtDay(slid.to) : '');
  }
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
  const ok = await ask('اعتماد المطابقة حتى ' + E.fmtDay(R.cutoff), (S.draft.redo ? 'تحل محل المطابقة المعتمدة لنفس التاريخ، وتُحفظ المعالجات في السجل.' : 'تُحفظ في سجل مرسى، ويصبح هذا آخر تاريخ مطابق.') + (due().length ? ' يبقى ' + count(due().length, 'بند واحد', 'بندان', 'بنود', 'بنداً') + ' بلا معالجة، ويمكنك تحديثها بعد تسجيلها في نتسويت.' : '') + (Math.abs(un) > 50 ? ' يوجد فرق افتتاحي غير مفسَّر قدره ' + money(un) + ' ويبقى ظاهراً حتى تفسيره.' : ''), 'اعتماد');
  if (!ok || busy) return;
  const d = S.draft, st = E.approve(R, d.bank, d.book, before(), d.notes), old = d.redo ? last() : null, was = old && story1(S.history.length - 1);
  st.account = d.bank.account; st.summary = { open: n, at: new Date().toLocaleDateString('en-GB'), by: user.name || '' }; st.draft = Object.assign({}, d); delete st.draft.redo; delete st.draft.newBook;
  if (was) { const had = hadBook(old); st.fixed = was.done.concat(was.left).map(t => Object.assign({}, t, { cure: t.cure ? cure(t, new Set(), true) && t.cure : cure(t, had, true) })).filter(t => t.cure); }
  if (!await locked(() => Store.approve(st, E.iso(st.cutoff)))) return;
  if (old) S.history.pop(); S.history.push(st); S.draft = null; R = null; cut = ''; render(); scrollTo(0, 0); toast(old ? 'حُدّثت المطابقة وحُفظت في مرسى' : 'اعتُمدت المطابقة وحُفظت في مرسى');
}
async function undo() {
  const l = last(); if (!l || !await ask('إلغاء اعتماد ' + E.fmtDay(l.cutoff), 'تُحذف من السجل وتعود مفتوحة للتعديل كما كانت قبل الاعتماد.' + (S.draft && (S.draft.bank || S.draft.book) ? ' الملفات المرفوعة الآن ستُزال من الشاشة.' : ''), 'إلغاء الاعتماد') || busy) return;
  if (!await locked(() => Store.undo(E.iso(l.cutoff), l.draft))) return;
  S.history.pop(); S.draft = l.draft || null; if (S.draft && S.draft.run) run(); render();
}
function openPast(i) {
  past = i; view.tab = 'home'; view.st = ''; view.open.clear(); view.jump = ''; run(); render(); scrollTo(0, 0);
  const p = S.history[i]; if (R.bankBal !== p.bankBal || R.bookBal !== p.bookBal) toast('تنبيه: العرض لا يطابق الأرصدة المعتمدة');
}
function closePast() { past = -1; R = null; view.tab = 'home'; view.st = ''; view.open.clear(); view.jump = ''; if (S.draft && S.draft.run) run(); render(); scrollTo(0, 0); }
const stampName = () => new Date().toISOString().slice(0, 10);
function backup() { download(new Blob([JSON.stringify({ app: 'nassayem-muscat', v: 1, state: S })], { type: 'application/json' }), 'نسخة مطابقة بنك مسقط ' + stampName() + '.json'); }
async function restore(f) {
  let j; try { j = JSON.parse(await f.text()); if (j.app !== 'nassayem-muscat' || !j.state || !Array.isArray(j.state.history)) throw 0; } catch (e) { error = 'هذا الملف ليس نسخة احتياطية من هذا النظام'; render(); return; }
  if (S.history.length || !await ask('استيراد النسخة', 'تُضاف ' + count(j.state.history.length, 'مطابقة واحدة', 'مطابقتان', 'مطابقات', 'مطابقة') + ' إلى سجل مرسى.', 'استيراد')) return;
  if (await locked(async () => { for (const st of j.state.history) { await Store.approve(st, E.iso(st.cutoff)); S.history.push(st); } })) toast('استُوردت النسخة إلى مرسى');
  render();
}

/* ---------- تصدير إكسل ---------- */
/* الملف المعتمد: بنفس نموذج رئيس الحسابات */
async function form() {
  await lib('muscat/lib/exceljs-4.4.0.min.js', 'ExcelJS');
  const m = Sheet.model(E, R, doc(), { note: g => [(doc().notes || {})[key(g)], track(g).note].filter(Boolean).join('. ') });
  return Sheet.build(ExcelJS, E, m).xlsx.writeBuffer();
}
async function give(t, make, file) {
  t.disabled = true;
  try { download(new Blob([await make()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), file); toast('صُدّر ملف الإكسل'); }
  catch (x) { console.error(x); toast('تعذّر إنشاء ملف الإكسل'); }
  t.disabled = false;
}
/* تقرير النظام التفصيلي */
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
  const say = g => (g.type === 'machine' ? 'تسوية ' + g.label + ' ' + g.days.map(E.fmtDay).join(' و') : g.type === 'charges' ? inCut(g.bank).length + ' خصم عمولة وضريبة ورسوم' : all(g).slice(0, 4).map(txt).join('\n'));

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

  const s2 = sheet('بنود التسوية', T, ['النوع', 'التاريخ', 'البيان', 'مبلغ البنك', 'مبلغ نتسويت', 'الإجراء المقترح', 'الأثر', 'المسؤول', 'المتابعة', 'ملاحظة'], [28, 13, 62, 15, 15, 46, 15, 16, 24, 28]);
  const cutSum = rs => E.sum(rs.filter(r => r.date <= R.cutoff));
  nd.forEach(([t, g]) => { const n = s2.rowCount + 1; s2.addRow([t, dt(g.date), say(g), v(cutSum(g.book) + g.effect), v(cutSum(g.book)), g.type === 'charges' ? advice(g) : g.action || g.why, { formula: 'D' + n + '-E' + n, result: v(g.effect) }, state(g) === 'act' && latest() ? owner(g) : '', state(g) === 'act' && latest() ? STEP[track(g).st || 'new'] : '', [(doc().notes || {})[key(g)], track(g).note].filter(Boolean).join('. ')]); });
  dress(s2, [4, 5, 7], [2]); s2.autoFilter = 'A3:J3';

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
  if (e.target.closest('.follow') && !e.target.closest('button')) return;
  const t = e.target.closest('button,tr[data-jump],input,[data-open]'); if (!t || busy || (t.tagName === 'INPUT' && !t.dataset.id)) return;
  if (t.classList.contains('tap') && String(getSelection())) return; // تحديد نص للنسخ لا يفتح التفاصيل
  if (t.dataset.log) { const c = +t.dataset.log, y = scrollY; shownPast[shownPast.has(c) ? 'delete' : 'add'](c); render(); scrollTo(0, y); return; }
  if (t.dataset.past) { openPast(+t.dataset.past); return; }
  if (past >= 0 && (t.dataset.split || t.dataset.id)) return;
  if (t.dataset.tab) { if (t.dataset.tab !== view.tab) view.open.clear(); view.tab = t.dataset.tab; view.jump = ''; view.q = ''; if (t.dataset.st !== undefined) view.st = t.dataset.st; render(); return; }
  if (t.dataset.jump) { const mach = /^فروق تسوية/.test(t.dataset.jump); view.tab = mach ? 'mach' : 'todo'; view.jump = mach ? '' : t.dataset.jump; render(); return; }
  if (t.dataset.id) { view.sel[t.checked ? 'add' : 'delete'](t.dataset.id); dock(); return; }
  if (t.dataset.open) { const i = +t.dataset.open; view.open[view.open.has(i) ? 'delete' : 'add'](i); const y = scrollY; render(); scrollTo(0, y); return; }
  if (t.dataset.split) { const ids = all(R.groups.find(g => g.id === +t.dataset.split)).map(r => r.id); drop(ids); S.draft.manual.open.push(...ids); view.open.clear(); redo('فُكّت المطابقة، والحركات الآن في «يحتاج إجراء»'); return; }
  if (t.dataset.send) { const g = byG(t.dataset.send); send([g], owner(g)); return; }
  if (t.dataset.who) { send(due().filter(g => owner(g) === t.dataset.who), t.dataset.who); return; }
  switch (t.dataset.a) {
    case 'digest': { const d = R ? digestText(digest()) : onLast(() => digestText(digest())); if (d) share(d); break; }
    case 'back': closePast(); break;
    case 'allDays': view.from = view.to = ''; render(); break;
    case 'reload': location.reload(); break;
    case 'pick': pickFiles(); break;
    case 'begin': begin(); break;
    case 'new': S.draft.run = false; R = null; cut = E.iso(S.draft.cutoff); save(); render(); break;
    case 'print': view.tab = 'sum'; render(); window.print(); break;
    case 'xlsx': give(t, form, Sheet.name(E, R.cutoff)); break;
    case 'xlsx2': give(t, excel, 'تقرير تفصيلي بنك مسقط ' + E.iso(R.cutoff) + '.xlsx'); break;
    case 'approve': approve(); break;
    case 'undo': undo(); break;
    case 'renew': renew(); break;
    case 'norenew': S.draft = null; cut = ''; error = ''; save(); render(); break;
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
  else if (t.id === 'mq') { view.q = t.value; $('#moves').innerHTML = moves(); }
  else if (t.id === 'from' || t.id === 'to') { view[t.id] = /^20\d\d-/.test(t.value) ? t.value : ''; $('#moves').innerHTML = moves(); }
  else if (t.id === 'conf') { view.conf = t.value; $('#mlist').innerHTML = matchList(); }
  else if (t.id === 'jump') { view.jump = t.value; render(); }
  else if (t.dataset.note !== undefined && past < 0) { S.draft.notes[t.dataset.note] = t.value; save(); }
});
document.addEventListener('change', e => {
  const t = e.target; if (!t.dataset.f || !R) return;
  const g = byG(t.dataset.g), v = t.value.trim(); follow(g, { who: owner(g), [t.dataset.f]: v });
  if (t.dataset.f === 'who') { const y = scrollY, at = document.activeElement && document.activeElement.dataset; const f = at && at.f, id = at && at.g; render(); scrollTo(0, y); if (f && id) { const n = $('[data-f="' + f + '"][data-g="' + id + '"]'); if (n) n.focus(); } }
});
['dragover', 'dragleave', 'drop'].forEach(n => document.addEventListener(n, e => {
  e.preventDefault(); const on = n === 'dragover'; document.querySelectorAll('.face').forEach(f => f.classList.toggle('over', on));
  if (n === 'drop' && e.dataTransfer.files.length && !(S.draft && S.draft.run) && past < 0 && !stop && !busy) take([...e.dataTransfer.files]);
}));

Store.open().then(s => {
  user = s.user; S = { history: s.history, draft: s.draft, track: s.track || {} }; const d = S.draft, l = last();
  if (d && d.redo && (!l || d.redo !== l.cutoff || S.history.length < 2)) { delete d.redo; d.run = false; }
  if (d && d.run && l && !d.redo && d.cutoff <= l.cutoff) d.run = false;
  if (d && d.run) run(); else if (d && d.bank && d.book) cut = E.iso(d.redo || suggest(d));
  pill('', S.draft ? 'لديك مسودة لم تُعتمد بعد' : 'متصل بمرسى');
}).catch(e => { console.error(e); stop = e; pill('', ''); }).then(render);
})();

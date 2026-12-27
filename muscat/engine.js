/* محرك مطابقة بنك مسقط — نسائم صلالة
   كل المبالغ أعداد صحيحة بالبيسة (1 ريال = 1000 بيسة) حتى لا تظهر فروق كسور.
   الثابت الذي يحكم كل شيء:
   رصيد البنك − رصيد الشركة = الفرق الافتتاحي + مجموع أثر كل المجموعات حتى تاريخ الإقفال */
(function (root) {
'use strict';
const DAY = 86400000;
const milli = v => Math.round(Number(v) * 1000);
const AR = '٠١٢٣٤٥٦٧٨٩';
const latin = s => String(s == null ? '' : s).replace(/[٠-٩]/g, d => AR.indexOf(d)).replace(/[\u200b-\u200f\u202a-\u202e\u00a0]/g, ' ');
const day = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / DAY);
const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
const fromIso = s => { const p = s.split('-').map(Number); return day(p[0], p[1], p[2]); };
const fmtDay = n => { const p = iso(n).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };

/* ---------- قراءة الملفات ---------- */
function parseDay(cell) {
  if (!cell || cell.v == null || cell.v === '') return null;
  const v = cell.v;
  if (v instanceof Date) return Math.floor((v.getTime() + 12 * 3600000) / DAY);
  if (typeof v === 'number') return v > 20000 && v < 80000 ? Math.floor(v) - 25569 : null;
  const s = latin(v).trim();
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m && +m[2] <= 12) return day(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  return m ? day(+m[1], +m[2], +m[3]) : null;
}
function parseAmount(cell) {
  if (!cell || cell.v == null || cell.v === '') return null;
  if (typeof cell.v === 'number') return milli(cell.v);
  const s = latin(cell.v).replace(/[,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  return /^-?\d+(\.\d+)?$/.test(s) ? milli(s) : null;
}
const text = c => (c && c.v != null ? latin(c.v).replace(/\s+/g, ' ').trim() : '');

function grid(XLSX, ws) {
  const r = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  return { rows: r.e.r + 1, cols: Math.min(r.e.c + 1, 40), at: (i, j) => ws[XLSX.utils.encode_cell({ r: i, c: j })] };
}
function findHeader(g, tests) {
  for (let i = 0; i < Math.min(g.rows, 40); i++) {
    const map = {};
    for (let j = 0; j < g.cols; j++) {
      const t = text(g.at(i, j)).toLowerCase();
      if (!t) continue;
      for (const k in tests) if (map[k] === undefined && tests[k].test(t)) { map[k] = j; break; }
    }
    if (Object.keys(tests).every(k => map[k] !== undefined)) return { row: i, map };
  }
  return null;
}
const BANK_H = {
  txn: /^تاريخ المعاملة|^transaction date|^txn date/, val: /^تاريخ القيد|^تاريخ القيمة|^value date|^posting date/,
  desc: /^وصف|^الوصف|^description|^narration|^particulars/, dr: /^دين$|^سحب|^debit|^withdrawal/,
  cr: /^مدين$|^إيداع|^دائن$|^credit|^deposit/, bal: /الرصيد|balance/
};
const BOOK_H = { date: /^date$|^التاريخ$/, num: /^number$|^الرقم$/, pay: /^payment$|^decrease$|^المدفوعات$/, dep: /^deposit$|^increase$|^الإيداع$/, bal: /^balance$|^الرصيد$/ };

/* يعرف نوع الملف من محتواه لا من اسمه، ويفتش كل الأوراق */
function detect(XLSX, wb) {
  const out = [];
  for (const name of wb.SheetNames) {
    const g = grid(XLSX, wb.Sheets[name]);
    const b = findHeader(g, BANK_H); if (b) { out.push({ kind: 'bank', name, g, h: b }); continue; }
    const k = findHeader(g, BOOK_H); if (k) out.push({ kind: 'book', name, g, h: k });
  }
  return out;
}
function fail(msg) { const e = new Error(msg); e.user = true; throw e; }

function readBank(src) {
  const { g, h } = src, m = h.map, rows = [], problems = [];
  let account = '';
  for (let i = 0; i < h.row; i++) for (let j = 0; j < g.cols; j++) { const a = text(g.at(i, j)).match(/OM\d{10,}/); if (a) account = a[0]; }
  for (let i = h.row + 1; i < g.rows; i++) {
    const t = parseDay(g.at(i, m.txn)), v = parseDay(g.at(i, m.val));
    const dr = parseAmount(g.at(i, m.dr)) || 0, cr = parseAmount(g.at(i, m.cr)) || 0, bal = parseAmount(g.at(i, m.bal));
    const d = text(g.at(i, m.desc));
    if (t == null && v == null) { if (dr || cr) problems.push('السطر ' + (i + 1) + ' في كشف البنك فيه مبلغ بلا تاريخ مقروء'); continue; }
    if (!dr && !cr) { if (d) problems.push('السطر ' + (i + 1) + ' في كشف البنك بلا مبلغ: ' + d.slice(0, 50)); continue; }
    rows.push({ side: 'bank', line: i + 1, txn: t == null ? v : t, date: v == null ? t : v, desc: d, amt: Math.abs(cr) - Math.abs(dr), bal });
  }
  if (!rows.length) fail('لم أجد حركات في كشف البنك. تأكد أنك صدّرت كشف «My Transactions» بصيغة إكسل.');
  // بعض الكشوف تأتي من الأحدث إلى الأقدم: نختار الاتجاه الذي يتسلسل فيه الرصيد
  const breaks = a => { let n = 0; for (let i = 1; i < a.length; i++) if (a[i].bal != null && a[i - 1].bal != null && a[i - 1].bal + a[i].amt !== a[i].bal) n++; return n; };
  const rev = rows.slice().reverse();
  const list = breaks(rev) < breaks(rows) ? rev : rows;
  for (let i = 1; i < list.length; i++)
    if (list[i].bal != null && list[i - 1].bal != null && list[i - 1].bal + list[i].amt !== list[i].bal)
      problems.push('الرصيد الجاري في كشف البنك لا يتسلسل عند السطر ' + list[i].line + ' (قد تكون حركة محذوفة أو معدّلة)');
  if (list[0].bal == null) fail('عمود «الرصيد الجاري» فارغ في كشف البنك، ولا يمكن المطابقة بدونه.');
  stamp(list, r => [r.txn, r.date, r.amt, r.desc].join('|'));
  return { account, rows: list, open: list[0].bal - list[0].amt, close: list[list.length - 1].bal, problems };
}

function readBook(src) {
  const { g, h } = src, m = h.map, rows = [], problems = [];
  let title = '';
  for (let i = 0; i < h.row; i++) { const t = text(g.at(i, 0)); if (/register/i.test(t)) title = t; }
  let sub = {}; // السطر الثاني من العنوان: Type / Account / Memo
  for (let j = 0; j < g.cols; j++) { const t = text(g.at(h.row + 1, j)).toLowerCase(); if (t === 'type' || t === 'account' || t === 'memo') sub[t] = j; }
  if (sub.memo === undefined || sub.type === undefined) fail('سجل نتسويت لا يحتوي سطر «Type / Account / Memo». صدّر السجل من Register مباشرة دون تعديل.');
  let open = null;
  for (let i = h.row + 2; i < g.rows; i++) {
    const d = parseDay(g.at(i, m.date));
    if (d == null) continue;
    const pay = parseAmount(g.at(i, m.pay)) || 0, dep = parseAmount(g.at(i, m.dep)) || 0;
    if (open == null) {
      const bc = g.at(i, m.bal), f = bc && bc.f ? String(bc.f).match(/^=?(-?\d+(?:\.\d+)?)[+\-][A-Z]+\d+/) : null;
      if (f) open = milli(f[1]);
      else { const b = parseAmount(bc); if (b != null) open = b - dep + pay; }
    }
    const next = i + 1 < g.rows && parseDay(g.at(i + 1, m.date)) == null;
    rows.push({
      side: 'book', line: i + 1, date: d, num: text(g.at(i, m.num)), payee: text(g.at(i, m.num + 1)),
      type: next ? text(g.at(i + 1, sub.type)) : '', acct: next && sub.account !== undefined ? text(g.at(i + 1, sub.account)) : '',
      memo: next ? text(g.at(i + 1, sub.memo)) : '', amt: dep - pay
    });
    if (!pay && !dep) problems.push('القيد ' + text(g.at(i, m.num)) + ' في سجل نتسويت مبلغه صفر');
  }
  if (!rows.length) fail('لم أجد قيوداً في سجل نتسويت.');
  if (open == null) fail('لم أستطع قراءة الرصيد الافتتاحي من عمود Balance في سجل نتسويت.');
  stamp(rows, r => [r.num, r.date, r.amt, r.memo].join('|'));
  return { title, rows, open, close: open + rows.reduce((s, r) => s + r.amt, 0), problems };
}
/* بصمة لكل حركة، مع عدّاد للحركات المتطابقة تماماً حتى لا تضيع إحداها */
function stamp(rows, key) { const n = {}; rows.forEach(r => { const k = key(r); n[k] = (n[k] || 0) + 1; r.id = (r.side === 'bank' ? 'b:' : 'k:') + k + '#' + n[k]; }); }

/* ---------- فهم كل حركة ---------- */
const RX = {
  visa: /visa|فيز/i, link: /رابط|\blink\b|website|عبر الموقع/i, fee: /عمول[اةه]/, reverse: /عكس|مكرر|يخص|الغاء|إلغاء/, dhofar: /ظفار|dhofar/i
};
function tagBank(r) {
  const d = r.desc; let m;
  if ((m = d.match(/^Merchant Settlement POS-(\d+)/i))) { r.cat = 'settle'; r.tid = m[1]; }
  else if (/^Merchant Settlement Commi/i.test(d)) { r.cat = 'fee'; r.fee = 'commission'; r.tid = (d.match(/POS-(\d+)/) || [])[1]; }
  else if (/Value Added Tax/i.test(d)) { r.cat = 'fee'; r.fee = 'vat'; r.tid = (d.match(/POS-(\d+)/) || [])[1]; }
  else if (/^ATM Cash withdrawal in/i.test(d) && r.amt > -2000 && r.amt < 0) { r.cat = 'fee'; r.fee = 'atm'; }
  else if (/charge|\bfees?\b|commission/i.test(d) && r.amt < 0) { r.cat = 'fee'; r.fee = /cheque|chq/i.test(d) ? 'cheque' : 'other'; }
  else if (/Massarah/i.test(d)) r.cat = 'massarah';
  else if (/^Easy Deposit/i.test(d)) { r.cat = 'cdm'; r.who = (d.match(/\d\d:\d\d:\d\d (.+?) CDM/) || [])[1]; }
  else if (/^ATM Cash Withdrw/i.test(d)) r.cat = 'atm';
  else if (/^POS /i.test(d)) r.cat = 'card';
  else if (/Chq No/i.test(d)) { r.cat = 'cheque'; r.chq = String(+((d.match(/Chq No\/PO (\d+)/) || [])[1] || 0)); }
  else if (/^ACH/i.test(d)) r.cat = 'ach';
  else if (/^SWIFT/i.test(d)) r.cat = 'swift';
  else r.cat = 'transfer';
  if (!r.who && r.cat === 'transfer') r.who = (d.match(/^Transfer (.+?) LFT/) || [])[1];
}
/* التاريخ المكتوب في البيان أدق من تاريخ القيد: يوم وشهر بأي ترتيب، والأقرب لتاريخ القيد يفوز */
function memoDays(memo, near) {
  const out = [], y = +iso(near).slice(0, 4);
  const re = /(\d{1,2})\s*[\/\\_.\-]+\s*0?(\d{1,2})(?:\s*[\/\\_.\-|ى]*\s*(20\d\d|2\d)(?!\d))?/g; let m;
  while ((m = re.exec(memo))) {
    const a = +m[1], b = +m[2], opts = [];
    // السنة تُكتب خطأً كثيراً، لذلك نستخدم سنة القيد ونعالج انتقال ديسمبر/يناير
    for (const yy of [y, y - 1]) { if (b >= 1 && b <= 12 && a >= 1 && a <= 31) opts.push(day(yy, b, a)); if (!m[3] && a >= 1 && a <= 12 && b >= 1 && b <= 31) opts.push(day(yy, a, b)); }
    const best = opts.filter(d => d <= near + 3 && d >= near - 120).sort((p, q) => Math.abs(p - near) - Math.abs(q - near))[0];
    if (best !== undefined) out.push(best);
  }
  return out;
}
const MONTHS = ['يناير', 'فبراير', 'مارس', '[اأ]بريل', 'مايو', 'يونيو', 'يوليو', '[اأ]غسطس', 'سبتمبر', '[اأ]كتوبر', 'نوفمبر', 'ديسمبر'].map(x => new RegExp(x));
function monthSpan(s, date) { const i = MONTHS.findIndex(x => x.test(s)); if (i < 0) return []; let y = +iso(date).slice(0, 4); if (day(y, i + 1, 1) > date) y--; return [day(y, i + 1, 1), (i === 11 ? day(y + 1, 1, 1) : day(y, i + 2, 1)) - 1]; }
function tagBook(r) {
  const s = r.memo;
  r.kind = RX.fee.test(s) && r.amt < 0 ? 'fee' : RX.visa.test(s) && r.amt > 0 && !RX.reverse.test(s) && !/(تحويل|تحول|حوالة|حواله)\s*(بنكي\S*)?\s*عبر\s*(الحساب|بنك مسقط)/.test(s) ? 'visa' : RX.link.test(s) && r.amt > 0 && !RX.reverse.test(s) ? 'link' : 'other';
  let ds = memoDays(s, r.date); if (r.kind === 'fee' && !ds.length) ds = monthSpan(s, r.date); r.memoDates = ds;
  const near = ds.filter(d => Math.abs(d - r.date) <= 10);
  r.eff = near.length ? near[near.length - 1] : r.date;
  if (ds.length && ds.every(d => d < r.date - 10)) r.old = Math.max.apply(null, ds);
  // مرجع من 9 أرقام يبدأ بـ7 = حوالة مباشرة إلى الحساب، وغيره يصل عادة ضمن تسوية الروابط
  r.direct = /(^|\D)7\d{8}(\D|$)/.test(s);
  r.linkish = !r.direct && /(^|\D)\d{6}(\D|$)/.test(s);
  if (r.kind === 'visa') {
    const c = s.replace(/\d{1,2}\s*[\/\\_.\-]+\s*\d{1,2}[\/\\_.\-\s|ى]*\d{0,5}/g, ' ').replace(/RNSNS\d+/g, ' ');
    const m = c.match(/(?:no\.?\s*[\/.]?|ref\s*|رقم\s*|#)0*(\d{3,})(?!\s*(?:ايه|بي|[AB]\b|night|يوم))\s*(?=#|\D|$)/gi) || [];
    const v = m.map(x => +(x.match(/(\d+)\D*$/) || [])[1]).filter(x => x > 0);
    const z = (c.match(/(?:^|\D)(0{2,}\d{3,})/) || [])[1];
    r.slip = z ? +z : /no|ref/i.test(c) && v.length ? v[v.length - 1] : /فيز[اةه]ء?\s*رقم/.test(c) && v.length ? v[v.length - 1] : undefined;
  }
}
const norm = s => String(s || '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\b(AL|BIN|MOHAMMED|MOHAMED|ALI|AHMED|SAID|SALIM|SALEM|LLC|CUS)\b/g, ' ').split(/\s+/).filter(w => w.length > 3);
/* دليل: مرجع مشترك بين البيان ووصف البنك */
function evidence(b, k, learned) {
  let e = 0; const why = [];
  const D = b.desc.toUpperCase(), M = (k.memo + ' ' + k.num).toUpperCase();
  const toks = (M.match(/[A-Z0-9]{4,}/g) || []).filter(t => /\d/.test(t) && !/^20\d\d$/.test(t) && !/^(PMTNS|JVNS|RNSNS|CUS)/.test(t));
  const flat = D.replace(/O/g, '0');
  if (toks.some(t => t.length >= 5 && flat.includes(t.replace(/O/g, '0')))) { e += 12; why.push('مرجع مشترك'); }
  if (b.chq && b.chq !== '0' && M.replace(/\b0+/g, '').includes(b.chq)) { e += 12; why.push('رقم الشيك'); }
  if (b.cat === 'massarah' && /مسرة|MASSARAH/.test(M)) { e += 5; why.push('مسرة'); }
  if (/BOOKING\.COM/.test(D) && /بوكنج|BOOKING/.test(M)) { e += 5; why.push('بوكنج'); }
  if (/ONEIC/.test(D) && /كهرباء|مياه|ماء/.test(M)) { e += 4; why.push('كهرباء ومياه'); }
  if (b.cat === 'atm' && /سحب نقدي/.test(M)) { e += 4; why.push('سحب نقدي'); }
  const names = norm(b.who || (/^(ach|swift)$/.test(b.cat) ? '' : b.desc)), pay = norm(k.payee);
  if (names.length && pay.length && names.some(n => pay.includes(n))) { e += 7; why.push('اسم العميل'); }
  const box = (k.acct.match(/NS-\d+/) || [])[0];
  if (b.who && box && k.type === 'Cheque') {
    const L = learned[b.who]; if (L && L[box]) { e += Math.min(6, 2 + L[box]); why.push('مودِع الصندوق المعتاد'); }
    else if (b.cat === 'cdm') e += 2;
  }
  if (b.cat === 'cdm' && k.type === 'Payment') e -= 2;
  if ((k.kind === 'visa' || k.kind === 'link') && !k.odd) e -= why.includes('اسم العميل') ? 3 : 6; // إيصال ماكينة لا يقابل حوالة إلا بدليل قوي
  if (b.cat === 'transfer' && k.direct) e += 2;
  // تحويل من موظف معتاد على الإيداع لا يقابل سند عميل بمرجع رابط
  if (b.who && k.type === 'Payment' && k.linkish && learned[b.who] && Object.values(learned[b.who]).some(n => n > 1)) e -= 8;
  if (k.type === 'Payment' && k.kind === 'other' && !k.direct && b.cat === 'transfer') e -= 1;
  return { e, why };
}

/* ---------- أدوات ---------- */
/* مطابقة مثلى (Hungarian) لمنع تبادل الحركات المتساوية بالمبلغ */
function assign(cost) {
  const n = cost.length, m = cost[0].length, INF = 1e15;
  const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i; let j0 = 0; const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
    do {
      used[j0] = true; const i0 = p[j0]; let delta = INF, j1 = 0;
      for (let j = 1; j <= m; j++) if (!used[j]) {
        const c = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < minv[j]) { minv[j] = c; way[j] = j0; }
        if (minv[j] < delta) { delta = minv[j]; j1 = j; }
      }
      for (let j = 0; j <= m; j++) if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta;
      j0 = j1;
    } while (p[j0] !== 0);
    do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
  }
  const res = new Array(n).fill(-1);
  for (let j = 1; j <= m; j++) if (p[j]) res[p[j] - 1] = j - 1;
  return res;
}
/* كل المجاميع الجزئية بحجم محدود التي تساوي الهدف */
function subsets(items, target, maxSize, tol, cap) {
  const out = [], L = items.slice(0, 40); let steps = 0;
  (function go(i, left, pick) {
    if (out.length >= cap || steps++ > 200000) return;
    if (pick.length >= 1 && Math.abs(left) <= tol) { out.push(pick.slice()); return; }
    if (pick.length === maxSize) return;
    for (let j = i; j < L.length; j++) { pick.push(L[j]); go(j + 1, left - L[j].amt, pick); pick.pop(); }
  })(0, target, []);
  return out;
}
const sum = a => a.reduce((s, r) => s + r.amt, 0);

/* ---------- المحرك ---------- */
const TOL = 10; // فرق التقريب: البنك 3 خانات والشركة خانتان
const VISA_TID = '571400241030', LINK_TID = '571000021964';

/* قيد عمولات الشهر قد يُحسب بتاريخ القيد أو بتاريخ ظهورها في الكشف. لا نعتمد الثاني إلا إذا أوصل الفرق الافتتاحي إلى الصفر */
function reconcile(input) {
  const a = run(input, 'date'); if (input.prev || Math.abs(a.unexplained) <= 50) return a;
  const b = run(input, 'txn'); return Math.abs(b.unexplained) <= 50 ? b : a;
}
function run(input, feeBy) {
  const { bank, book, cutoff } = input, prev = input.prev || null, manual = input.manual || {};
  const learned = JSON.parse(JSON.stringify((prev && prev.learned) || {}));
  const warnings = [];
  const seen = new Set(prev ? prev.seen : []);
  const fresh = l => l.filter(r => !seen.has(r.id)).map(r => Object.assign({}, r));
  let B = fresh(bank.rows), K = fresh(book.rows);
  if (prev) {
    B = prev.carry.filter(r => r.side === 'bank').map(r => Object.assign({}, r, { carried: true })).concat(B);
    K = prev.carry.filter(r => r.side === 'book').map(r => Object.assign({}, r, { carried: true })).concat(K);
    const min = Math.min.apply(null, book.rows.map(r => r.date)), ids = new Set(book.rows.map(r => r.id));
    prev.lately.filter(r => r.date > min && !ids.has(r.id)).forEach(r => warnings.push({ kind: 'changed', text: 'القيد ' + r.num + ' بتاريخ ' + fmtDay(r.date) + ' ومبلغ ' + (r.amt / 1000).toFixed(3) + ' سبق اعتماده، ثم عُدّل أو حُذف من نتسويت' }));
    K.filter(r => !r.carried && r.date <= prev.cutoff).forEach(r => { r.back = true; });
    const late = K.filter(r => r.back).length;
    if (late) warnings.push({ kind: 'info', text: late + ' قيد أُدخل في نتسويت بتاريخ سابق للمطابقة المعتمدة (' + fmtDay(prev.cutoff) + ')' });
    if (min > prev.cutoff + 1) warnings.push({ kind: 'gap', text: 'سجل نتسويت يبدأ ' + fmtDay(min) + '، وتوجد أيام غير مغطاة بعد آخر مطابقة ' + fmtDay(prev.cutoff) });
    const bmin = Math.min.apply(null, bank.rows.map(r => r.date));
    if (bmin > prev.cutoff + 1) warnings.push({ kind: 'gap', text: 'كشف البنك يبدأ ' + fmtDay(bmin) + '، وتوجد أيام غير مغطاة بعد آخر مطابقة ' + fmtDay(prev.cutoff) });
  }
  const bookMin = Math.min.apply(null, book.rows.map(r => r.date)), bankMin = Math.min.apply(null, bank.rows.map(r => r.txn));
  // الجمعة والسبت يُرحّلان في كشف البنك يوم الأحد (اليوم صفر = خميس)، فالأحد يغطيهما
  const bankStart = bankMin - ((bankMin + 4) % 7 === 0 ? 2 : 0);
  const start = prev ? prev.cutoff + 1 : Math.max(bookMin, bankStart);
  // أول مطابقة وسجل نتسويت يبدأ قبل كشف البنك: القيود الأقدم تدخل في الرصيد الافتتاحي
  const pre = prev ? [] : K.filter(r => r.date < start); pre.forEach(r => { r.pre = true; });
  if (pre.length) { K = K.filter(r => !r.pre); warnings.push({ kind: 'info', text: 'كشف البنك يبدأ ' + fmtDay(bankMin) + ' وسجل نتسويت يبدأ ' + fmtDay(bookMin) + '. طُوبقت الفترة المشتركة من ' + fmtDay(start) + '، وما قبلها (' + pre.length + ' قيداً) دخل في الرصيد الافتتاحي دون فحص' }); }
  B.forEach(tagBank); K.forEach(tagBook); pre.forEach(tagBook);
  const all = new Map(); B.concat(K).forEach(r => all.set(r.id, r));
  const groups = [], know = JSON.parse(JSON.stringify(learned));
  B.filter(b => b.who).forEach(b => { const c = K.filter(k => k.type === 'Cheque' && Math.abs(k.amt - b.amt) <= TOL && Math.abs(k.date - b.date) <= 1 && /NS-\d+/.test(k.acct)); if (c.length === 1) { const x = c[0].acct.match(/NS-\d+/)[0], L = know[b.who] = know[b.who] || {}; L[x] = (L[x] || 0) + 1; } });
  function add(type, bs, ks, conf, why) {
    const g = { type, bank: bs, book: ks, conf, why: why || '' };
    bs.concat(ks).forEach(r => { r.g = g; }); groups.push(g); return g;
  }
  const pick = ids => ids.map(i => all.get(i)).filter(r => r && !r.g);

  /* 0) قرارات المستخدم أولاً، ولا يغيّرها المحرك */
  (manual.groups || []).forEach(ids => { const rs = pick(ids); if (rs.length) add('manual', rs.filter(r => r.side === 'bank'), rs.filter(r => r.side === 'book'), 'manual', 'مطابقة يدوية'); });
  (manual.prior || []).forEach(id => { const r = pick([id])[0]; if (r) add('prior', r.side === 'bank' ? [r] : [], r.side === 'book' ? [r] : [], 'manual', 'حدده المستخدم كبند يخص الفترة السابقة'); });
  const locked = new Set(manual.open || []); // حركات فكّ المستخدم مطابقتها
  const isFree = r => !r.g && !locked.has(r.id);
  const pins = {}; B.concat(K).filter(r => r.pin && !r.g).forEach(r => { (pins[r.pin.key] = pins[r.pin.key] || []).push(r); });
  Object.values(pins).forEach(rs => { const free = rs.filter(r => !r.g && !locked.has(r.id)); if (free.length === rs.length) { const q = rs[0].pin, g = add(q.type, rs.filter(r => r.side === 'bank'), rs.filter(r => r.side === 'book'), q.conf, q.why); g.label = q.label; g.days = q.days; g.tid = q.tid; } });

  /* 0ب) البنك عكس الحركة بنفسه: نفس المرجع ومبلغ معاكس */
  B.filter(r => isFree(r) && /\bReversal\b/i.test(r.desc)).forEach(r => { const ref = (r.desc.match(/([A-Z]{2,}\d[A-Z0-9]{7,})\s*$/i) || [])[1]; const o = ref && B.find(x => x !== r && isFree(x) && x.amt === -r.amt && x.desc.includes(ref)); if (o) add('reversal', [o, r], [], 'sure', 'البنك عكس الحركة بنفس المرجع'); });

  /* 1) عكوسات داخل نتسويت تذكر رقم السند الأصلي */
  const byNum = {}; K.forEach(r => { const d = (r.num.match(/(\d{4,})$/) || [])[1]; if (d) (byNum[+d] = byNum[+d] || []).push(r); });
  K.filter(r => isFree(r) && RX.reverse.test(r.memo)).forEach(r => {
    for (const t of (r.memo.match(/\d{4,6}/g) || [])) {
      const o = (byNum[+t] || []).find(x => isFree(x) && x !== r && x.amt === -r.amt);
      if (o) { add('reversal', [], [o, r], 'sure', 'قيد وعكسه حسب رقم السند'); break; }
    }
  });

  const r_used = new Set();
  const near = (a, b, w) => Math.min(Math.abs(a.date - b.date), Math.abs((a.eff || a.date) - (b.eff || b.date))) <= w;
  K.filter(r => isFree(r) && RX.reverse.test(r.memo) && r.amt !== 0).forEach(r => {
    const o = K.find(x => isFree(x) && x !== r && x.amt === -r.amt && !RX.reverse.test(x.memo) && (r.memoDates.includes(x.date) || r.memoDates.includes(x.eff)));
    if (o) { add('reversal', [], [o, r], 'likely', 'قيد عكس بنفس المبلغ ويذكر تاريخ السند'); return; }
    for (const n of (r.memo.match(/\d{4,6}/g) || [])) { const s = (byNum[+n] || []).find(x => x !== r && Math.abs(r.amt) < Math.abs(x.amt) && (x.kind === 'visa' || x.kind === 'link')); if (s) { r.kind = s.kind; r.eff = s.eff; r.fix = s.num; break; } }
  });
  // بند معلّق من مطابقة سابقة سوّاه قيد جديد
  K.filter(r => isFree(r) && r.carried && r.date <= prev.cutoff).forEach(x => { const nums = x.memo.match(/\d{3,}/g) || []; const o = K.find(r => isFree(r) && !r.carried && r.type !== 'Payment' && r.amt === -x.amt && (RX.reverse.test(r.memo) || (r.memo.match(/\d{3,}/g) || []).some(n => !/^20\d\d$/.test(n) && (nums.includes(n) || x.num.endsWith(n))))); if (o) add('reversal', [], [x, o], 'likely', 'قيد جديد أقفل بنداً معلقاً من المطابقة السابقة'); });
  B.filter(b => isFree(b) && b.carriedDiff).forEach(b => { const o = K.find(k => isFree(k) && !k.carried && Math.abs(k.amt - b.amt) <= 50 && (Math.abs(k.eff - b.date) <= 3 || RX.reverse.test(k.memo) || k.type === 'Journal')); if (o) add('single', [b], [o], 'likely', 'قيد أقفل فرقاً مرحّلاً'); });
  const slips = K.filter(r => r.slip);
  slips.forEach(r => { r.odd = !slips.some(x => x !== r && Math.abs(x.slip - r.slip) <= 25 && Math.abs(x.date - r.date) <= 6); });

  K.filter(r => r.kind === 'visa' && !r.slip && /(حركة|مرجع|المرجع)\s*(رقم)?\s*:?\s*(?=[A-Z0-9]*\d)(?=[A-Z0-9]*[A-Z])[A-Z0-9]{8,}/i.test(r.memo)).forEach(r => { r.odd = true; });

  /* 2) واحد لواحد: نفس المبلغ، بتوزيع أمثل حسب الدليل ثم التاريخ */
  const single = r => isFree(r) && r.cat !== 'settle' && r.cat !== 'fee';
  function oneToOne(minE, window, kinds) {
    const bs = B.filter(single), ks = K.filter(r => isFree(r) && kinds.includes(r.kind));
    const byAmt = {}; ks.forEach(k => { const c = Math.round(k.amt / 10); (byAmt[c] = byAmt[c] || []).push(k); });
    const cand = b => [-1, 0, 1].reduce((l, o) => l.concat(byAmt[Math.round(b.amt / 10) + o] || []), []).filter(k => Math.abs(k.amt - b.amt) <= TOL);
    const edges = new Map(), nb = new Map();
    bs.forEach(b => {
      const es = [];
      cand(b).forEach(k => {
        const gap = Math.min(Math.abs(k.eff - b.date), Math.abs(k.date - b.date), Math.abs(k.eff - b.txn)), ev = evidence(b, k, know);
        if (gap > (b.carried || k.carried ? Math.max(window, 20) : window) && ev.e < 12) return;
        if (gap > 45 || ev.e < (k.odd && !kinds.includes('other') ? 0 : minE)) return;
        if ((k.kind === 'visa' || k.kind === 'link') && ev.e < 12 && gap > 1) return; // إيصال ماكينة: نفس اليوم أو الذي يليه فقط
        if (!prev && b.date < start && gap > 2) return;
        es.push({ k, gap, ev });
      });
      if (es.length) { edges.set(b, es); es.forEach(e => nb.set(e.k, (nb.get(e.k) || []).concat(b))); }
    });
    // نقسم إلى جزر مترابطة ونحل كل جزيرة على حدة
    const done = new Set();
    for (const b0 of edges.keys()) {
      if (done.has(b0)) continue;
      const cb = [], ck = [], q = [b0]; done.add(b0);
      while (q.length) { const x = q.pop(); if (x.side === 'bank') { cb.push(x); edges.get(x).forEach(e => { if (!done.has(e.k)) { done.add(e.k); q.push(e.k); } }); } else { ck.push(x); nb.get(x).forEach(y => { if (!done.has(y)) { done.add(y); q.push(y); } }); } }
      const NO = 1e6, cost = cb.map(b => { const row = new Array(ck.length + cb.length).fill(NO); edges.get(b).forEach(e => { row[ck.indexOf(e.k)] = e.gap * 3 - e.ev.e * 4 + Math.abs(e.k.amt - b.amt); }); return row; });
      assign(cost).forEach((j, i) => {
        if (j < 0 || j >= ck.length || cost[i][j] >= NO) return;
        const b = cb[i], e = edges.get(b).find(x => x.k === ck[j]);
        const alone = edges.get(b).length === 1 && nb.get(e.k).length === 1;
        const conf = e.ev.e >= 5 || (alone && e.gap <= 4) ? 'sure' : 'likely';
        add('single', [b], [e.k], conf, (e.ev.why.join('، ') || (alone ? 'المبلغ الوحيد المطابق' : 'نفس المبلغ والتاريخ الأقرب')) + (e.gap ? '، فارق ' + e.gap + ' يوم' : ''));
        const box = (e.k.acct.match(/NS-\d+/) || [])[0];
        if (b.who && box && e.k.type === 'Cheque') { const L = learned[b.who] = learned[b.who] || {}; L[box] = (L[box] || 0) + 1; }
      });
    }
  }
  oneToOne(5, 12, ['other', 'visa', 'link']);
  oneToOne(-5, 5, ['other']);
  oneToOne(4, 5, ['visa', 'link']);

  // حوالة خارجية SWIFT تصل بفارق صرف بسيط عن المبلغ المقيد
  B.filter(b => single(b) && b.cat === 'swift').forEach(b => { const c = K.filter(k => isFree(k) && k.kind === 'other' && k.type === 'Payment' && near(k, b, 1) && Math.abs(k.amt - b.amt) <= Math.abs(b.amt) * 0.01); if (c.length === 1) add('near', [b], c, 'diff', 'حوالة خارجية بفارق صرف'); });

  /* 3) حركة وعكسها داخل البنك (شيك راجع) وداخل نتسويت */
  B.filter(r => single(r) && r.chq && r.amt < 0).forEach(r => { const o = B.find(x => single(x) && x.chq === r.chq && x.amt === -r.amt); if (o) add('reversal', [r, o], [], 'sure', 'شيك راجع: خصم ثم إعادة'); });
  K.filter(r => isFree(r) && r.amt < 0).forEach(r => {
    const o = K.find(x => isFree(x) && x.amt === -r.amt && Math.abs(x.date - r.date) <= 15 && x.memo && x.memo === r.memo);
    if (o) add('reversal', [], [o, r], 'sure', 'قيد وعكسه بنفس البيان');
  });

  /* 4) مبلغ واحد مقابل عدة مبالغ */
  function split() {
    K.filter(r => isFree(r) && r.kind === 'other' && (r.amt < 0 || r.type !== 'Payment')).forEach(k => {
      const c = B.filter(b => (single(b) || (isFree(b) && b.fee === 'cheque')) && Math.sign(b.amt) === Math.sign(k.amt) && Math.abs(b.amt) < Math.abs(k.amt) && near(k, b, 3));
      const s = subsets(c, k.amt, 4, TOL, 3).filter(x => x.length > 1);
      if (s.length) { s.sort((a, b) => a.length - b.length); add('split', s[0], [k], s.length === 1 ? 'sure' : 'likely', 'قيد واحد يقابل ' + s[0].length + ' حركات في البنك'); }
    });
    B.filter(single).forEach(b => {
      const c = K.filter(k => isFree(k) && k.kind === 'other' && Math.sign(b.amt) === Math.sign(k.amt) && Math.abs(k.amt) < Math.abs(b.amt) && near(k, b, 2));
      const s = subsets(c, b.amt, 3, TOL, 3).filter(x => x.length > 1 && (x.every(k => k.type !== 'Payment') || x.every(k => k.payee && k.payee === x[0].payee) || (x[0].memo.match(/\d{6,}/g) || []).some(n => x.every(k => k.memo.includes(n)))));
      if (s.length === 1) add('split', [b], s[0], 'likely', 'حركة بنك واحدة تقابل ' + s[0].length + ' قيود');
    });
  }
  split();

  /* 5) تسويات الماكينات اليومية */
  function machine(tid, kind, label) {
    const days = {}, floor = prev ? -Infinity : start;
    B.filter(r => isFree(r) && r.cat === 'settle' && r.tid === tid && r.date >= floor).forEach(r => { (days[r.date] = days[r.date] || { b: [], k: [] }).b.push(r); });
    const keys = () => Object.keys(days).map(Number).sort((a, b) => a - b);
    if (!keys().length) return;
    const lo = keys()[0], hi = keys()[keys().length - 1];
    const mine = r => r.kind === kind || (kind === 'link' && r.kind === 'other' && r.type === 'Payment' && r.amt > 0 && !r.direct && !RX.dhofar.test(r.memo) && !(r.old && r.old < start));
    K.filter(r => isFree(r) && mine(r) && r.eff >= Math.max(lo - 1, floor) && r.eff <= hi).forEach(r => { const d = Math.max(lo, r.eff); (days[d] = days[d] || { b: [], k: [] }).k.push(r); });
    const diff = d => (days[d] ? sum(days[d].b) - sum(days[d].k) : 0), zero = x => Math.abs(x) <= TOL;
    const out = (d, r) => { days[d].k.splice(days[d].k.indexOf(r), 1); };
    const rank = d => { const m = new Map(); const L = days[d].k.filter(r => r.slip).sort((a, b) => a.slip - b.slip); L.forEach((r, i) => m.set(r, [i, L.length - 1 - i])); return m; };
    // أ) رقم فيزا خارج تسلسل الماكينة، أو سند مكرر: يخرج إذا قرّب اليوم من التساوي
    for (const d of keys()) for (const r of days[d].k.slice()) {
      if (diff(d) >= -TOL) break;
      const dup = days[d].k.concat(K.filter(x => isFree(x) && Math.abs(x.date - r.date) <= 5)).find(x => x !== r && x.amt === r.amt && (x.slip ? x.slip === r.slip : (r.memo.match(/\d{5,}/g) || []).some(n => !/^20\d\d/.test(n) && !new RegExp('RNSNS' + n).test(r.memo) && x.memo.includes(n))));
      if ((r.odd || (dup && !dup.dupOf)) && Math.abs(diff(d) + r.amt) < Math.abs(diff(d))) { out(d, r); r.outOf = r.odd ? 'odd' : 'dup'; if (dup) r.dupOf = dup.num; }
    }
    // ب) سند سُجّل بتاريخ اليوم المجاور: يُنقل فقط إذا ساوى يومه الجديد وقرّب يومه القديم من التساوي
    const move = (from, to, s) => s.forEach(r => { out(from, r); days[to].k.push(r); r.moved = true; });
    let again = true, guard = 0;
    while (again && guard++ < 80) {
      again = false;
      search: for (const size of [1, 2, 3]) for (const strict of [true, false]) for (const d of keys()) {
        const need = diff(d); if (need <= TOL || (size === 3 && !strict)) continue;
        for (const o of [d + 1, d - 1, d + 2, d - 2]) {
          if (!days[o] || !days[o].k.length || diff(o) >= -TOL) continue;
          const rk = rank(o), edge = r => (rk.has(r) ? rk.get(r)[o > d ? 0 : 1] : 3);
          const s = subsets(days[o].k.filter(r => r.amt > 0).sort((a, b) => edge(a) - edge(b)), need, size, TOL, 30).filter(x => x.length === size && (strict ? zero(diff(o) + sum(x)) : Math.abs(diff(o) + sum(x)) < Math.abs(diff(o))));
          if (!s.length) continue;
          s.sort((a, b) => a.reduce((n, r) => n + edge(r), 0) - b.reduce((n, r) => n + edge(r), 0));
          move(o, d, s[0]); again = true; break search;
        }
      }
    }
    // ج) سند مكتوب بصيغة أخرى وهو في الحقيقة ضمن تسوية هذا اليوم
    for (const d of keys()) {
      const need = diff(d); if (need <= TOL) continue;
      const inDay = new Set([].concat(...keys().map(x => days[x].k)));
      const pool = K.filter(r => isFree(r) && r.amt > 0 && r.type === 'Payment' && r.kind === 'other' && !(r.old && r.old < start) && Math.abs(r.eff - d) <= 1 && !inDay.has(r));
      const s = subsets(pool, need, 2, TOL, 5).sort((a, b) => a.length - b.length);
      if (s.length && s.filter(x => x.length === s[0].length).length === 1) s[0].forEach(r => { r.moved = true; days[d].k.push(r); });
    }
    // د) أيام متتالية يتعادل فرقها التراكمي تُجمع معاً، والباقي يظهر كفرق يومه
    const ks = keys(); let i = 0;
    while (i < ks.length) {
      let end = i;
      if (!zero(diff(ks[i]))) { let c = diff(ks[i]); for (let j = i + 1; j < ks.length && j < i + 4; j++) { if (zero(diff(ks[j]))) break; c += diff(ks[j]); if (zero(c)) { end = j; break; } } }
      const span = ks.slice(i, end + 1), bs = [].concat(...span.map(d => days[d].b)), kk = [].concat(...span.map(d => days[d].k));
      if (bs.length) {
        const df = sum(bs) - sum(kk), ok = zero(df), mv = kk.some(r => r.moved);
        const g = add('machine', bs, kk, ok ? (mv ? 'likely' : 'sure') : 'diff', ok ? (span.length > 1 ? 'مجموع ' + span.length + ' أيام متتالية متساوٍ' : mv ? 'متساوٍ بعد نقل سند من يوم مجاور' : 'مجموع اليوم متساوٍ') : 'مجموع اليوم غير متساوٍ');
        g.tid = tid; g.label = label; g.days = span;
        if (df > TOL && kind === 'visa') g.missing = gaps(kk);
        if (df > TOL && !prev && span[0] === start) g.edge = true;
        if (df < -TOL) g.suspects = kk.filter(r => Math.abs(r.amt + df) <= TOL).map(r => r.num);
      }
      i = end + 1;
    }
  }
  // أرقام إيصالات ناقصة داخل تسلسل اليوم: أول مكان يُبحث فيه عن السند غير المدخل
  function gaps(list) {
    const have = new Set(K.map(r => r.slip).filter(Boolean)), s = Array.from(new Set(list.filter(r => r.slip && !r.odd).map(r => r.slip))).sort((a, b) => a - b), out = [];
    for (let i = 1; i < s.length; i++) if (s[i] - s[i - 1] <= 6) for (let n = s[i - 1] + 1; n < s[i]; n++) if (!have.has(n)) out.push(n);
    return out;
  }
  const tids = Object.assign({ [VISA_TID]: 'visa', [LINK_TID]: 'link' }, input.machines || {});
  Object.keys(tids).forEach(t => machine(t, tids[t], tids[t] === 'visa' ? 'فيزا' : 'روابط الدفع'));
  new Set(B.filter(r => r.cat === 'settle').map(r => r.tid)).forEach(t => { if (!tids[t]) warnings.push({ kind: 'tid', text: 'ماكينة جديدة في كشف البنك رقمها ' + t + ' وغير معرّفة في النظام' }); });

  /* 6) العمولات: قيد عمولات في نتسويت مقابل عمولات البنك لفترته */
  K.filter(r => isFree(r) && r.kind === 'fee').sort((a, b) => a.date - b.date).forEach(k => {
    const pool = B.filter(r => isFree(r) && r.cat === 'fee' && (prev || r.date >= start)); if (!pool.length) return;
    const ds = k.memoDates, opts = [];
    if (ds.length >= 2) { const lo = Math.min.apply(null, ds), hi = Math.max.apply(null, ds); opts.push(pool.filter(r => r.date >= lo && r.date <= hi), pool.filter(r => r.txn >= lo && r.txn <= hi)); }
    opts.push(pool.filter(r => r.carried), pool.filter(r => r.date <= k.eff));
    const good = opts.filter(o => o.length), hit = good.find(o => Math.abs(sum(o) - k.amt) <= TOL) || good.find(o => Math.abs(sum(o) - k.amt) <= Math.abs(k.amt) * 0.05);
    if (hit) { const ok = Math.abs(sum(hit) - k.amt) <= TOL; add('fee', hit, [k], ok ? 'sure' : 'diff', 'قيد عمولات مقابل ' + hit.length + ' خصم من البنك'); }
  });
  if (!prev) K.filter(r => isFree(r) && r.kind === 'fee' && r.memoDates.some(d => d < start)).forEach(k => { const end = Math.max.apply(null, k.memoDates); B.filter(r => isFree(r) && r.cat === 'fee' && r[feeBy] <= end).forEach(r => add('prior', [r], [], 'likely', 'عمولة مغطاة بالقيد ' + k.num + ' حتى ' + fmtDay(end))); });
  const fees = B.filter(r => isFree(r) && r.cat === 'fee' && (prev || r.date >= start));
  if (fees.length) add('charges', fees, [], 'open', 'عمولات بنكية لم تُقيد بعد');

  /* 7) محاولة أخيرة بنافذة أوسع بعد أن خرجت الفيزا والروابط من المجموعة */
  oneToOne(-5, 9, ['other']);

  B.filter(single).forEach(b => { const c = K.filter(k => isFree(k) && k.kind === 'other' && Math.abs(k.amt - b.amt) <= TOL && near(k, b, 1)); if (c.length === 1 && /بنك مسقط|بنكي|تحويل|حوال/.test(c[0].memo) && !RX.dhofar.test(c[0].memo) && B.filter(x => single(x) && Math.abs(x.amt - c[0].amt) <= TOL && near(c[0], x, 1)).length === 1) add('single', [b], c, 'likely', 'الوحيد بهذا المبلغ في نفس اليوم'); });

  /* 7ب) نفس الجهة ومبلغ قريب جداً: دفعة بوكنج أو فاتورة خُصمت بفارق صرف أو رسوم */
  B.filter(single).forEach(b => {
    const c = K.filter(k => isFree(k) && Math.sign(k.amt) === Math.sign(b.amt) && Math.abs(k.date - b.date) <= 10 && Math.abs(k.amt - b.amt) <= Math.abs(b.amt) * 0.04 && evidence(b, k, know).e >= 4)
      .sort((x, y) => Math.abs(x.amt - b.amt) - Math.abs(y.amt - b.amt));
    if (c.length) add('near', [b], [c[0]], 'diff', 'نفس الجهة والمبلغ قريب');
  });
  B.filter(b => single(b) && (b.cat === 'cdm' || b.cat === 'card')).forEach(b => {
    const fit = (k, x) => k.type === (x.cat === 'cdm' ? 'Cheque' : 'Journal') && Math.sign(k.amt) === Math.sign(x.amt) && near(k, x, 2) && Math.abs(k.amt - x.amt) <= Math.min(5000, Math.abs(x.amt) * 0.04);
    const c = K.filter(k => isFree(k) && fit(k, b));
    if (c.length === 1 && B.filter(x => single(x) && fit(c[0], x)).length === 1) add('near', [b], c, 'diff', 'مبلغ قريب في نفس الأيام، غالباً خطأ إدخال');
  });

  /* 8) أول مطابقة: ما يخص ما قبل بداية الملفين يقابل الفرق الافتتاحي */
  if (pre.length) B.filter(r => isFree(r) && r.cat !== 'fee' && r.cat !== 'settle').sort((a, b) => a.date - b.date).forEach(b => {
    const c = pre.filter(k => !r_used.has(k) && Math.abs(k.amt - b.amt) <= TOL && (k.type === 'Payment' ? k.kind === 'other' : true)).map(k => ({ k, ev: evidence(b, k, know), gap: Math.min(Math.abs(b.date - k.eff), Math.abs(b.date - k.date)) }))
      .filter(x => x.ev.e >= 12 || x.gap <= 4 || (x.gap <= 12 && x.ev.e >= 5)).sort((x, y) => (y.ev.e * 4 - y.gap * 3) - (x.ev.e * 4 - x.gap * 3));
    if (c.length) { r_used.add(c[0].k); add('prior', [b], [c[0].k], 'likely', 'مقيد قبل بداية المطابقة في السند ' + c[0].k.num + ' (' + fmtDay(c[0].k.date) + ')'); }
  });
  if (!prev) {
    B.filter(r => !r.g && r.date < start && !locked.has(r.id)).forEach(r => add('prior', [r], [], 'likely', 'حركة بنك قبل بداية المطابقة (' + fmtDay(start) + ')'));
    const lowest = Math.min.apply(null, K.filter(r => /^PMTNS\d+$/.test(r.num) && r.date <= start + 1).map(r => +r.num.slice(5)));
    const early = r => r.eff < start || (r.memoDates.length && r.memoDates.some(d => d < start) && r.memoDates.every(d => d < start || Math.abs(d - r.date) <= 1)) || (r.memo.match(/PMTNS(\d+)/g) || []).some(n => +n.slice(5) < lowest);
    const mark = (r, why) => add('prior', [], [r], 'likely', why), left = () => K.filter(r => !r.g && !locked.has(r.id));
    left().filter(r => (r.date <= start + 5 || RX.reverse.test(r.memo)) && early(r)).forEach(r => mark(r, 'بيان القيد يشير إلى ما قبل ' + fmtDay(start)));
    const J = {}; groups.filter(g => g.type === 'prior' && g.book[0]).forEach(g => { J[g.book[0].num] = (J[g.book[0].num] || 0) + 1; });
    left().filter(r => r.type === 'Journal' && J[r.num] >= 2).forEach(r => mark(r, 'ضمن قيد تسوية الفترة السابقة ' + r.num));
  }
  B.concat(K).filter(r => !r.g).forEach(r => add('open', r.side === 'bank' ? [r] : [], r.side === 'book' ? [r] : [], 'open', ''));

  /* ---------- الأثر حتى تاريخ الإقفال ---------- */
  const upto = l => l.filter(r => r.date <= cutoff && !r.pre);
  groups.forEach((g, i) => {
    g.id = i; g.diff = sum(g.bank) - sum(g.book); g.effect = sum(upto(g.bank)) - sum(upto(g.book));
    g.date = Math.min.apply(null, g.bank.concat(g.book).map(r => r.date));
    g.future = g.bank.concat(g.book).every(r => r.date > cutoff);
    g.timing = g.type !== 'prior' && !g.future && Math.abs(g.diff) <= TOL && Math.abs(g.effect) > TOL;
    // بند قديم لم يكتمل طرفه الآخر حتى الإقفال (شيك لم يُصرف، قيد عمولات لاحق): بند تسوية حقيقي وليس فترة سابقة
    if (g.type === 'prior' && !prev) { const late = l => sum(l.filter(r => r.date > cutoff)), v = late(g.book) - late(g.bank); if (Math.abs(v) > TOL) { g.type = 'single'; g.pending = true; g.timing = true; g.future = false; g.effect = v; } }
    if (g.type === 'open' || g.type === 'machine' || g.type === 'charges' || g.type === 'fee' || g.type === 'near' || g.timing) Object.assign(g, advise(g, K, cutoff));
  });
  const bankBal = bank.open + sum(bank.rows.filter(r => r.date <= cutoff));
  const bookBal = book.open + sum(book.rows.filter(r => r.date <= cutoff));
  const openDiff = prev ? prev.residue : bank.open - book.open - sum(pre);
  const effects = groups.reduce((s, g) => s + g.effect, 0);
  const prior = groups.filter(g => g.type === 'prior');
  const priorSum = prior.reduce((s, g) => s + g.effect, 0);
  // المتبقي بعد كل البنود: في أول مطابقة هو الجزء غير المفسَّر من الفرق الافتتاحي، وبعدها يجب أن يساوي صفراً
  const unexplained = bankBal - bookBal - (effects - priorSum);
  if (Math.max.apply(null, bank.rows.map(r => r.txn)) <= cutoff) warnings.push({ kind: 'short', text: 'كشف البنك ينتهي في يوم الإقفال نفسه. تسوية فيزا ذلك اليوم تظهر عادة في اليوم التالي، فصدّر الكشف حتى يوم أو يومين بعده' });
  if (Math.max.apply(null, book.rows.map(r => r.date)) < cutoff) warnings.push({ kind: 'short', text: 'سجل نتسويت ينتهي قبل تاريخ الإقفال' });
  bank.problems.concat(book.problems).forEach(t => warnings.push({ kind: 'file', text: t }));
  feeCheck(B).forEach(t => warnings.push({ kind: 'fee', text: t }));
  return { cutoff, start, groups, bankBal, bookBal, openDiff, priorSum, unexplained, warnings, learned, first: !prev, prevCutoff: prev ? prev.cutoff : null, fees: feeSummary(B, cutoff, prev ? prev.cutoff : -Infinity), rows: { bank: B.length, book: K.length } };
}

/* تحقق مستقل من حساب البنك: الضريبة 5٪ من العمولة */
function settleKey(r) { const m = r.desc.match(/(\d{12})\d*/g); return r.tid + '|' + (m ? m[m.length - 1].slice(0, 12) : ''); }
function feeCheck(B) {
  const m = {}, out = [];
  B.filter(r => r.tid && !r.carried).forEach(r => { const k = settleKey(r); m[k] = m[k] || {}; m[k][r.cat === 'settle' ? 's' : r.fee] = r; });
  Object.values(m).forEach(x => {
    if (x.commission && x.vat && Math.abs(Math.abs(x.vat.amt) - Math.abs(x.commission.amt) * 0.05) > 15) out.push('ضريبة العمولة يوم ' + fmtDay(x.vat.date) + ' لا تساوي 5٪ من العمولة');
    if (x.commission && !x.vat) out.push('عمولة يوم ' + fmtDay(x.commission.date) + ' بلا سطر ضريبة');
  });
  return out;
}
function feeSummary(B, cutoff, from) {
  const by = {}; const F = B.filter(r => r.date <= cutoff && (r.cat === 'fee' || r.cat === 'settle') && !(r.cat === 'settle' && r.carried && r.date <= from) && !(r.g && r.g.type === 'reversal'));
  F.forEach(r => { const k = r.tid || r.fee; by[k] = by[k] || { tid: r.tid || '', fee: r.fee, gross: 0, commission: 0, vat: 0, other: 0, n: 0 }; const x = by[k]; if (r.cat === 'settle') x.gross += r.amt; else if (r.fee === 'commission') x.commission -= r.amt; else if (r.fee === 'vat') x.vat -= r.amt; else x.other -= r.amt; x.n++; });
  return Object.values(by);
}

/* سبب البند والإجراء المقترح */
function advise(g, K, cutoff) {
  if (g.pending) return { title: 'معلّق من قبل البداية', action: g.bank.length && g.book.length ? 'مقيد في نتسويت ولم يصل البنك حتى الإقفال، ووصل يوم ' + fmtDay(g.bank[0].date) : 'خصمه البنك قبل الإقفال وقُيد بعده في السند ' + (g.book[0] || {}).num + ' يوم ' + fmtDay(g.date) };
  if (g.timing) return { title: 'فرق توقيت', action: 'لا يحتاج قيداً. الطرف الآخر مسجل بعد تاريخ الإقفال ويُقفل تلقائياً في المطابقة القادمة' };
  if (g.type === 'charges') return { title: 'عمولات بنكية غير مقيدة', action: 'قيد: من مصروف عمولات بنكية إلى بنك مسقط' };
  if (g.type === 'fee') return { title: 'فرق في قيد العمولات', action: 'عدّل قيد العمولات ليساوي ما خصمه البنك' };
  if (g.type === 'near') return { title: 'فرق مبلغ', action: 'خصم البنك ' + (Math.abs(g.bank[0].amt) / 1000).toFixed(3) + ' والمقيد ' + (Math.abs(g.book[0].amt) / 1000).toFixed(3) + '. قيّد الفرق على نفس حساب السند ' + g.book[0].num };
  if (g.type === 'machine' && g.conf === 'diff' && Math.abs(g.diff) < 1000) return { title: 'فرق كسور', action: 'فرق أقل من ريال: غالباً أُدخل كسر أحد سندات ' + g.label + ' بمبلغ غير دقيق في هذا اليوم. قارن المبالغ ذات الكسور' };
  if (g.type === 'machine') return g.conf === 'diff' ? { title: g.diff > 0 ? 'البنك أكثر من نتسويت' : 'نتسويت أكثر من البنك', action: g.diff > 0 ? (g.edge ? 'أول يوم في السجل: غالباً قُيدت سنداته في اليوم السابق لبداية الملف' : 'ابحث عن سند ' + g.label + ' غير مدخل لهذا اليوم' + (g.missing && g.missing.length ? '. إيصالات ناقصة من التسلسل: ' + g.missing.slice(0, 8).join('، ') : '')) : 'ابحث عن سند ' + g.label + ' مكرر أو يخص بنكاً آخر في هذا اليوم' + (g.suspects && g.suspects.length ? '. راجع أولاً: ' + g.suspects.slice(0, 4).join('، ') : '') } : {};
  const r = g.bank[0] || g.book[0];
  if (r.carriedDiff) return { title: 'فرق مرحّل', action: 'فرق من مطابقة سابقة لم يصدر له قيد تصحيح بعد' };
  if (r.side === 'bank') {
    if (r.date > cutoff) return { title: 'بعد تاريخ الإقفال', action: 'يدخل في المطابقة القادمة' };
    if (r.cat === 'massarah') return { title: 'تحويل مسرة غير مقيد', action: 'قيد: من بنك مسقط إلى صندوق حجوزات مسرة NS-10013' };
    if (r.cat === 'cdm') return { title: 'إيداع نقدي غير مقيد', action: 'اطلب سند الإيداع من ' + (r.who || 'المودِع') + ' وقيّده على صندوقه' };
    if (r.amt > 0) return { title: 'حوالة واردة غير مقيدة', action: 'حدد العميل مع الاستقبال ثم أدخل سند قبض' };
    return { title: 'سحب من البنك غير مقيد', action: 'اطلب المستند وأدخل القيد' };
  }
  if (r.date > cutoff) return { title: 'بعد تاريخ الإقفال', action: 'يدخل في المطابقة القادمة' };
  if (r.outOf === 'odd') return { title: 'رقم فيزا خارج تسلسل الماكينة', action: 'رقم الإيصال ' + r.slip + ' لا يتبع ماكينات بنك مسقط، وغالباً يخص بنكاً آخر. راجعه ثم اعكسه' };
  if (r.dupOf) return { title: 'قيد مكرر', action: 'نفس المبلغ والمرجع في السند ' + r.dupOf + '. اعكس أحدهما' };
  if (RX.dhofar.test(r.memo)) return { title: 'يخص بنك ظفار', action: 'اعكس القيد من بنك مسقط إلى بنك ظفار' };
  const refs = (r.memo.match(/\d{5,}/g) || []).filter(t => !/^20\d\d/.test(t) || t.length > 6);
  const dup = K.find(k => k !== r && k.amt === r.amt && Math.abs(k.date - r.date) <= 10 && refs.some(t => k.memo.includes(t)));
  if (dup) return { title: 'قيد مكرر', action: 'نفس المبلغ والمرجع في السند ' + dup.num + '. اعكس أحدهما' };
  if (r.old) return { title: 'يخص فترة سابقة', action: 'البيان يشير إلى ' + fmtDay(r.old) + '. إن كان يخص مطابقة سابقة فانقله إلى «الفترة السابقة»' };
  if (cutoff - r.date <= 2 && r.amt < 0 && /شيك/.test(r.memo)) return { title: 'شيك معلّق', action: 'لم يُصرف بعد. تابعه في المطابقة القادمة' };
  return r.amt > 0 ? { title: 'مقيد ولم يصل البنك', action: 'تحقق من المرجع: قد يخص بنكاً آخر أو لم يُحصّل' } : { title: 'مصروف مقيد ولم يُخصم من البنك', action: 'تحقق: قد يكون دُفع من حساب آخر أو قُيد مرتين' };
}

/* ---------- الاعتماد والترحيل ---------- */
function approve(res, bank, book, prev, notes) {
  const carry = [], strip = r => { const c = Object.assign({}, r); ['g', 'moved', 'taken', 'carried', 'pin', 'dupOf', 'outOf', 'back', 'pre'].forEach(k => delete c[k]); return c; };
  let residue = res.unexplained;
  res.groups.forEach(g => {
    const rs = g.bank.concat(g.book), balanced = Math.abs(g.diff) <= (g.type === 'single' ? 50 : TOL);
    if (g.timing) { const pin = { key: res.cutoff + '-' + g.id, type: g.type, conf: g.conf, why: g.why, label: g.label, days: g.days, tid: g.tid }; rs.forEach(r => carry.push(Object.assign(strip(r), { pin }))); if (g.pending && Math.abs(g.diff) > TOL) carry.push({ side: 'bank', id: 'd:' + rs[0].id, line: 0, txn: res.cutoff, date: res.cutoff, amt: -g.diff, bal: null, carriedDiff: true, desc: 'خصم البنك المقابل للسند ' + (g.book[0] || rs[0]).num, pin }); return; }
    if (g.type === 'open' || g.type === 'charges') { rs.forEach(r => carry.push(strip(r))); return; }
    if (g.future) { rs.forEach(r => carry.push(strip(r))); return; }
    if (balanced && rs.every(r => r.date <= res.cutoff)) { if (g.type !== 'prior') residue += g.effect; return; } // بيسات التقريب
    if (g.type === 'prior') return;
    if (rs.some(r => r.date > res.cutoff)) { rs.forEach(r => carry.push(strip(r))); return; }
    // فرق ماكينة أو عمولات أو مطابقة يدوية: يُرحّل المبلغ كبند واحد حتى يُصحَّح
    carry.push({ side: 'bank', id: 'd:' + rs[0].id, line: 0, txn: g.date, date: g.date, amt: g.diff, bal: null, carriedDiff: true, desc: 'فرق مرحّل من تسوية ' + (g.label || (g.type === 'fee' ? 'العمولات' : g.type === 'near' ? 'السند ' + g.book[0].num : 'يدوية')) + ' يوم ' + fmtDay(g.date) });
  });
  const carryIds = new Set(carry.map(r => r.id));
  const old = prev ? prev.seen : [];
  const seen = Array.from(new Set(old.concat(bank.rows.map(r => r.id), book.rows.map(r => r.id)))).filter(id => id);
  const lately = book.rows.filter(r => r.date <= res.cutoff && r.date > res.cutoff - 60).map(r => ({ id: r.id, num: r.num, date: r.date, amt: r.amt }));
  return { cutoff: res.cutoff, bankBal: res.bankBal, bookBal: res.bookBal, residue, carry, seen, lately, learned: res.learned, open: carryIds.size, notes: notes || {} };
}

const api = { detect, readBank, readBook, reconcile, approve, milli, day, iso, fromIso, fmtDay, sum, TOL, VISA_TID, LINK_TID };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Engine = api;
})(typeof self !== 'undefined' ? self : this);

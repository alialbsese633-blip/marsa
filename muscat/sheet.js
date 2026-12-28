/* تصدير المطابقة بنفس نموذج رئيس الحسابات: كشف البنك، كشف الشركة، DR، CR، الملخص.
   الفرق عن شاشة النظام: النموذج يعتمد الرصيد كما يظهر في كشف البنك (بتاريخ المعاملة)،
   فمبيعات الفيزا التي دخلت البنك في اليوم التالي تظهر بنوداً تحت رصيد البنك بدل أن تدخل فيه */
(function (root) {
'use strict';
const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const CO = 'Al Alamiah Al Saidah United LLC', SUB = CO + ' : Al-Alamiah Al-Saidah United - Nassayem Salalah';
const OK = 'FF92D050', OLD = 'FF00B050', SEE = 'FFFFFF00';

/* كل ما في الملف، محسوباً قبل الرسم حتى يمكن فحصه وحده */
function model(E, R, doc, opt) {
  const C = R.cutoff, first = R.prevCutoff == null, P = first ? R.start - 1 : R.prevCutoff, sum = E.sum, note = (opt && opt.note) || (() => '');
  const ym = d => E.iso(d).split('-').map(Number), month = d => MONTHS[ym(d)[1] - 1], dm = d => { const p = ym(d); return p[2] + '/' + p[1] + '/' + p[0]; };
  const of = new Map(); R.groups.forEach(g => g.bank.concat(g.book).forEach(r => of.set(r.id, { g, r })));
  const bankIn = b => b.txn <= C, bookIn = k => k.date <= C;
  const bank = doc.bank.rows.filter(b => bankIn(b) && (first || b.txn > P)), book = doc.book.rows.filter(k => bookIn(k) && (k.date > P || (!first && of.has(k.id) && of.get(k.id).r.back)));
  const bankBal = doc.bank.open + sum(doc.bank.rows.filter(bankIn)), fromOld = 'من مطابقة ' + month(P);
  const was = r => (r.side === 'bank' ? r.txn : r.date) <= P;
  const far = (rs, f) => rs.length > 0 && rs.every(f);

  /* الملخص: ما في البنك وليس في الشركة، ثم ما في الشركة ولم يظهر في كشف البنك */
  const co = [], bk = [], gapNote = new Map();
  const vou = ks => ks.map(k => k.num).filter((n, i, a) => a.indexOf(n) === i).join('، ');
  const addCo = (g, text, amt, ks, why) => co.push({ ref: vou(ks), text, amt, note: note(g) || why, done: ks.length > 0 });
  const addBk = (g, text, amt, bs, why) => bk.push({ ref: '', text, amt, note: note(g) || why, done: bs.length > 0 });
  const span = rs => { const lo = Math.min(...rs.map(r => r.date)), hi = Math.max(...rs.map(r => r.date)); return hi <= P || month(Math.max(lo, P + 1)) === month(hi) ? 'شهر ' + month(hi) + ' /' + ym(hi)[0] : 'من ' + dm(lo) + ' إلى ' + dm(hi); };
  /* عمولات تخص أيام المدة السابقة ولم يظهرها البنك إلا بعد إقفالها */
  const late = bs => { const o = first ? [] : bs.filter(b => b.date <= P); if (!o.length || o.length === bs.length) return ''; const lo = Math.min(...o.map(b => b.date)), hi = Math.max(...o.map(b => b.date)); return 'منها ' + (Math.abs(sum(o)) / 1000).toFixed(3) + (lo === hi ? ' عن يوم ' + dm(hi) : ' عن أيام سابقة حتى ' + dm(hi)); };
  const reach = (bs, amt) => (amt < 0 ? 'صُرف من البنك بتاريخ ' : 'أدخلت في البنك بتاريخ ') + dm(Math.max(...bs.map(b => b.txn)));
  const unknown = b => (b.carriedDiff ? 'فرق من مطابقة سابقة لم يُصحح' : b.amt > 0 ? 'غير معروف المصدر' : 'غير معروفة سبب الدفع');
  const waiting = (g, k) => (g.dup || /مكرر/.test(g.title || '') ? 'قد يكون مكرراً، يُراجع' : k.amt < 0 ? 'لم يُصرف من البنك بعد' : 'لم يظهر في البنك بعد');
  R.groups.forEach(g => {
    const bi = g.bank.filter(bankIn), bo = g.bank.filter(b => !bankIn(b)), ki = g.book.filter(k => bookIn(k) && !k.pre), ko = g.book.filter(k => !bookIn(k));
    if (g.pending) { ko.forEach(k => addCo(g, k.memo, k.amt, [k], '')); bo.forEach(b => addBk(g, g.book.filter(bookIn).map(k => k.memo).join('، ') || b.desc, b.amt, [b], reach([b], b.amt))); return; }
    if (g.type === 'prior' || (Math.abs(sum(bi) - sum(ki)) <= 50 && g.type !== 'open' && g.type !== 'charges')) return;
    if (!bi.length) { ki.forEach(k => addBk(g, k.memo, k.amt, bo, bo.length ? reach(bo, k.amt) : waiting(g, k))); return; }
    if (!ki.length) {
      if (g.type === 'charges' || g.type === 'fee') { addCo(g, 'عمولات بنكية ' + span(bi), sum(bi), ko, ko.length ? '' : 'لم تُسجل في نتسويت بعد'); const x = co[co.length - 1]; x.note = [x.note, late(bi)].filter(Boolean).join('، '); }
      else bi.forEach(b => addCo(g, b.desc, b.amt, ko, ko.length ? 'سُجل في نتسويت بتاريخ ' + dm(ko[0].date) : unknown(b)));
      return;
    }
    const name = g.type === 'machine' ? 'تسوية ' + g.label + ' ليوم ' + g.days.map(dm).join(' و') : g.type === 'fee' ? 'قيد العمولات ' + vou(ki) : (ki[0].memo || bi[0].desc), d = g.diff;
    bo.forEach(b => addBk(g, b.desc, b.amt, [b], reach([b], b.amt)));
    ko.forEach(k => addCo(g, k.memo, k.amt, [k], 'سُجل في نتسويت بتاريخ ' + dm(k.date)));
    if (Math.abs(d) > 50) { const w = 'فرق ' + (Math.abs(d) / 1000) + ' ريال ' + (Math.abs(sum(g.bank)) > Math.abs(sum(g.book)) ? 'غير مدخلة في الشركة' : 'زيادة في الشركة عن البنك'); addCo(g, 'فرق ' + name, d, [], w); gapNote.set(g, w); }
  });
  /* حركات طوبقت في المدة السابقة ولم تظهر في الكشف إلا بعد إقفال هذه أيضاً */
  if (!first) doc.bank.rows.filter(b => b.date <= P && b.txn > C && !of.has(b.id)).forEach(b => bk.push({ ref: '', text: b.desc, amt: b.amt, note: reach([b], b.amt), done: true }));
  const big = (a, b) => (a.amt < 0) === (b.amt < 0) ? Math.abs(a.amt) - Math.abs(b.amt) : a.amt - b.amt; co.sort(big); bk.sort(big);

  /* ورقتا DR و CR: المتقابل أولاً، ثم ما يخص المدة السابقة، ثم ما يحتاج نظرة */
  const left = (k, dr) => {
    const x = of.get(k.id), g = x && x.g; if (!g) return { rank: 1, fill: OK, note: '' };
    const has = g.bank.some(bankIn);
    if (g.type === 'reversal' && !g.bank.length) return g.book.some(o => o !== x.r && was(o)) ? { rank: 2, fill: OLD, note: fromOld } : { rank: 3, fill: SEE, note: dr ? 'يوجد ما يقابله في الدائن' : 'يوجد ما يقابله في المدين' };
    if (g.type === 'prior' || (has && far(g.bank, was))) return { rank: 2, fill: OLD, note: fromOld };
    if (!has) return { rank: 4, fill: dr ? '' : SEE, note: note(g) || (g.bank.length ? reach(g.bank, k.amt) : waiting(g, k)) };
    return { rank: 1, fill: OK, note: '' };
  };
  const right = b => {
    const x = of.get(b.id), g = x && x.g;
    if (b.cat === 'fee' || (x && x.r.cat === 'fee') || (!g && /^Merchant Settlement (Commi|Fee)|Value Added Tax|^ATM Cash withdrawal in/i.test(b.desc))) return { rank: 9, fill: SEE, note: 'عمولات بنكية ' };
    if (!g || g.type === 'prior') return { rank: 2, fill: OLD, note: fromOld };
    if (g.type === 'reversal' && !g.book.length) return { rank: 3, fill: SEE, note: b.amt > 0 ? 'يوجد ما يقابله في الدائن' : 'يوجد ما يقابله في المدين' };
    if (!g.book.some(bookIn)) return { rank: 3, fill: SEE, note: note(g) || (g.book.length ? 'سُجل في نتسويت بتاريخ ' + dm(g.book[0].date) : unknown(b)) };
    if (far(g.book, k => k.pre || was(k))) return { rank: 2, fill: OLD, note: fromOld };
    return { rank: 1, fill: OK, note: gapNote.has(g) && g.bank[0].id === b.id ? gapNote.get(g) : '' };
  };
  const put = (rows, f, by) => rows.map(r => Object.assign({ r }, f(r))).sort((a, b) => a.rank - b.rank || by(a.r, b.r));
  const day = (a, b) => (a.side === 'bank' ? a.txn - b.txn : a.date - b.date) || a.amt - b.amt, size = (a, b) => a.amt - b.amt || (a.side === 'bank' ? a.txn - b.txn : a.date - b.date);
  const dr = { left: put(book.filter(k => k.amt > 0), k => left(k, true), day), right: put(bank.filter(b => b.amt > 0), right, day) };
  const cr = { left: put(book.filter(k => k.amt < 0), k => left(k, false), size), right: put(bank.filter(b => b.amt < 0), right, size) };
  const netCo = R.bookBal + sum(co), netBk = bankBal + sum(bk);
  return { C, from: first ? Math.min(P + 1, ...bank.map(b => b.txn)) : P + 1, bookFrom: P + 1, bank, book, bankBal, bookBal: R.bookBal, openBook: R.bookBal - sum(book), co, bk, netCo, netBk, diff: netCo - netBk, dr, cr, account: doc.bank.account || '', title: doc.book.title || '', dm };
}

function build(ExcelJS, E, m) {
  const W = new ExcelJS.Workbook(), v = x => x / 1000, date = d => new Date(d * 86400000), ACC = '_(* #,##0.00_);_(* \\(#,##0.00\\);_(* "-"??_);_(@_)', DAY = 'mm-dd-yy';
  const solid = c => ({ type: 'pattern', pattern: 'solid', fgColor: { argb: c } }), thin = { style: 'thin', color: { argb: 'FF000000' } }, BOX = { left: thin, right: thin, top: thin, bottom: thin };
  const font = (name, size, bold) => (bold ? { name, size, bold } : { name, size }), al = (horizontal, vertical, wrapText) => Object.assign({ horizontal }, vertical ? { vertical } : {}, wrapText ? { wrapText } : {});
  const set = (s, ref, value, o) => { const c = s.getCell(ref); if (value !== undefined && value !== '') c.value = value; if (o.font) c.font = o.font; if (o.fill) c.fill = solid(o.fill); if (o.fmt) c.numFmt = o.fmt; if (o.al) c.alignment = o.al; if (o.box) c.border = BOX; return c; };
  const sheet = (name, widths) => { const s = W.addWorksheet(name, { properties: { defaultRowHeight: 14.4 } }); widths.forEach((w, i) => { if (w) s.getColumn(i + 1).width = w; }); return s; };
  const p2 = d => E.fmtDay(d), WHITE = 'FFFFFFFF', LILAC = 'FFCCCCFF', GREY = 'FFD0D0D0';

  /* كشف البنك */
  const a = sheet('كشف البنك', [8.44, 1.66, 1.66, 13.44, 13.44, 48.66, 16.78, 16.78, 21.89, 1.66, 0.55, 14.66]);
  [1.05, 49.95, 30, 25.05, 25.05, 25.05, 19.95].forEach((h, i) => { a.getRow(i + 1).height = h; if (i < 6) a.mergeCells('C' + (i + 1) + ':J' + (i + 1)); });
  set(a, 'C3', 'My Transactions', { font: font('Arial', 15, true), al: al('center', 'middle', true) });
  [':الحساب   AL ALAMIAH AL SAIDAH UNITED LLC  (OMR)  -  ' + m.account, 'من تاريخ(dd/MM/yyyy):    ' + p2(m.from), 'الى تاريخ(dd/MM/yyyy):         ' + p2(m.C)].forEach((t, i) => set(a, 'C' + (i + 4), t, { font: font('Arial', 12), fill: WHITE, al: al('left', 'middle', true) }));
  const AH = ['', 'تاريخ المعاملة', 'تاريخ القيد', 'وصف', 'دين', 'مدين', 'الرصيد الجاري', ''], AA = ['left', 'center', 'center', 'left', 'right', 'right', 'right', 'left'];
  AH.forEach((t, i) => set(a, 'CDEFGHIJ'[i] + 7, t, { font: font('Arial', 12, true), fill: LILAC, al: al(AA[i], 'middle', true) }));
  let bal = m.bankBal - E.sum(m.bank);
  m.bank.forEach((b, i) => {
    const n = i + 8; bal += b.amt; a.getRow(n).height = b.desc.length > 95 ? 60 : 43.05;
    ['', p2(b.txn), p2(b.date), b.desc, b.amt < 0 ? v(-b.amt) : '', b.amt > 0 ? v(b.amt) : '', v(bal), ''].forEach((x, j) => set(a, 'CDEFGHIJ'[j] + n, x, { font: font('Arial', 12), fill: WHITE, fmt: j > 3 && j < 7 ? '#0.000' : '', al: al(AA[j], 'middle', true) }));
  });

  /* كشف الشركة */
  const b = sheet('كشف الشركة', [8.4, 11, 85, 9.44, 9.44, 10.5]), en = d => { const p = E.iso(d).split('-').map(Number); return p[2] + ' ' + EN[p[1] - 1] + ' ' + p[0]; };
  [CO, SUB, m.title || 'بنك مسقط - ريال عماني - Bank Muscat Register', en(m.bookFrom) + ' - ' + en(m.C), '', ''].forEach((t, i) => { const n = i + 1; b.mergeCells('A' + n + ':J' + n); b.getRow(n).height = i < 2 ? 20 : 23; set(b, 'A' + n, t, { font: font('Arial', i < 2 ? 12 : 14, true), al: al('center') }); });
  [['Date', 'Number', undefined, 'Payment', 'Deposit', 'Balance'], ['', 'Type', 'Memo', '', '', '']].forEach((h, i) => h.forEach((t, j) => { if (t !== undefined) set(b, 'ABCDEF'[j] + (i + 7), t, { font: font('Arial', 7, true), fill: GREY, fmt: j > 2 ? ACC : '', al: al('left') }); }));
  bal = m.openBook;
  m.book.forEach((k, i) => {
    const n = i + 9; bal += k.amt; b.getRow(n).height = 13.5;
    [date(k.date), k.num, k.memo, k.amt < 0 ? v(-k.amt) : '', k.amt >= 0 ? v(k.amt) : '', { formula: (i ? 'F' + (n - 1) : v(m.openBook)) + '+E' + n + '-D' + n, result: v(bal) }].forEach((x, j) => set(b, 'ABCDEF'[j] + n, x, { font: font('Arial', 8), fmt: j === 0 ? DAY : j > 2 ? ACC : '', al: al(j > 2 ? 'right' : 'left', 'middle') }));
  });

  /* ورقتا المقابلة */
  const pink = (s, ref) => s.addConditionalFormatting({ ref, rules: ['visa', ' الصراف الآلي'].map((text, i) => ({ type: 'containsText', operator: 'containsText', text, priority: i + 1, style: { font: { color: { argb: 'FF9C0006' } }, fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } } } })) });
  const pair = (name, side, widths, dr) => {
    const s = sheet(name, widths), lf = font('Arial', 11), rf = dr ? font('Arial', 12) : font('Calibri', 11), la = al(dr ? 'center' : 'left', 'middle'), ra = al('center', 'middle', dr), nf = font('Calibri', 11);
    ['Date', 'Number', 'Memo', dr ? 'Deposit' : 'Payment'].forEach((t, i) => set(s, 'ABCD'[i] + 1, t, { font: font('Arial', 11, true), fill: GREY, fmt: i === 3 ? ACC : '', al: dr ? la : al('left'), box: true }));
    [dr ? 'مدين' : 'دين', dr ? 'تاريخ القيد' : 'تاريخ المعاملة', dr ? 'تاريخ المعاملة' : 'تاريخ القيد', 'وصف'].forEach((t, i) => set(s, 'GHIJ'[i] + 1, t, { font: dr ? font('Arial', 12, true) : nf, fill: dr ? LILAC : '', fmt: i ? '' : ACC, al: ra, box: !dr }));
    side.left.forEach((x, i) => { const n = i + 2, k = x.r; [date(k.date), k.num, k.memo, v(Math.abs(k.amt))].forEach((t, j) => set(s, 'ABCD'[j] + n, t, { font: lf, fill: j === 3 ? x.fill : '', fmt: j === 0 ? DAY : j === 3 ? ACC : '', al: !dr && j === 3 ? al('right', 'middle') : la, box: true })); if (x.note) set(s, 'E' + n, x.note, { font: nf, al: dr ? la : null }); });
    side.right.forEach((x, i) => { const n = i + 2, q = x.r; if (x.note) set(s, 'F' + n, x.note, { font: nf, al: dr ? al('center', 'middle') : null }); [-Math.abs(v(q.amt)), p2(dr ? q.date : q.txn), p2(dr ? q.txn : q.date), q.desc].forEach((t, j) => set(s, 'GHIJ'[j] + n, t, { font: rf, fill: j ? (dr ? WHITE : '') : x.fill, fmt: j ? '' : ACC, al: ra, box: true })); });
    for (let n = 1; n <= Math.max(side.left.length, side.right.length) + 1; n++) { const x = side.right[n - 2]; s.getRow(n).height = dr && x && x.r.desc.length > 88 ? 36 : 19.5; }
    return s;
  };
  pink(pair('DR', m.dr, [10.6, 13.8, 93.3, 10.1, 30, 34, 14, 12.4, 12.4, 91.2], true), 'C1:C1048576');
  pair('CR', m.cr, [10.6, 12, 100.9, 11.2, 30, 28, 10.7, 10.6, 10.6, 80.6], false);

  /* الملخص */
  const s = sheet('الملخص', [0, 10.6, 14.8, 81.2, 12.4, 51.7]), T5 = 'FFFBE2D5', f12 = font('Arial', 12), f12b = font('Arial', 12, true);
  s.mergeCells('B1:F2'); set(s, 'B1', 'ملخص مطابقة بنك مسقط الى تاريخ ' + p2(m.C), { font: f12b, fill: 'FFA6C9EC', al: al('center', 'middle'), box: true });
  const rows = (x, max) => String(x || '').split(/\r?\n/).reduce((a, q) => a + Math.max(1, Math.ceil((q.length + (q.match(/[A-Za-z0-9]/g) || []).length * 0.35) / max)), 0); // الحرف اللاتيني أعرض من العربي
  let n = 3;
  const line = (vals, o) => { o = o || {}; s.getRow(n).height = 20 * Math.max(rows(vals[2], 90), rows(vals[4], 58)); vals.forEach((x, j) => set(s, 'BCDEF'[j] + n, x, { font: o.bold || (o.head && j === 2) ? f12b : f12, fill: o.fill, fmt: j === 1 ? (x instanceof Date ? DAY : '') : j === 3 ? ACC : '', al: al('center', 'middle', j === 2 || j === 4), box: true })); return n++; };
  const item = x => line(['', x.ref, x.text, v(x.amt), x.note], { fill: x.done ? OLD : SEE });
  line(['رقم المعالجة ', 'التاريخ', 'البيان', 'المبلغ ', 'المعالجة'], { bold: true });
  const c0 = line(['', date(m.C), 'رصيد الشركة', v(m.bookBal), ''], { head: true }); m.co.forEach(item); while (n < 9) line(['', '', '', '', '']);
  const c1 = line(['', date(m.C), 'صافي رصيد الشركة', { formula: 'SUM(E' + c0 + ':E' + (n - 1) + ')', result: v(m.netCo) }, ''], { bold: true, fill: T5 });
  for (let i = 0; i < 4; i++) line(['', '', '', '', '']);
  const b0 = line(['', date(m.C), 'رصيد البنك', v(m.bankBal), ''], { bold: true, fill: 'FF83E28E' }); m.bk.forEach(item); if (m.bk.length) pink(s, 'D' + (b0 + 1) + ':D' + (n - 1));
  const b1 = line(['', '', 'صافي رصيد البنك', { formula: 'SUM(E' + b0 + ':E' + (n - 1) + ')', result: v(m.netBk) }, ''], { bold: true, fill: T5 });
  line(['', '', 'الفرق', { formula: 'E' + c1 + '-E' + b1, result: v(m.diff) }, ''], { head: true });
  W.views = [{ activeTab: 4, firstSheet: 0, visibility: 'visible' }];
  return W;
}
/* اسم الملف كما يسميه: شهر كامل باسمه، وغيره بتاريخه */
function name(E, C) { const p = E.iso(C).split('-').map(Number), end = E.iso(C + 1).slice(8) === '01'; return 'مطابقة بنك مسقط ' + (end ? 'شهر ' + MONTHS[p[1] - 1] + ' ' + p[0] : 'الى ' + p[2] + '-' + p[1] + '-' + p[0]) + '.xlsx'; }

const api = { model, build, name };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Sheet = api;
})(typeof self !== 'undefined' ? self : this);

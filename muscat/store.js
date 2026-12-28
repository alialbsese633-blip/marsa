/* حفظ مطابقة بنك مسقط في قاعدة مرسى (نفس خادم الموارد البشرية ونفس الدخول).
   المفاتيح pay:RCMBA<تاريخ> لكل مطابقة معتمدة و pay:RCMBD<مستخدم> لمسودة كل مستخدم، بصلاحيات المالية نفسها.
   و pay:RCMBT<بصمة> لمتابعة كل بند ناقص (المسؤول والحالة والرد)، سجل لكل بند حتى لا يمسح مستخدم كتابة آخر.
   شكل السجل وتقسيمه مطابق لما تتوقعه hr.html لسجلات pay:RC… (الحد 28000 حرف للجزء)، فلا تغيّره هناك أو هنا وحده. */
(function (root) {
'use strict';
const PIECE = 28000, A = 'RCMBA', DR = 'RCMBD', TR = 'RCMBT', API = String((root.HR_CONFIG || {}).API_URL || '').trim();
const fail = (code, msg) => Object.assign(new Error(msg), { code });
const token = () => { try { return localStorage.getItem('marsa_token'); } catch (e) { return null; } };
let user = null, keys = new Set(), known = '';

async function call(action, extra, ms) {
  const t = token(); if (!t) throw fail('auth', 'سجّل الدخول إلى مرسى أولاً');
  const c = new AbortController(), k = setTimeout(() => c.abort(), ms || 60000); let r;
  try { r = await (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, t }, extra)), signal: c.signal })).json(); }
  catch (e) { throw fail('net', 'تعذّر الاتصال بقاعدة مرسى'); } finally { clearTimeout(k); }
  if (!r || !r.ok) {
    const e = r && r.error;
    if (e === 'auth') throw fail('auth', 'انتهت جلسة الدخول. سجّل الدخول إلى مرسى في تبويب آخر ثم أعد المحاولة');
    throw fail(e || 'server', { forbidden: 'حسابك لا يملك صلاحية حفظ المطابقات', too_big: 'حجم الملفات أكبر من المسموح في قاعدة مرسى', must_change: 'غيّر كلمة المرور من صفحة مرسى الرئيسية أولاً' }[e] || 'رفضت قاعدة مرسى الحفظ (' + (e || 'خطأ') + ')');
  }
  return r;
}
/* ضغط البيانات حتى لا تثقل تحميل بقية أقسام المالية */
async function pipe(bytes, s) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(s)).arrayBuffer()); }
/* النص الطويل نفسه يتكرر في الملفات والمرحّل والسجل، فنخزّنه مرة واحدة ونشير إليه برقم */
function fold(o) { const at = new Map(), t = []; const w = v => { if (typeof v === 'string' && v.length > 20) { if (!at.has(v)) { at.set(v, t.length); t.push(v); } return { $: at.get(v) }; } if (Array.isArray(v)) return v.map(w); if (v && typeof v === 'object') { const x = {}; for (const k in v) if (v[k] !== undefined) x[k] = w(v[k]); return x; } return v; }; return { o: w(o), t }; }
function unfold(p) { const w = v => { if (Array.isArray(v)) return v.map(w); if (v && typeof v === 'object') { if (typeof v.$ === 'number') return p.t[v.$]; const x = {}; for (const k in v) x[k] = w(v[k]); return x; } return v; }; return w(p.o); }
async function pack(o) { const b = await pipe(new TextEncoder().encode(JSON.stringify(fold(o))), new CompressionStream('gzip')); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
async function unpack(z) { return unfold(JSON.parse(new TextDecoder().decode(await pipe(Uint8Array.from(atob(z), c => c.charCodeAt(0)), new DecompressionStream('gzip'))))); }
function canon(v) { if (v === null || v === undefined) return 'null'; if (typeof v !== 'object') return JSON.stringify(v); if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']'; return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'; }

const isPart = (k, id) => k === 'pay:' + id || (k.startsWith('pay:' + id + '_p') && /^\d+$/.test(k.slice(id.length + 6)));
const dels = (id, but) => [...keys].filter(k => isPart(k, id) && !(but && but.has(k))).map(k => ({ k, del: 1 }));
function puts(r) {
  const js = JSON.stringify(r); let ops;
  if (js.length <= PIECE) ops = [{ k: 'pay:' + r.id, v: canon(r) }];
  else {
    const n = Math.ceil(js.length / PIECE); ops = [];
    for (let i = 0; i < n; i++) ops.push({ k: 'pay:' + r.id + '_p' + i, v: canon({ id: r.id + '_p' + i, p: js.slice(i * PIECE, (i + 1) * PIECE) }) });
    ops.push({ k: 'pay:' + r.id, v: canon({ id: r.id, kind: r.kind, at: r.at, split: n }) });
  }
  return ops.concat(dels(r.id, new Set(ops.map(o => o.k))));
}
async function push(ops) { if (!ops.length) return; await call('push', { ops }); ops.forEach(o => (o.del ? keys.delete(o.k) : keys.add(o.k))); }

function record(docs, id) {
  const get = k => { try { return JSON.parse(docs['pay:' + k]); } catch (e) { return null; } }, o = get(id);
  if (!o || !o.split) return o;
  let js = ''; for (let i = 0; i < o.split; i++) { const q = get(id + '_p' + i); if (!q) return null; js += q.p; }
  try { return JSON.parse(js); } catch (e) { return null; }
}
async function pull() {
  const docs = (await call('pull')).docs || {}; keys = new Set(Object.keys(docs).filter(k => k.startsWith('pay:RCMB')));
  const ids = [...keys].map(k => k.slice(4)).filter(k => k.startsWith(A) && !/_p\d+$/.test(k)).sort(), recs = ids.map(id => record(docs, id));
  const bad = ids.filter((id, i) => !recs[i]); if (bad.length) throw fail('broken', 'سجل مطابقة غير مكتمل في القاعدة (' + bad.join('، ') + '). لم يُغيَّر شيء، أعد التحميل');
  return { docs, recs, sign: recs.map(r => r.id + '@' + r.at).join('|') };
}
const draftId = () => DR + Array.from(String(user.u || user.empId || 'x')).map(c => (/[A-Za-z0-9]/.test(c) ? c : '-' + c.charCodeAt(0).toString(16))).join('').slice(0, 40);
/* بصمة قصيرة ثابتة لمفتاح البند */
function print(s) { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0'); }
function tracks(docs) { const o = {}; Object.keys(docs).filter(k => k.startsWith('pay:' + TR)).forEach(k => { const r = record(docs, k.slice(4)); if (r && r.k) o[r.k] = { k: r.k, who: r.who, st: r.st, note: r.note, snap: r.snap, at: r.at, by: r.by }; }); return o; }
const stale = () => fail('stale', 'اعتمد أو ألغى مستخدم آخر مطابقة بعد فتحك للصفحة. أعد تحميل الصفحة ثم أكمل');

const Store = {
  async open() {
    if (!API) throw fail('server', 'رابط قاعدة مرسى غير موجود');
    if (typeof CompressionStream !== 'function') throw fail('old', 'حدّث المتصفح لاستخدام المطابقة');
    user = (await call('me')).user;
    if (user.must) throw fail('auth', 'غيّر كلمة المرور من صفحة مرسى الرئيسية أولاً');
    if (['hr', 'gm', 'acc'].indexOf(user.role) < 0) throw fail('role', 'هذا القسم للحسابات والإدارة فقط');
    const p = await pull(), d = record(p.docs, draftId()); known = p.sign;
    return { user, history: await Promise.all(p.recs.map(r => unpack(r.z))), draft: d && d.z ? await unpack(d.z) : null, track: tracks(p.docs) };
  },
  async saveDraft(d) {
    await push(d ? puts({ id: draftId(), kind: 'muscatd', at: new Date().toISOString(), by: user.name || '', z: await pack(d) }) : dels(draftId()));
  },
  async saveTrack(list) {
    const at = new Date().toISOString(), by = user.name || '';
    await push(list.flatMap(t => puts({ id: TR + print(t.k), kind: 'muscatt', at, by, k: t.k, who: String(t.who || '').slice(0, 80), st: t.st, note: String(t.note || '').slice(0, 1000), snap: t.snap })));
    list.forEach(t => { t.at = at; t.by = by; });
  },
  /* يُقرأ السجل من القاعدة بعد الحفظ، ولا نعدّه محفوظاً إلا إذا رجع كاملاً */
  async approve(st, cutIso) {
    const id = A + cutIso.replace(/-/g, ''), z = await pack(st);
    if ((await pull()).sign !== known) throw stale();
    const r = { id, kind: 'muscat', at: new Date().toISOString(), by: user.name || '', cut: cutIso, bank: st.bankBal, book: st.bookBal, open: st.summary.open, z };
    await push(puts(r));
    const p = await pull(), back = p.recs.find(x => x.id === id); if (!back || back.z !== z) throw fail('verify', 'لم يتأكد الحفظ في القاعدة. أعد تحميل الصفحة وتحقق من السجل');
    known = p.sign; await push(dels(draftId())).catch(() => {});
  },
  async undo(cutIso, draft) {
    if ((await pull()).sign !== known) throw stale();
    if (draft) await Store.saveDraft(draft);
    await push(dels(A + cutIso.replace(/-/g, ''))); known = (await pull()).sign;
  }
};
root.Store = Store; Store._pack = pack; Store._unpack = unpack;
})(window);
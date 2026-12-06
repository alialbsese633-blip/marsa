/* نظام الصيانة – نسائم صلالة | shared core (API + demo mode + i18n helpers) */
(function () {
  // ضع رابط Web app من Apps Script هنا (ينتهي بـ /exec). إذا تُرك فارغاً يعمل النظام بوضع تجريبي على هذا الجهاز فقط.
  const API_URL = "https://script.google.com/macros/s/AKfycbxgKAl8hBs6naslCr8HZ_WALE413Xu90n1iBTCjVilqB-Bx9qlm3NE5NrRld_dtCP-dPg/exec";

  const CATS = [
    { id: "elec",  ic: "⚡", ar: "كهرباء",           bn: "বিদ্যুৎ",                    en: "Electrical" },
    { id: "plumb", ic: "🚿", ar: "سباكة ومياه",      bn: "পানি ও প্লাম্বিং",             en: "Plumbing" },
    { id: "ac",    ic: "❄️", ar: "مكيفات",           bn: "এসি",                        en: "A/C" },
    { id: "appl",  ic: "🔌", ar: "أجهزة (ثلاجة، غسالة…)", bn: "যন্ত্রপাতি (ফ্রিজ, ওয়াশিং মেশিন…)", en: "Appliances" },
    { id: "door",  ic: "🚪", ar: "أبواب ونجارة وأقفال", bn: "দরজা, তালা ও কাঠের কাজ",    en: "Doors & carpentry" },
    { id: "paint", ic: "🎨", ar: "دهان وجدران",       bn: "রং ও দেয়াল",                  en: "Paint & walls" },
    { id: "furn",  ic: "🛋️", ar: "أثاث",             bn: "আসবাবপত্র",                   en: "Furniture" },
    { id: "other", ic: "🛠️", ar: "أخرى",             bn: "অন্যান্য",                    en: "Other" }
  ];
  const COMMON = "__common";

  /* ---------------- demo store (localStorage) ---------------- */
  const DK = "mx-demo-v2";
  function demoLoad() {
    try { const d = JSON.parse(localStorage.getItem(DK)); if (d && d.branches) return d; } catch (e) {}
    const B = [
      ["b1", "الحي التجاري", "আল-হাই আত-তিজারি"], ["b2", "المعتزة – صلالة الوسطى", "আল-মু'তাজ্জা (সালালাহ ওয়াস্তা)"],
      ["b3", "عوقد الشمالية", "আওকাদ উত্তর"], ["b4", "عوقد مربع ب", "আওকাদ ব্লক বি"], ["b5", "الوادي", "আল-ওয়াদি"],
      ["b6", "الحصيلة", "আল-হাসিলা"], ["b7", "السعادة", "আস-সাআদা"], ["b8", "السعادة نستو", "আস-সাআদা নেস্টো"]
    ].map((b, i) => ({ id: b[0], name_ar: b[1], name_bn: b[2], order: i + 1 }));
    const units = [];
    B.forEach(b => { for (let f = 1; f <= 3; f++) for (let n = 1; n <= 6; n++) units.push({ id: "u" + b.id + f + n, branchId: b.id, unit: String(f * 100 + n), order: units.length }); });
    const now = Date.now(), iso = m => new Date(now - m * 60000).toISOString();
    const d = {
      pin: "1234", serial: 3, branches: B, units,
      areas: ["مدخل البناية|বিল্ডিংয়ের প্রবেশদ্বার", "ممر الدور 1|১ম তলার করিডর", "السطح|ছাদ"].map((s, i) => ({ id: "a" + i, branchId: "b7", name_ar: s.split("|")[0], name_bn: s.split("|")[1], order: i + 1 })),
      reporters: [
        { id: "r1", branchId: "b1", name: "جلشان", phone: "", active: true },
        { id: "r2", branchId: "b7", name: "باسل", phone: "", active: true },
        { id: "r3", branchId: "b5", name: "عبدالقادر", phone: "", active: true }
      ],
      team: [
        { id: "t1", name: "محي الدين", phone: "", location: "الورشة الرئيسية", specialty: "مشرف الصيانة", active: true },
        { id: "t2", name: "فني كهرباء (مثال)", phone: "", location: "السعادة", specialty: "كهرباء", active: true }
      ],
      tickets: [
        { id: "T1", serial: 1, createdAt: iso(300), branchId: "b7", unit: "203", reporterId: "r2", reporterName: "باسل", category: "ac", priority: "urgent", description: "المكيف لا يبرد – مثال تجريبي", photoId: "", status: "new", assignedTo: "", adminNote: "", updatedAt: iso(300), closedAt: "", fixPhotoId: "" },
        { id: "T2", serial: 2, createdAt: iso(90), branchId: "b1", unit: "105", reporterId: "r1", reporterName: "جلشان", category: "plumb", priority: "normal", description: "تسريب تحت المغسلة – مثال", photoId: "", status: "progress", assignedTo: "t2", adminNote: "", updatedAt: iso(60), closedAt: "", fixPhotoId: "" },
        { id: "T3", serial: 3, createdAt: iso(2000), branchId: "b5", unit: "301", reporterId: "r3", reporterName: "عبدالقادر", category: "elec", priority: "normal", description: "لمبة الحمام – مثال", photoId: "", status: "done", assignedTo: "t2", adminNote: "تم", updatedAt: iso(1500), closedAt: iso(1500), fixPhotoId: "" }
      ]
    };
    demoSave(d); return d;
  }
  function demoSave(d) { try { localStorage.setItem(DK, JSON.stringify(d)); } catch (e) {} }
  const TBL = { Branches: "branches", Units: "units", Areas: "areas", Reporters: "reporters", Team: "team", Tickets: "tickets" };

  async function demoApi(a, req) {
    await new Promise(r => setTimeout(r, 250));
    const d = demoLoad();
    if (a === "config") return {
      ok: true, branches: d.branches, units: d.units, areas: d.areas,
      reporters: d.team.filter(r => r.active !== false).map(r => ({ id: r.id, branchId: "", name: r.name })),
      open: d.tickets.filter(t => t.status !== "done").map(t => ({ id: t.id, serial: t.serial, branchId: t.branchId, unit: t.unit, category: t.category, priority: t.priority, status: t.status, createdAt: t.createdAt }))
    };
    if (a === "report") {
      d.serial++; const now = new Date().toISOString();
      d.tickets.push({ id: "T" + Date.now(), serial: d.serial, createdAt: now, branchId: req.branchId, unit: String(req.unit), reporterId: req.reporterId, reporterName: req.reporterName, category: req.category, priority: req.priority, description: req.description || "", photoId: req.photo || "", status: "new", assignedTo: "", adminNote: "", updatedAt: now, closedAt: "", fixPhotoId: "" });
      demoSave(d); return { ok: true, serial: d.serial };
    }
    if (String(req.pin) !== String(d.pin)) return { ok: false, error: "pin" };
    if (a === "login") return { ok: true };
    if (a === "admin") return { ok: true, branches: d.branches, units: d.units, areas: d.areas, reporters: d.reporters, team: d.team, tickets: d.tickets };
    if (a === "update") {
      const t = d.tickets.find(x => x.id === req.id); if (!t) return { ok: false, error: "not_found" };
      ["status", "assignedTo", "adminNote"].forEach(k => { if (req[k] !== undefined) t[k] = req[k]; });
      if (req.fixPhoto) t.fixPhotoId = req.fixPhoto;
      t.updatedAt = new Date().toISOString(); t.closedAt = t.status === "done" ? (t.closedAt || t.updatedAt) : "";
      demoSave(d); return { ok: true, ticket: t };
    }
    if (a === "upsert") {
      const arr = d[TBL[req.table]]; const row = req.row; if (!row.id) row.id = req.table[0].toLowerCase() + Date.now().toString(36);
      const i = arr.findIndex(x => x.id === row.id); if (i >= 0) Object.assign(arr[i], row); else arr.push(row);
      demoSave(d); return { ok: true, row };
    }
    if (a === "remove") { const k = TBL[req.table]; d[k] = d[k].filter(x => x.id !== req.id); demoSave(d); return { ok: true }; }
    if (a === "addUnits") {
      const ex = d.units.filter(u => u.branchId === req.branchId).map(u => u.unit); let n = 0;
      req.units.forEach(u => { u = String(u).trim(); if (u && !ex.includes(u)) { ex.push(u); d.units.push({ id: "u" + Date.now() + n, branchId: req.branchId, unit: u, order: d.units.length }); n++; } });
      demoSave(d); return { ok: true, added: n };
    }
    if (a === "bulk") {
      const arr = d[TBL[req.table]]; let n = 0; const key = o => o.branchId + "|" + (req.table === "Units" ? o.unit : o.name_ar);
      const ex = new Set(arr.map(key));
      req.rows.forEach((o, i) => { if (ex.has(key(o))) return; ex.add(key(o)); arr.push(Object.assign({ id: req.table[0].toLowerCase() + Date.now() + i }, o)); n++; });
      demoSave(d); return { ok: true, added: n };
    }
    if (a === "setPin") { d.pin = String(req.newPin); demoSave(d); return { ok: true }; }
    return { ok: false, error: "unknown_action" };
  }

  async function api(action, data) {
    const req = Object.assign({ action }, data || {});
    if (!API_URL) return demoApi(action, req);
    const r = await fetch(API_URL, { method: "POST", body: JSON.stringify(req), headers: { "Content-Type": "text/plain;charset=utf-8" } });
    return r.json();
  }

  /* ---------------- helpers ---------------- */
  function photoUrl(id, w) {
    if (!id) return "";
    if (id.startsWith("data:")) return id;
    return "https://lh3.googleusercontent.com/d/" + id + (w ? "=w" + w : "");
  }
  function compress(file, max = 1280, q = 0.72) {
    return new Promise((res, rej) => {
      const img = new Image(); const url = URL.createObjectURL(file);
      img.onload = () => {
        let { width: w, height: h } = img; const s = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * s); h = Math.round(h * s);
        const c = document.createElement("canvas"); c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h); URL.revokeObjectURL(url);
        res(c.toDataURL("image/jpeg", q));
      };
      img.onerror = rej; img.src = url;
    });
  }
  function ago(iso, lang) {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso)) / 60000));
    const T = {
      ar: ["الآن", "منذ %d د", "منذ %d س", "منذ %d يوم"],
      bn: ["এইমাত্র", "%d মিনিট আগে", "%d ঘণ্টা আগে", "%d দিন আগে"],
      en: ["just now", "%dm ago", "%dh ago", "%dd ago"]
    }[lang] || [];
    if (m < 1) return T[0];
    if (m < 60) return T[1].replace("%d", m);
    if (m < 1440) return T[2].replace("%d", Math.floor(m / 60));
    return T[3].replace("%d", Math.floor(m / 1440));
  }
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const unitSort = (a, b) => String(a.unit).localeCompare(String(b.unit), "en", { numeric: true });
  function parseUnits(txt) {
    const out = [];
    String(txt).split(/[,،\n]+/).map(s => s.trim()).filter(Boolean).forEach(p => {
      const m = p.match(/^([A-Za-z]*)(\d+)\s*[-–]\s*([A-Za-z]*)(\d+)$/);
      if (m && Number(m[4]) >= Number(m[2]) && Number(m[4]) - Number(m[2]) < 300) {
        for (let i = Number(m[2]); i <= Number(m[4]); i++) out.push(m[1] + i);
      } else out.push(p);
    });
    return out;
  }

  /* ---- floors / areas helpers ---- */
  const floorOf = u => { const m = String(u).match(/(?:^|[^\d])(\d)\d\d(?:[^\d]|$)/); return m ? m[1] : ""; };
  const nat = (a, b) => String(a).localeCompare(String(b), "en", { numeric: true });
  function groupUnits(list) {
    const g = {}; list.forEach(u => { const f = floorOf(u); (g[f] = g[f] || []).push(u); });
    return Object.keys(g).sort((a, b) => a === "" ? 1 : b === "" ? -1 : a - b).map(f => ({ floor: f, items: g[f].sort(nat) }));
  }
  const ORD = ["", "১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম", "৯ম"];
  function floorName(f, lang) {
    if (f === "") return { ar: "وحدات أخرى", bn: "অন্যান্য ইউনিট", en: "Other units" }[lang];
    return lang === "ar" ? "الدور " + f : lang === "bn" ? ORD[f] + " তলা" : "Floor " + f;
  }
  // facility is stored on a ticket as "@" + Arabic name
  function unitLabel(areas, u, lang, commonLabel) {
    if (u === COMMON) return commonLabel;
    if (String(u).charAt(0) === "@") { const n = String(u).slice(1), a = (areas || []).find(x => x.name_ar === n); return a ? (lang === "bn" ? (a.name_bn || a.name_ar) : a.name_ar) : n; }
    return u;
  }
  window.MX = { api, demo: !API_URL, CATS, COMMON, photoUrl, compress, ago, esc, unitSort, parseUnits, floorOf, groupUnits, floorName, unitLabel, nat };
})();

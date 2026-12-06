/**
 * نظام الصيانة – نسائم صلالة  |  Maintenance System – Nassayem Salalah
 * Backend: Google Apps Script + Google Sheet + Google Drive (photos)
 *
 * طريقة التركيب (مرة واحدة):
 *  1) أنشئ Google Sheet جديد باسم "NassayemMaintenance-DB"
 *  2) Extensions > Apps Script  → امسح الموجود والصق هذا الملف كاملاً
 *  3) من القائمة اختر الدالة setup ثم Run  (يطلب الصلاحيات → Allow)
 *  4) Deploy > New deployment > Web app
 *       Execute as: Me      Who has access: Anyone
 *  5) انسخ رابط الـ Web app (ينتهي بـ /exec) وضعه في maintenance/mx-core.js في API_URL
 *
 * رمز المشرف الافتراضي: 1234  (غيّره من لوحة المشرف > الإعدادات)
 */

var TABLES = {
  Branches:  ['id', 'name_ar', 'name_bn', 'order'],
  Units:     ['id', 'branchId', 'unit', 'order'],
  Areas:     ['id', 'branchId', 'name_ar', 'name_bn', 'order'],   // المرافق: ممرات، سطح، استقبال، مدخل…
  Reporters: ['id', 'branchId', 'name', 'phone', 'active'],
  Team:      ['id', 'name', 'phone', 'location', 'specialty', 'active'],
  Tickets:   ['id', 'serial', 'createdAt', 'branchId', 'unit', 'reporterId', 'reporterName',
              'category', 'priority', 'description', 'photoId', 'status', 'assignedTo',
              'adminNote', 'updatedAt', 'closedAt', 'fixPhotoId'],
  Log:       ['at', 'ticketId', 'action', 'by', 'details'],
  Settings:  ['key', 'value']
};

var SEED_BRANCHES = [
  ['b1', 'الحي التجاري', 'আল-হাই আত-তিজারি', 1],
  ['b2', 'المعتزة – صلالة الوسطى', 'আল-মু\'তাজ্জা (সালালাহ ওয়াস্তা)', 2],
  ['b3', 'عوقد الشمالية', 'আওকাদ উত্তর', 3],
  ['b4', 'عوقد مربع ب', 'আওকাদ ব্লক বি', 4],
  ['b5', 'الوادي', 'আল-ওয়াদি', 5],
  ['b6', 'الحصيلة', 'আল-হাসিলা', 6],
  ['b7', 'السعادة', 'আস-সাআদা', 7],
  ['b8', 'السعادة نستو', 'আস-সাআদা নেস্টো', 8]
];

/* ---------- setup ---------- */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(TABLES).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(TABLES[name]);
      sh.getRange(1, 1, 1, TABLES[name].length).setFontWeight('bold').setBackground('#155e5c').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
  });
  var b = ss.getSheetByName('Branches');
  if (b.getLastRow() === 1) b.getRange(2, 1, SEED_BRANCHES.length, 4).setValues(SEED_BRANCHES);
  if (!getSetting_('pin')) setSetting_('pin', '1234');
  if (!getSetting_('serial')) setSetting_('serial', '0');
  if (!getSetting_('folderId')) {
    var f = DriveApp.createFolder('صور بلاغات الصيانة – نسائم صلالة');
    setSetting_('folderId', f.getId());
  }
  var s1 = ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0) ss.deleteSheet(s1);
  return 'OK';
}

/* ---------- HTTP ---------- */
function doGet() {
  return out_({ ok: true, service: 'nassayem-maintenance' });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents || '{}'); } catch (err) { return out_({ ok: false, error: 'bad_json' }); }
  try {
    var a = req.action;
    if (a === 'config') return out_(publicConfig_());
    if (a === 'report') return out_(createTicket_(req));
    // ---- admin (PIN) ----
    if (String(req.pin || '') !== String(getSetting_('pin'))) return out_({ ok: false, error: 'pin' });
    if (a === 'login') return out_({ ok: true });
    if (a === 'admin') return out_(adminData_());
    if (a === 'update') return out_(updateTicket_(req));
    if (a === 'upsert') return out_(upsert_(req.table, req.row));
    if (a === 'remove') return out_(remove_(req.table, req.id));
    if (a === 'addUnits') return out_(addUnits_(req.branchId, req.units));
    if (a === 'bulk') return out_(bulkAdd_(req.table, req.rows));
    if (a === 'setPin') { if (!/^\d{4,8}$/.test(String(req.newPin))) return out_({ ok: false, error: 'pin_format' }); setSetting_('pin', String(req.newPin)); return out_({ ok: true }); }
    return out_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ---------- actions ---------- */
function publicConfig_() {
  var tickets = rows_('Tickets').filter(function (t) { return t.status !== 'done'; });
  return {
    ok: true,
    branches: rows_('Branches'),
    units: rows_('Units'), areas: rows_('Areas'),
    // المبلّغون = فريق الصيانة (الأسماء فقط، بدون أرقام)
    reporters: rows_('Team').filter(function (r) { return String(r.active) !== 'false'; })
      .map(function (r) { return { id: r.id, branchId: '', name: r.name }; }),
    open: tickets.map(function (t) {
      return { id: t.id, serial: t.serial, branchId: t.branchId, unit: t.unit, category: t.category,
               priority: t.priority, status: t.status, createdAt: t.createdAt };
    })
  };
}

function adminData_() {
  return {
    ok: true,
    branches: rows_('Branches'), units: rows_('Units'), areas: rows_('Areas'),
    team: rows_('Team'), tickets: rows_('Tickets')
  };
}

function createTicket_(r) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    if (!r.branchId || !r.unit || !r.category) return { ok: false, error: 'missing' };
    var rep = rows_('Team').filter(function (m) { return m.id === r.reporterId && String(m.active) !== 'false'; })[0];
    if (!rep) return { ok: false, error: 'reporter' };   // لا يُقبل بلاغ إلا من اسم موجود في الفريق
    r.reporterName = rep.name;
    var serial = Number(getSetting_('serial') || 0) + 1;
    setSetting_('serial', String(serial));
    var photoId = r.photo ? savePhoto_(r.photo, 'MX-' + serial) : '';
    var now = new Date().toISOString();
    var t = {
      id: 'T' + Date.now().toString(36) + Math.floor(Math.random() * 1e4),
      serial: serial, createdAt: now, branchId: r.branchId, unit: String(r.unit),
      reporterId: r.reporterId || '', reporterName: r.reporterName || '',
      category: r.category, priority: r.priority === 'urgent' ? 'urgent' : 'normal',
      description: String(r.description || '').slice(0, 1500), photoId: photoId,
      status: 'new', assignedTo: '', adminNote: '', updatedAt: now, closedAt: '', fixPhotoId: ''
    };
    appendObj_('Tickets', t);
    log_(t.id, 'created', t.reporterName, t.category + ' / ' + t.priority);
    return { ok: true, serial: serial, id: t.id };
  } finally { lock.releaseLock(); }
}

function updateTicket_(r) {
  var sh = sheet_('Tickets'); var data = sh.getDataRange().getValues(); var h = data[0];
  for (var i = 1; i < data.length; i++) {
    if (data[i][0] === r.id) {
      var row = toObj_(h, data[i]);
      ['status', 'assignedTo', 'adminNote'].forEach(function (k) { if (r[k] !== undefined) row[k] = r[k]; });
      if (r.fixPhoto) row.fixPhotoId = savePhoto_(r.fixPhoto, 'MX-' + row.serial + '-fixed');
      row.updatedAt = new Date().toISOString();
      if (row.status === 'done' && !row.closedAt) row.closedAt = row.updatedAt;
      if (row.status !== 'done') row.closedAt = '';
      sh.getRange(i + 1, 1, 1, h.length).setValues([h.map(function (k) { return row[k]; })]);
      log_(r.id, 'update', 'admin', JSON.stringify({ status: row.status, assignedTo: row.assignedTo }));
      return { ok: true, ticket: row };
    }
  }
  return { ok: false, error: 'not_found' };
}

function upsert_(table, row) {
  if (['Branches', 'Units', 'Areas', 'Reporters', 'Team'].indexOf(table) < 0) return { ok: false, error: 'table' };
  var sh = sheet_(table); var data = sh.getDataRange().getValues(); var h = data[0];
  if (!row.id) row.id = table.charAt(0).toLowerCase() + Date.now().toString(36);
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(row.id)) {
      var cur = toObj_(h, data[i]); Object.keys(row).forEach(function (k) { cur[k] = row[k]; });
      sh.getRange(i + 1, 1, 1, h.length).setValues([h.map(function (k) { return cur[k] === undefined ? '' : cur[k]; })]);
      return { ok: true, row: cur };
    }
  }
  appendObj_(table, row);
  return { ok: true, row: row };
}

function remove_(table, id) {
  if (['Branches', 'Units', 'Areas', 'Reporters', 'Team', 'Tickets'].indexOf(table) < 0) return { ok: false, error: 'table' };
  var sh = sheet_(table); var data = sh.getDataRange().getValues();
  for (var i = data.length - 1; i >= 1; i--) if (String(data[i][0]) === String(id)) sh.deleteRow(i + 1);
  return { ok: true };
}

function addUnits_(branchId, units) {
  var existing = rows_('Units').filter(function (u) { return u.branchId === branchId; })
    .map(function (u) { return String(u.unit); });
  var add = []; var n = existing.length;
  (units || []).forEach(function (u) {
    u = String(u).trim();
    if (u && existing.indexOf(u) < 0) { existing.push(u); add.push(['u' + Date.now().toString(36) + add.length, branchId, u, ++n]); }
  });
  if (add.length) { var sh = sheet_('Units'); var r0 = sh.getLastRow() + 1; sh.getRange(r0, 3, add.length, 1).setNumberFormat('@'); sh.getRange(r0, 1, add.length, 4).setValues(add); }
  return { ok: true, added: add.length };
}

/* إضافة جماعية (استيراد قوائم الشقق والمرافق) – تتجاهل المكرر */
function bulkAdd_(table, rows) {
  if (['Units', 'Areas'].indexOf(table) < 0) return { ok: false, error: 'table' };
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var head = TABLES[table], sh = sheet_(table), data = sh.getDataRange().getValues(), h = data[0];
    var key = function (o) { return o.branchId + '|' + (table === 'Units' ? o.unit : o.name_ar); };
    var exist = {}; for (var i = 1; i < data.length; i++) exist[key(toObj_(h, data[i]))] = 1;
    var add = [], base = Date.now().toString(36);
    (rows || []).forEach(function (o, i) {
      var k = key(o); if (exist[k]) return; exist[k] = 1;
      o.id = table.charAt(0).toLowerCase() + base + i;
      add.push(head.map(function (c) { return o[c] === undefined ? '' : o[c]; }));
    });
    if (add.length) {
      var r0 = sh.getLastRow() + 1;
      if (table === 'Units') sh.getRange(r0, 3, add.length, 1).setNumberFormat('@');
      sh.getRange(r0, 1, add.length, head.length).setValues(add);
    }
    return { ok: true, added: add.length };
  } finally { lock.releaseLock(); }
}

/* ---------- helpers ---------- */
function savePhoto_(dataUrl, name) {
  var m = String(dataUrl).match(/^data:(image\/\w+);base64,(.+)$/);
  if (!m) return '';
  var folder = DriveApp.getFolderById(getSetting_('folderId'));
  var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], name + '.jpg'));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return f.getId();
}
function sheet_(n) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(n);
  if (!sh && TABLES[n]) {   // ينشئ الورقة تلقائياً إذا لم تكن موجودة (مثل ورقة المرافق)
    sh = ss.insertSheet(n); sh.appendRow(TABLES[n]);
    sh.getRange(1, 1, 1, TABLES[n].length).setFontWeight('bold').setBackground('#155e5c').setFontColor('#ffffff'); sh.setFrozenRows(1);
  }
  return sh;
}
function toObj_(h, r) { var o = {}; h.forEach(function (k, i) { o[k] = r[i] instanceof Date ? r[i].toISOString() : r[i]; }); return o; }
function rows_(n) { var d = sheet_(n).getDataRange().getValues(); var h = d.shift(); return d.filter(function (r) { return r[0] !== ''; }).map(function (r) { return toObj_(h, r); }); }
function appendObj_(n, o) { sheet_(n).appendRow(TABLES[n].map(function (k) { return o[k] === undefined ? '' : o[k]; })); }
function getSetting_(k) { var d = sheet_('Settings').getDataRange().getValues(); for (var i = 1; i < d.length; i++) if (d[i][0] === k) return String(d[i][1]); return ''; }
function setSetting_(k, v) { var sh = sheet_('Settings'); var d = sh.getDataRange().getValues(); for (var i = 1; i < d.length; i++) if (d[i][0] === k) { sh.getRange(i + 1, 2).setValue(v); return; } sh.appendRow([k, v]); }
function log_(id, action, by, details) { sheet_('Log').appendRow([new Date().toISOString(), id, action, by, details]); }
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

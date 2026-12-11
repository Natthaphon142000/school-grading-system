/**
 * =====================================================================
 *  ระบบสารสนเทศงานทะเบียนและวัดผล (School Academic & Grading Management System)
 *  Backend : Google Apps Script (V8 runtime) + Google Sheets
 *  ติดตั้ง : วางไฟล์ทั้งหมด > รัน setup() 1 ครั้ง > Deploy เป็น Web app
 * =====================================================================
 */

/* ============================ 1. CONSTANTS ============================ */
const APP_NAME = 'ระบบงานทะเบียนและวัดผล';
const TZ = 'Asia/Bangkok';
const SESSION_TTL = 6 * 60 * 60;            // วินาที (สูงสุดของ CacheService)
const HASH_ROUNDS = 300;
const ACTIVE_STATUSES = ['กำลังศึกษา', 'ย้ายเข้า'];
const STUDENT_STATUSES = ['กำลังศึกษา', 'ย้ายเข้า', 'ย้ายออก', 'พักการเรียน', 'จบการศึกษา', 'ลาออก'];
const SPECIALS = ['ร', 'มส'];
const ATT_STATUSES = ['ม', 'ส', 'ล', 'ป', 'ข'];   // มา สาย ลา ป่วย ขาด
const PRESENT_STATUSES = ['ม', 'ส'];               // นับเป็นเวลาเรียน
const ACTIVITY_LIST = ['แนะแนว', 'ลูกเสือ/เนตรนารี/ยุวกาชาด', 'ชุมนุม', 'กิจกรรมเพื่อสังคมและสาธารณประโยชน์'];
const GRADE_SCALE = [[80, '4'], [75, '3.5'], [70, '3'], [65, '2.5'], [60, '2'], [55, '1.5'], [50, '1'], [0, '0']];

const SCHEMA = {
  Settings:    ['key', 'value', 'updated_at'],
  Terms:       ['term_id', 'year', 'term', 'start_date', 'end_date', 'is_current', 'status', 'locked', 'updated_at'],
  Users:       ['user_id', 'username', 'password_hash', 'salt', 'prefix', 'first_name', 'last_name', 'role', 'position',
                'department', 'phone', 'email', 'active', 'must_change', 'created_at', 'updated_at'],
  Students:    ['citizen_id', 'student_code', 'prefix', 'first_name', 'last_name', 'gender', 'birth_date', 'grade', 'room',
                'number', 'status', 'status_date', 'note', 'updated_at'],
  Subjects:    ['subject_id', 'code', 'name', 'grade', 'type', 'learning_area', 'credit', 'hours', 'ratio_collect',
                'ratio_exam', 'active', 'updated_at'],
  Assignments: ['assign_id', 'term_id', 'subject_id', 'teacher_id', 'grade', 'room', 'updated_at'],
  Homerooms:   ['hr_id', 'term_id', 'grade', 'room', 'teacher_id', 'teacher2_id', 'updated_at'],
  ScoreItems:  ['item_id', 'assign_id', 'name', 'indicator', 'category', 'max_score', 'seq', 'updated_at'],
  Grades:      ['grade_key', 'assign_id', 'term_id', 'citizen_id', 'scores_json', 'collect_score', 'exam_score', 'total',
                'grade', 'special', 'final_grade', 'remedial_json', 'char_json', 'char_score', 'rtw_score', 'updated_by', 'updated_at'],
  Attendance:  ['att_key', 'assign_id', 'date', 'period', 'records_json', 'updated_by', 'updated_at'],
  Activities:  ['act_key', 'term_id', 'citizen_id', 'activity', 'result', 'note', 'updated_by', 'updated_at'],
  Health:      ['health_key', 'term_id', 'citizen_id', 'weight', 'height', 'bmi', 'status', 'measured_date', 'updated_by', 'updated_at'],
  Comments:    ['comment_key', 'term_id', 'citizen_id', 'comment', 'updated_by', 'updated_at'],
  AuditLog:    ['ts', 'user_id', 'user_name', 'action', 'entity', 'entity_id', 'detail']
};

const DEFAULT_TPL5 = {
  title: 'แบบบันทึกผลการพัฒนาคุณภาพผู้เรียน', code: 'ปพ.5',
  show_cover: true, show_attendance: true, show_scores: true, show_eval: true,
  col_student_code: true, col_indicator: true, col_split: true, col_remedial: true, col_att_pct: true,
  sign_teacher: true, sign_measure: true, sign_academic: true, sign_director: true, footer_note: ''
};
const DEFAULT_TPL6 = {
  title: 'รายงานผลการพัฒนาคุณภาพผู้เรียนรายบุคคล', code: 'ปพ.6',
  col_type: true, col_credit: true, col_hours: true, col_split: false, col_total: true, col_char: false, col_rtw: false,
  show_eval: true, show_activities: true, show_attendance: true, show_health: true, show_comment: true,
  sign_homeroom: true, sign_director: true, sign_parent: true
};
const SETTING_KEYS = ['school_name', 'school_name_en', 'area_office', 'address', 'logo_url', 'header_line',
  'director_name', 'director_title', 'academic_name', 'academic_title', 'measure_name', 'measure_title',
  'registrar_name', 'registrar_title', 'pass_attendance', 'portal_require_birthdate', 'portal_show_grade',
  'allow_remedial_when_locked', 'gpa_special_as_zero', 'default_password', 'tpl_pp5', 'tpl_pp6'];

/* ============================ 2. WEB ENTRY ============================ */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle(APP_NAME)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}
/** API สำหรับหน้าเว็บที่โฮสต์ภายนอก (GitHub Pages) — รับ JSON {action, payload, token} แบบ text/plain */
function doPost(e) {
  let out;
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = api(String(body.action || ''), body.payload || {}, String(body.token || ''));
  } catch (err) {
    out = JSON.stringify({ ok: false, error: 'คำขอไม่ถูกต้อง' });
  }
  return ContentService.createTextOutput(out).setMimeType(ContentService.MimeType.JSON);
}
function include(name) { return HtmlService.createHtmlOutputFromFile(name).getContent(); }

/* ============================ 3. ROUTER ============================ */
const ROUTES = {
  // public
  portalInit:       { auth: 'public', fn: portalInit_ },
  portalLookup:     { auth: 'public', fn: portalLookup_ },
  login:            { auth: 'public', fn: login_ },
  // signed-in (teacher / admin) — ตรวจสิทธิ์รายรายการภายในฟังก์ชัน
  bootstrap:        { auth: 'user', fn: bootstrap_ },
  logout:           { auth: 'user', fn: logout_ },
  changePassword:   { auth: 'user', fn: changePassword_, lock: true },
  myWork:           { auth: 'user', fn: myWork_ },
  getGradebook:     { auth: 'user', fn: getGradebook_ },
  saveScoreItems:   { auth: 'user', fn: saveScoreItems_, lock: true },
  saveScores:       { auth: 'user', fn: saveScores_, lock: true },
  saveRemedial:     { auth: 'user', fn: saveRemedial_, lock: true },
  saveEvaluation:   { auth: 'user', fn: saveEvaluation_, lock: true },
  getAttendance:    { auth: 'user', fn: getAttendance_ },
  saveAttendance:   { auth: 'user', fn: saveAttendance_, lock: true },
  deleteAttendance: { auth: 'user', fn: deleteAttendance_, lock: true },
  getHomeroom:      { auth: 'user', fn: getHomeroom_ },
  saveHealth:       { auth: 'user', fn: saveHealth_, lock: true },
  saveActivities:   { auth: 'user', fn: saveActivities_, lock: true },
  saveComments:     { auth: 'user', fn: saveComments_, lock: true },
  pp5Data:          { auth: 'user', fn: getGradebook_ },
  pp6Data:          { auth: 'user', fn: pp6Data_ },
  // admin only
  adminStats:       { auth: 'admin', fn: adminStats_ },
  saveTerm:         { auth: 'admin', fn: saveTerm_, lock: true },
  setTermState:     { auth: 'admin', fn: setTermState_, lock: true },
  deleteTerm:       { auth: 'admin', fn: deleteTerm_, lock: true },
  copyAssignments:  { auth: 'admin', fn: copyAssignments_, lock: true },
  listStudents:     { auth: 'admin', fn: listStudents_ },
  saveStudent:      { auth: 'admin', fn: saveStudent_, lock: true },
  deleteStudent:    { auth: 'admin', fn: deleteStudent_, lock: true },
  setStudentStatus: { auth: 'admin', fn: setStudentStatus_, lock: true },
  importStudents:   { auth: 'admin', fn: importStudents_, lock: true },
  listUsers:        { auth: 'admin', fn: listUsers_ },
  saveUser:         { auth: 'admin', fn: saveUser_, lock: true },
  deleteUser:       { auth: 'admin', fn: deleteUser_, lock: true },
  resetPassword:    { auth: 'admin', fn: resetPassword_, lock: true },
  importUsers:      { auth: 'admin', fn: importUsers_, lock: true },
  importSubjects:   { auth: 'admin', fn: importSubjects_, lock: true },
  healthExport:     { auth: 'admin', fn: healthExport_ },
  gradeExport:      { auth: 'admin', fn: gradeExportYear_ },
  saveSubject:      { auth: 'admin', fn: saveSubject_, lock: true },
  deleteSubject:    { auth: 'admin', fn: deleteSubject_, lock: true },
  saveAssignments:  { auth: 'admin', fn: saveAssignments_, lock: true },
  deleteAssignment: { auth: 'admin', fn: deleteAssignment_, lock: true },
  saveHomeroom:     { auth: 'admin', fn: saveHomeroom_, lock: true },
  deleteHomeroom:   { auth: 'admin', fn: deleteHomeroom_, lock: true },
  getSettings:      { auth: 'admin', fn: function () { return getSettings_(); } },
  saveSettings:     { auth: 'admin', fn: saveSettings_, lock: true },
  listAudit:        { auth: 'admin', fn: listAudit_ }
};

/** จุดเรียกเดียวจาก google.script.run.api(action, payload, token) — ตอบกลับเป็น JSON string */
function api(action, payload, token) {
  try {
    const route = ROUTES[action];
    if (!route) throw new Error('ไม่รู้จักคำสั่ง: ' + action);
    let user = null;
    if (route.auth !== 'public') {
      user = getSession_(token);
      if (!user) throw new Error('SESSION_EXPIRED');
      if (route.auth === 'admin' && user.role !== 'ADMIN') throw new Error('คุณไม่มีสิทธิ์ใช้งานส่วนนี้');
    }
    const p = payload || {};
    const data = route.lock ? withLock_(function () { return route.fn(p, user); }) : route.fn(p, user);
    return JSON.stringify({ ok: true, data: data === undefined ? null : data });
  } catch (e) {
    return JSON.stringify({ ok: false, error: (e && e.message) ? e.message : String(e) });
  }
}

/* ============================ 4. UTILITIES ============================ */
function now_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss'); }
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function uid_(p) { return p + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
function num_(v) { if (v === '' || v === null || v === undefined) return null; const n = Number(v); return isNaN(n) ? null : n; }
function r2_(n) { return Math.round(n * 100) / 100; }
function json_(s, d) { try { return s ? JSON.parse(s) : d; } catch (e) { return d; } }
function strip_(o) { if (!o) return o; const c = Object.assign({}, o); delete c._row; return c; }
function fullName_(u) { return u ? ((u.prefix || '') + (u.first_name || '') + ' ' + (u.last_name || '')).trim() : ''; }
function gradeKey_(g) { return String(g || '').replace(/\s/g, ''); }
function roomKey_(r) { return String(r || '').trim(); }
function normId_(v) {
  const s = String(v || '').replace(/[\s-]/g, '').toUpperCase();
  return /^(\d{13}|G\d{12})$/.test(s) ? s : '';
}
function normBirth_(v) {  // คืนค่า ddmmyyyy (พ.ศ.) สำหรับเปรียบเทียบ
  const s = String(v || '').trim(); let d, m, y, x;
  if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) { y = +x[1]; m = +x[2]; d = +x[3]; }
  else if ((x = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/))) { d = +x[1]; m = +x[2]; y = +x[3]; }
  else return '';
  if (y < 2400) y += 543;
  return ('0' + d).slice(-2) + ('0' + m).slice(-2) + y;
}
function isAdmin_(u) { return !!u && u.role === 'ADMIN'; }

/* ============================ 5. DATABASE LAYER ============================ */
let _DB = {};   // cache ต่อ 1 execution

function sh_(name) {
  const ss = SpreadsheetApp.getActive();
  let s = ss.getSheetByName(name);
  if (!s && SCHEMA[name]) {   // ชีตที่เพิ่มในเวอร์ชันใหม่ สร้างให้อัตโนมัติ ไม่ต้องรัน setup() ซ้ำ
    s = ss.insertSheet(name);
    const cols = SCHEMA[name];
    s.getRange(1, 1, s.getMaxRows(), cols.length).setNumberFormat('@');
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e0e7ff');
    s.setFrozenRows(1);
  }
  if (!s) throw new Error('ไม่พบชีต "' + name + '" กรุณารันฟังก์ชัน setup()');
  return s;
}
function readAll_(name) {
  if (_DB[name]) return _DB[name];
  const s = sh_(name), cols = SCHEMA[name], last = s.getLastRow();
  let rows = [];
  if (last > 1) {
    const vals = s.getRange(2, 1, last - 1, cols.length).getDisplayValues();
    for (let i = 0; i < vals.length; i++) {
      if (vals[i][0] === '') continue;
      const o = { _row: i + 2 };
      for (let j = 0; j < cols.length; j++) o[cols[j]] = vals[i][j];
      rows.push(o);
    }
  }
  _DB[name] = rows;
  return rows;
}
function mapBy_(name, col) { const m = {}; readAll_(name).forEach(function (r) { m[r[col]] = r; }); return m; }
function findBy_(name, col, val) { val = String(val); return readAll_(name).find(function (r) { return r[col] === val; }) || null; }
function ensureRows_(s, n) { const m = s.getMaxRows(); if (m < n) s.insertRowsAfter(m, n - m + 50); }
function toArr_(cols, r) { return cols.map(function (c) { return (r[c] === null || r[c] === undefined) ? '' : String(r[c]); }); }

/** เขียนทับข้อมูลทั้งชีต (ใช้กับการลบ หรือการแก้ไขจำนวนมาก) */
function writeRows_(name, rows) {
  const s = sh_(name), cols = SCHEMA[name], last = s.getLastRow();
  if (last > 1) s.getRange(2, 1, last - 1, cols.length).clearContent();
  if (rows.length) {
    ensureRows_(s, rows.length + 1);
    const rg = s.getRange(2, 1, rows.length, cols.length);
    rg.setNumberFormat('@');
    rg.setValues(rows.map(function (r) { return toArr_(cols, r); }));
  }
  _DB[name] = rows.map(function (r, i) { const o = {}; cols.forEach(function (c) { o[c] = r[c] == null ? '' : String(r[c]); }); o._row = i + 2; return o; });
}

/** Insert/Update หลายแถวตาม Primary Key (คอลัมน์แรก) — รวมแถวติดกันเป็นบล็อกเพื่อเขียนครั้งเดียว */
function upsertMany_(name, objs) {
  if (!objs || !objs.length) return;
  const cols = SCHEMA[name], key = cols[0], s = sh_(name);
  const rows = readAll_(name), idx = {};
  rows.forEach(function (r) { idx[r[key]] = r; });
  const appends = [], updSet = {};
  objs.forEach(function (o) {
    const k = String(o[key]);
    if (!k) throw new Error('ไม่มีคีย์หลักสำหรับ ' + name);
    const ex = idx[k];
    if (ex) {
      Object.keys(o).forEach(function (c) { if (cols.indexOf(c) >= 0) ex[c] = o[c] == null ? '' : String(o[c]); });
      if (ex._row) updSet[ex._row] = ex;
    } else {
      const n = {}; cols.forEach(function (c) { n[c] = o[c] == null ? '' : String(o[c]); });
      idx[k] = n; appends.push(n);
    }
  });
  const upd = Object.keys(updSet).map(function (k) { return updSet[k]; }).sort(function (a, b) { return a._row - b._row; });
  const blocks = [];
  upd.forEach(function (r) {
    const b = blocks[blocks.length - 1];
    if (b && r._row === b.start + b.rows.length) b.rows.push(r); else blocks.push({ start: r._row, rows: [r] });
  });
  if (blocks.length > 60) { writeRows_(name, rows.concat(appends)); return; }
  blocks.forEach(function (b) {
    s.getRange(b.start, 1, b.rows.length, cols.length).setValues(b.rows.map(function (r) { return toArr_(cols, r); }));
  });
  if (appends.length) {
    const start = Math.max(s.getLastRow(), 1) + 1;
    ensureRows_(s, start + appends.length - 1);
    const rg = s.getRange(start, 1, appends.length, cols.length);
    rg.setNumberFormat('@');
    rg.setValues(appends.map(function (r) { return toArr_(cols, r); }));
    appends.forEach(function (r, i) { r._row = start + i; rows.push(r); });
  }
}
function deleteWhere_(name, pred) {
  const rows = readAll_(name), keep = rows.filter(function (r) { return !pred(r); });
  const removed = rows.length - keep.length;
  if (removed) writeRows_(name, keep);
  return removed;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่น กรุณาลองใหม่อีกครั้ง');
  try { _DB = {}; return fn(); }
  finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
function audit_(user, action, entity, id, detail) {
  try {
    let d = (typeof detail === 'string') ? detail : JSON.stringify(detail || '');
    if (d.length > 45000) d = d.slice(0, 45000) + '…';
    sh_('AuditLog').appendRow([now_(), user ? user.user_id : '', user ? user.name : '(public)', action, entity, String(id || ''), d]);
  } catch (e) { /* ไม่ให้ log ล้มทำให้การบันทึกหลักล้ม */ }
}

/* ============================ 6. SETTINGS ============================ */
function getSettings_() { const m = {}; readAll_('Settings').forEach(function (r) { m[r.key] = r.value; }); return m; }
function setSettings_(obj) {
  upsertMany_('Settings', Object.keys(obj).map(function (k) {
    const v = obj[k];
    return { key: k, value: (typeof v === 'object') ? JSON.stringify(v) : String(v), updated_at: now_() };
  }));
}
function publicSettings_() {
  const s = getSettings_();
  delete s.default_password;
  s.tpl_pp5 = Object.assign({}, DEFAULT_TPL5, json_(s.tpl_pp5, {}));
  s.tpl_pp6 = Object.assign({}, DEFAULT_TPL6, json_(s.tpl_pp6, {}));
  return s;
}
function saveSettings_(p, u) {
  const out = {};
  SETTING_KEYS.forEach(function (k) { if (k in p) out[k] = p[k]; });
  if (out.logo_url && String(out.logo_url).length > 49000) throw new Error('ไฟล์โลโก้ใหญ่เกินไป (กรุณาใช้รูปขนาดเล็กลง)');
  if ('pass_attendance' in out) {
    const n = num_(out.pass_attendance);
    if (n === null || n < 0 || n > 100) throw new Error('เกณฑ์เวลาเรียนต้องอยู่ระหว่าง 0–100');
  }
  setSettings_(out);
  audit_(u, 'SAVE_SETTINGS', 'Settings', '', Object.keys(out).filter(function (k) { return k !== 'logo_url'; }));
  return publicSettings_();
}

/* ============================ 7. SETUP ============================ */
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(SCHEMA).forEach(function (name) {
    let s = ss.getSheetByName(name);
    if (!s) s = ss.insertSheet(name);
    const cols = SCHEMA[name];
    if (s.getMaxColumns() < cols.length) s.insertColumnsAfter(s.getMaxColumns(), cols.length - s.getMaxColumns());
    s.getRange(1, 1, s.getMaxRows(), cols.length).setNumberFormat('@');
    s.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#e0e7ff');
    s.setFrozenRows(1);
  });
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ชีต1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);
  _DB = {};
  const defaults = {
    school_name: 'โรงเรียน...', school_name_en: '', area_office: 'สำนักงานเขตพื้นที่การศึกษา...', address: '', logo_url: '',
    header_line: '', director_name: '', director_title: 'ผู้อำนวยการโรงเรียน', academic_name: '',
    academic_title: 'รองผู้อำนวยการฝ่ายวิชาการ', measure_name: '', measure_title: 'หัวหน้างานวัดผล',
    registrar_name: '', registrar_title: 'นายทะเบียน', pass_attendance: '80', portal_require_birthdate: 'FALSE',
    portal_show_grade: 'TRUE', allow_remedial_when_locked: 'TRUE', gpa_special_as_zero: 'TRUE', default_password: '',
    tpl_pp5: JSON.stringify(DEFAULT_TPL5), tpl_pp6: JSON.stringify(DEFAULT_TPL6)
  };
  const cur = getSettings_(), add = {};
  Object.keys(defaults).forEach(function (k) { if (!(k in cur)) add[k] = defaults[k]; });
  setSettings_(add);
  if (!readAll_('Users').some(function (x) { return x.role === 'ADMIN'; })) {
    createUser_({ username: 'admin', password: 'admin1234', first_name: 'ผู้ดูแล', last_name: 'ระบบ', role: 'ADMIN', position: 'นายทะเบียน' });
  }
  if (!readAll_('Terms').length) {
    const d = new Date(), m = d.getMonth() + 1, y = d.getFullYear() + 543;
    const term = (m >= 5 && m <= 10) ? '1' : '2', year = (m <= 4) ? y - 1 : y;
    upsertMany_('Terms', [{ term_id: year + '-' + term, year: year, term: term, is_current: 'TRUE', status: 'OPEN', locked: 'FALSE', updated_at: now_() }]);
  }
  SpreadsheetApp.flush();
  Logger.log('ติดตั้งเรียบร้อย — ผู้ใช้เริ่มต้น admin / admin1234');
  return 'OK';
}

/* ============================ 8. AUTH ============================ */
function hash_(pw, salt) {
  let h = salt + '|' + pw;
  for (let i = 0; i < HASH_ROUNDS; i++) {
    h = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h, Utilities.Charset.UTF_8));
  }
  return h;
}
function createUser_(o) {
  const username = String(o.username || '').trim();
  if (!/^[A-Za-z0-9._@-]{3,40}$/.test(username)) throw new Error('ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษ/ตัวเลข 3–40 ตัวอักษร: ' + username);
  if (readAll_('Users').some(function (x) { return x.username.toLowerCase() === username.toLowerCase(); })) throw new Error('ชื่อผู้ใช้ซ้ำ: ' + username);
  const salt = Utilities.getUuid();
  const row = {
    user_id: uid_('U'), username: username, password_hash: hash_(String(o.password || username), salt), salt: salt,
    prefix: o.prefix || '', first_name: o.first_name || '', last_name: o.last_name || '',
    role: o.role === 'ADMIN' ? 'ADMIN' : 'TEACHER', position: o.position || '', department: o.department || '',
    phone: o.phone || '', email: o.email || '', active: 'TRUE', must_change: 'TRUE', created_at: now_(), updated_at: now_()
  };
  upsertMany_('Users', [row]);
  return row;
}
function getSession_(token) {
  if (!token) return null;
  const c = CacheService.getScriptCache(), v = c.get('S_' + token);
  if (!v) return null;
  c.put('S_' + token, v, SESSION_TTL);
  const s = JSON.parse(v); s._token = token;
  return s;
}
function login_(p) {
  const uname = String(p.username || '').trim().toLowerCase();
  const c = CacheService.getScriptCache(), tk = 'L_' + uname, tries = +(c.get(tk) || 0);
  if (tries >= 8) throw new Error('เข้าสู่ระบบผิดหลายครั้ง กรุณารอ 10 นาที');
  const u = readAll_('Users').find(function (x) { return x.username.toLowerCase() === uname; });
  if (!u || u.active === 'FALSE' || hash_(String(p.password || ''), u.salt) !== u.password_hash) {
    c.put(tk, String(tries + 1), 600);
    throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }
  c.remove(tk);
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  const sess = { user_id: u.user_id, role: u.role, name: fullName_(u), username: u.username };
  c.put('S_' + token, JSON.stringify(sess), SESSION_TTL);
  audit_(sess, 'LOGIN', 'Users', u.user_id, '');
  return { token: token, user: Object.assign({ must_change: u.must_change === 'TRUE' }, sess) };
}
function logout_(p, u) { CacheService.getScriptCache().remove('S_' + u._token); return true; }
function changePassword_(p, u) {
  const row = findBy_('Users', 'user_id', u.user_id);
  if (!row) throw new Error('ไม่พบผู้ใช้');
  if (hash_(String(p.old_password || ''), row.salt) !== row.password_hash) throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  const np = String(p.new_password || '');
  if (np.length < 6) throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร');
  if (np === p.old_password) throw new Error('รหัสผ่านใหม่ต้องไม่ซ้ำรหัสผ่านเดิม');
  const salt = Utilities.getUuid();
  upsertMany_('Users', [{ user_id: row.user_id, salt: salt, password_hash: hash_(np, salt), must_change: 'FALSE', updated_at: now_() }]);
  audit_(u, 'CHANGE_PASSWORD', 'Users', u.user_id, '');
  return true;
}
function bootstrap_(p, u) {
  return {
    user: u,
    settings: publicSettings_(),
    terms: sortedTerms_(),
    subjects: readAll_('Subjects').map(strip_),
    teachers: readAll_('Users').filter(function (x) { return x.active !== 'FALSE'; })
      .map(function (x) { return { user_id: x.user_id, name: fullName_(x), role: x.role, department: x.department }; }),
    constants: { ACTIVITY_LIST: ACTIVITY_LIST, STUDENT_STATUSES: STUDENT_STATUSES, ACTIVE_STATUSES: ACTIVE_STATUSES }
  };
}

/* ============================ 9. ACCESS HELPERS ============================ */
function sortedTerms_() {
  return readAll_('Terms').map(strip_).sort(function (a, b) {
    return (String(b.year) + String(b.term)).localeCompare(String(a.year) + String(a.term));
  });
}
function getTerm_(id) { const t = findBy_('Terms', 'term_id', id); if (!t) throw new Error('ไม่พบภาคเรียน ' + id); return t; }
function getAssign_(id) { const a = findBy_('Assignments', 'assign_id', id); if (!a) throw new Error('ไม่พบข้อมูลการมอบหมายงานสอน'); return a; }
function getHR_(id) { const h = findBy_('Homerooms', 'hr_id', id); if (!h) throw new Error('ไม่พบข้อมูลครูประจำชั้น'); return h; }
function assertAssign_(a, u) { if (!isAdmin_(u) && a.teacher_id !== u.user_id) throw new Error('คุณไม่มีสิทธิ์เข้าถึงรายวิชานี้'); }
function assertHR_(h, u) {
  if (!isAdmin_(u) && h.teacher_id !== u.user_id && h.teacher2_id !== u.user_id) throw new Error('คุณไม่ใช่ครูประจำชั้นของห้องนี้');
}
function assertEditable_(term, u, opt) {
  if (isAdmin_(u)) return;
  if (term.locked === 'TRUE' || term.status === 'CLOSED') {
    if (opt && opt.remedial && getSettings_().allow_remedial_when_locked !== 'FALSE') return;
    throw new Error('ภาคเรียน ' + term.term + '/' + term.year + ' ถูกปิด/ล็อกแล้ว ไม่สามารถแก้ไขได้ (ติดต่อนายทะเบียน)');
  }
}
function stuBrief_(s) {
  return { citizen_id: s.citizen_id, student_code: s.student_code, prefix: s.prefix, first_name: s.first_name,
    last_name: s.last_name, gender: s.gender, birth_date: s.birth_date, grade: s.grade, room: s.room, number: s.number, status: s.status };
}
/** รายชื่อนักเรียนของห้อง (เฉพาะที่ยังศึกษาอยู่) + นักเรียนที่มีข้อมูลเดิม (extraIds) */
function roster_(grade, room, extraIds) {
  const g = gradeKey_(grade), rm = roomKey_(room);
  return readAll_('Students').filter(function (s) {
    return (gradeKey_(s.grade) === g && roomKey_(s.room) === rm && ACTIVE_STATUSES.indexOf(s.status) >= 0) || (extraIds && extraIds[s.citizen_id]);
  }).sort(function (a, b) {
    return ((+a.number || 999) - (+b.number || 999)) || String(a.student_code).localeCompare(String(b.student_code));
  }).map(stuBrief_);
}

/* ============================ 10. GRADE ENGINE ============================ */
function ratios_(subj) {
  const rc = num_(subj && subj.ratio_collect), re = num_(subj && subj.ratio_exam);
  return { rc: rc === null ? 70 : rc, re: re === null ? 30 : re };
}
function gradeOf_(total) {
  const t = Math.round(Number(total) + 1e-9);
  for (let i = 0; i < GRADE_SCALE.length; i++) if (t >= GRADE_SCALE[i][0]) return GRADE_SCALE[i][1];
  return '0';
}
/** แปลงคะแนนดิบทุกช่องเป็นคะแนนตามสัดส่วน และตัดเกรด */
function calcRow_(items, scores, rc, re, special) {
  let cMax = 0, cRaw = 0, eMax = 0, eRaw = 0, filled = 0;
  items.forEach(function (it) {
    const m = Number(it.max_score) || 0, v = scores[it.item_id];
    const has = v !== '' && v !== null && v !== undefined && !isNaN(v);
    if (has) filled++;
    const n = has ? Number(v) : 0;
    if (it.category === 'FINAL') { eMax += m; eRaw += n; } else { cMax += m; cRaw += n; }
  });
  const collect = cMax ? cRaw / cMax * rc : 0, exam = eMax ? eRaw / eMax * re : 0, total = r2_(collect + exam);
  const grade = special ? special : (filled === 0 ? '' : gradeOf_(total));
  return { collect_score: filled ? r2_(collect) : '', exam_score: filled ? r2_(exam) : '', total: filled ? total : '', grade: grade, filled: filled };
}
function finalGrade_(grade, rem) { return (rem && rem.to !== undefined && rem.to !== '') ? String(rem.to) : grade; }
function itemsOf_(assignId) {
  return readAll_('ScoreItems').filter(function (i) { return i.assign_id === assignId; })
    .sort(function (a, b) { return (+a.seq) - (+b.seq); });
}
function gradesOf_(assignId) {
  const m = {}; readAll_('Grades').forEach(function (g) { if (g.assign_id === assignId) m[g.citizen_id] = g; }); return m;
}
function gradeOut_(g) {
  if (!g) return null;
  return { scores: json_(g.scores_json, {}), collect_score: g.collect_score, exam_score: g.exam_score, total: g.total,
    grade: g.grade, special: g.special, final_grade: g.final_grade, remedial: json_(g.remedial_json, null),
    char: json_(g.char_json, {}), char_score: g.char_score, rtw_score: g.rtw_score, updated_at: g.updated_at };
}
function recalcAssign_(a) {
  const rt = ratios_(findBy_('Subjects', 'subject_id', a.subject_id));
  const items = itemsOf_(a.assign_id), valid = {};
  items.forEach(function (i) { valid[i.item_id] = 1; });
  const ups = [];
  readAll_('Grades').filter(function (g) { return g.assign_id === a.assign_id; }).forEach(function (g) {
    const sc = json_(g.scores_json, {});
    Object.keys(sc).forEach(function (k) { if (!valid[k]) delete sc[k]; });
    const c = calcRow_(items, sc, rt.rc, rt.re, g.special);
    ups.push({ grade_key: g.grade_key, scores_json: JSON.stringify(sc), collect_score: c.collect_score, exam_score: c.exam_score,
      total: c.total, grade: c.grade, final_grade: finalGrade_(c.grade, json_(g.remedial_json, null)) });
  });
  upsertMany_('Grades', ups);
}
function gpa_(subjects, set) {
  let pts = 0, cr = 0, earned = 0; const zero = set.gpa_special_as_zero !== 'FALSE';
  subjects.forEach(function (s) {
    const c = Number(s.credit) || 0, g = s.final_grade;
    if (!c || g === '' || g === null || g === undefined) return;
    const n = Number(g);
    if (!isNaN(n)) { pts += n * c; cr += c; if (n > 0) earned += c; }
    else if (zero) cr += c;
  });
  return { gpa: cr ? Math.floor(pts / cr * 100 + 1e-9) / 100 : null, credits: cr, earned: earned };
}
function avgLevel_(vals) {
  const v = vals.filter(function (x) { return x !== '' && x !== null && x !== undefined && !isNaN(x); }).map(Number);
  return v.length ? String(Math.round(v.reduce(function (a, b) { return a + b; }, 0) / v.length)) : '';
}

/* ============================ 11. ATTENDANCE ============================ */
/** สรุปเวลาเรียนของหลาย assign ในการอ่านชีตครั้งเดียว: { assign_id: { citizen_id: {...} } } */
function attIndex_(idSet) {
  const out = {}, sessions = {};
  readAll_('Attendance').forEach(function (r) {
    if (!idSet[r.assign_id]) return;
    sessions[r.assign_id] = (sessions[r.assign_id] || 0) + 1;
    const per = out[r.assign_id] || (out[r.assign_id] = {}), m = json_(r.records_json, {});
    Object.keys(m).forEach(function (id) {
      const p = per[id] || (per[id] = { total: 0, present: 0, c: { 'ม': 0, 'ส': 0, 'ล': 0, 'ป': 0, 'ข': 0 } });
      p.total++; p.c[m[id]] = (p.c[m[id]] || 0) + 1;
      if (PRESENT_STATUSES.indexOf(m[id]) >= 0) p.present++;
    });
  });
  Object.keys(out).forEach(function (a) {
    Object.keys(out[a]).forEach(function (id) { const p = out[a][id]; p.pct = p.total ? r2_(p.present / p.total * 100) : null; });
  });
  out._sessions = sessions;
  return out;
}
function attTarget_(id, u) {
  id = String(id || '');
  if (id.indexOf('HR:') === 0) {
    const h = getHR_(id.slice(3)); assertHR_(h, u);
    return { term: getTerm_(h.term_id), grade: h.grade, room: h.room };
  }
  const a = getAssign_(id); assertAssign_(a, u);
  return { term: getTerm_(a.term_id), grade: a.grade, room: a.room };
}
/** คาบที่ขอ: periods[] (หลายคาบ ติดกันหรือไม่ติดกันก็ได้) หรือ period เดี่ยว · เช็กรายวันของครูประจำชั้นใช้คาบ 1 เสมอ */
function periodsOf_(p) {
  let ps = Array.isArray(p.periods) && p.periods.length ? p.periods : [p.period || '1'];
  if (String(p.assign_id || '').indexOf('HR:') === 0) ps = ['1'];
  ps = ps.map(String).filter(function (x, i, a) { return a.indexOf(x) === i; });
  ps.forEach(function (x) { if (!/^(1[0-2]|[1-9])$/.test(x)) throw new Error('คาบเรียนต้องเป็น 1–12'); });
  return ps.sort(function (x, y) { return +x - +y; });
}
function getAttendance_(p, u) {
  const t = attTarget_(p.assign_id, u), ps = periodsOf_(p);
  const all = readAll_('Attendance').filter(function (r) { return r.assign_id === p.assign_id; });
  const byPeriod = {};
  ps.forEach(function (x) { const r = all.find(function (q) { return q.date === p.date && q.period === x; }); byPeriod[x] = r ? json_(r.records_json, {}) : null; });
  const idx = {}; idx[p.assign_id] = 1;
  const ai = attIndex_(idx);
  return {
    students: roster_(t.grade, t.room), periods: ps, records_by_period: byPeriod,
    records: byPeriod[ps[0]],   // ใช้กับเช็กรายวัน/คาบเดียว (รองรับโค้ดเดิม)
    checked_periods: all.filter(function (r) { return r.date === p.date; }).map(function (r) { return r.period; }).sort(function (x, y) { return +x - +y; }),
    summary: ai[p.assign_id] || {},
    sessions: all.map(function (r) { return { date: r.date, period: r.period, updated_at: r.updated_at }; })
      .sort(function (x, y) { return (y.date.localeCompare(x.date)) || (+x.period - +y.period); }),
    locked: !isAdmin_(u) && (t.term.locked === 'TRUE' || t.term.status === 'CLOSED'),
    pass: Number(getSettings_().pass_attendance || 80)
  };
}
/** บันทึกได้หลายคาบในครั้งเดียว: sessions = [{period, records:{citizen_id: ม/ส/ล/ป/ข}}] */
function saveAttendance_(p, u) {
  const t = attTarget_(p.assign_id, u); assertEditable_(t.term, u);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(p.date || ''))) throw new Error('รูปแบบวันที่ไม่ถูกต้อง');
  const isHR = String(p.assign_id).indexOf('HR:') === 0;
  let sessions = Array.isArray(p.sessions) && p.sessions.length ? p.sessions : [{ period: p.period, records: p.records }];
  if (isHR) sessions = [Object.assign({}, sessions[0], { period: '1' })];
  if (!sessions.length) throw new Error('กรุณาเลือกคาบเรียน');
  const ups = [], log = [];
  sessions.forEach(function (ss) {
    const per = periodsOf_({ period: ss.period })[0], rec = {};
    Object.keys(ss.records || {}).forEach(function (id) {
      const v = ss.records[id];
      if (ATT_STATUSES.indexOf(v) < 0) throw new Error('สถานะการมาเรียนไม่ถูกต้อง');
      rec[id] = v;
    });
    const key = p.assign_id + '|' + p.date + '|' + per;
    ups.push({ att_key: key, assign_id: p.assign_id, date: p.date, period: per, records_json: JSON.stringify(rec), updated_by: u.user_id, updated_at: now_() });
    log.push({ period: per, not_present: Object.keys(rec).filter(function (k) { return PRESENT_STATUSES.indexOf(rec[k]) < 0; }).length, total: Object.keys(rec).length });
  });
  upsertMany_('Attendance', ups);
  audit_(u, 'SAVE_ATTENDANCE', 'Attendance', p.assign_id + '|' + p.date, log);
  return getAttendance_({ assign_id: p.assign_id, date: p.date, periods: sessions.map(function (x) { return x.period; }) }, u);
}
function deleteAttendance_(p, u) {
  const t = attTarget_(p.assign_id, u); assertEditable_(t.term, u);
  const key = p.assign_id + '|' + p.date + '|' + String(p.period || '1');
  deleteWhere_('Attendance', function (r) { return r.att_key === key; });
  audit_(u, 'DELETE_ATTENDANCE', 'Attendance', key, '');
  return getAttendance_({ assign_id: p.assign_id, date: p.date, periods: p.periods || [p.period || '1'] }, u);
}

/* ============================ 12. TEACHER: WORK & GRADEBOOK ============================ */
function myWork_(p, u) {
  const termId = p.term_id, all = !!p.all && isAdmin_(u);
  const subj = mapBy_('Subjects', 'subject_id'), umap = mapBy_('Users', 'user_id');
  const as = readAll_('Assignments').filter(function (a) { return a.term_id === termId && (all || a.teacher_id === u.user_id); });
  const prog = progressFor_(as);
  return {
    assignments: as.map(function (a) {
      return Object.assign(strip_(a), { subject: strip_(subj[a.subject_id] || {}), teacher_name: fullName_(umap[a.teacher_id]) || '-', progress: prog[a.assign_id] });
    }).sort(function (a, b) { return (a.grade + a.room + a.subject.code).localeCompare(b.grade + b.room + b.subject.code); }),
    homerooms: readAll_('Homerooms').filter(function (h) {
      return h.term_id === termId && (all || h.teacher_id === u.user_id || h.teacher2_id === u.user_id);
    }).map(function (h) {
      return Object.assign(strip_(h), { teacher_name: fullName_(umap[h.teacher_id]), teacher2_name: fullName_(umap[h.teacher2_id]) });
    }).sort(function (a, b) { return (a.grade + a.room).localeCompare(b.grade + b.room); })
  };
}
/** ความคืบหน้าการกรอกคะแนน/ประเมิน ของหลายรายวิชา (Missing Score Alert) */
function progressFor_(as) {
  const ids = {}; as.forEach(function (a) { ids[a.assign_id] = 1; });
  const items = {}, grades = {}, counts = {};
  readAll_('ScoreItems').forEach(function (i) { if (ids[i.assign_id]) (items[i.assign_id] = items[i.assign_id] || []).push(i); });
  readAll_('Grades').forEach(function (g) { if (ids[g.assign_id]) (grades[g.assign_id] = grades[g.assign_id] || {})[g.citizen_id] = g; });
  readAll_('Students').forEach(function (s) {
    if (ACTIVE_STATUSES.indexOf(s.status) < 0) return;
    const k = gradeKey_(s.grade) + '|' + roomKey_(s.room);
    (counts[k] = counts[k] || []).push(s.citizen_id);
  });
  const out = {};
  as.forEach(function (a) {
    const st = counts[gradeKey_(a.grade) + '|' + roomKey_(a.room)] || [], it = items[a.assign_id] || [], gm = grades[a.assign_id] || {};
    let filled = 0, evalDone = 0, graded = 0;
    st.forEach(function (id) {
      const g = gm[id]; if (!g) return;
      if (g.special) filled += it.length;
      else { const sc = json_(g.scores_json, {}); it.forEach(function (i) { if (sc[i.item_id] !== '' && sc[i.item_id] !== undefined && sc[i.item_id] !== null) filled++; }); }
      if (g.char_score !== '' && g.rtw_score !== '') evalDone++;
      if (g.final_grade !== '') graded++;
    });
    const need = st.length * it.length;
    out[a.assign_id] = {
      students: st.length, items: it.length, has_final: it.some(function (i) { return i.category === 'FINAL'; }),
      filled: filled, need: need, score_pct: need ? Math.round(filled / need * 100) : 0,
      eval_pct: st.length ? Math.round(evalDone / st.length * 100) : 0, graded: graded
    };
  });
  return out;
}
function getGradebook_(p, u) {
  const a = getAssign_(p.assign_id); assertAssign_(a, u);
  const term = getTerm_(a.term_id), subj = findBy_('Subjects', 'subject_id', a.subject_id) || {};
  const gm = gradesOf_(a.assign_id), extra = {};
  Object.keys(gm).forEach(function (id) { extra[id] = 1; });
  const idx = {}; idx[a.assign_id] = 1;
  const ai = attIndex_(idx), att = ai[a.assign_id] || {};
  const set = getSettings_();
  const locked = term.locked === 'TRUE' || term.status === 'CLOSED';
  return {
    assign: strip_(a), subject: strip_(subj), term: strip_(term), items: itemsOf_(a.assign_id).map(strip_),
    teacher_name: fullName_(findBy_('Users', 'user_id', a.teacher_id)),
    locked: locked && !isAdmin_(u),
    remedial_open: !locked || isAdmin_(u) || set.allow_remedial_when_locked !== 'FALSE',
    sessions: (ai._sessions || {})[a.assign_id] || 0, pass: Number(set.pass_attendance || 80),
    students: roster_(a.grade, a.room, extra).map(function (s) {
      return Object.assign(s, { g: gradeOut_(gm[s.citizen_id]), att: att[s.citizen_id] || null });
    })
  };
}
function saveScoreItems_(p, u) {
  const a = getAssign_(p.assign_id); assertAssign_(a, u); assertEditable_(getTerm_(a.term_id), u);
  const items = (p.items || []).map(function (it, i) {
    const max = num_(it.max_score), name = String(it.name || '').trim();
    if (!name) throw new Error('กรุณาตั้งชื่อช่องคะแนนลำดับที่ ' + (i + 1));
    if (max === null || max <= 0) throw new Error('คะแนนเต็มของ "' + name + '" ต้องมากกว่า 0');
    if (['COLLECT', 'FINAL'].indexOf(it.category) < 0) throw new Error('ประเภทคะแนนไม่ถูกต้อง');
    return { item_id: it.item_id || uid_('I'), assign_id: a.assign_id, name: name, indicator: String(it.indicator || '').trim(),
      category: it.category, max_score: max, seq: i + 1, updated_at: now_() };
  });
  // ห้ามลดคะแนนเต็มต่ำกว่าคะแนนที่บันทึกไว้แล้ว
  const maxMap = {}; items.forEach(function (i) { maxMap[i.item_id] = i; });
  readAll_('Grades').forEach(function (g) {
    if (g.assign_id !== a.assign_id) return;
    const sc = json_(g.scores_json, {});
    Object.keys(sc).forEach(function (k) {
      if (maxMap[k] && Number(sc[k]) > Number(maxMap[k].max_score)) throw new Error('มีคะแนนนักเรียนเกินคะแนนเต็มใหม่ของ "' + maxMap[k].name + '" กรุณาแก้คะแนนก่อน');
    });
  });
  const removed = readAll_('ScoreItems').filter(function (i) { return i.assign_id === a.assign_id && !maxMap[i.item_id]; });
  if (removed.length) deleteWhere_('ScoreItems', function (i) { return i.assign_id === a.assign_id && !maxMap[i.item_id]; });
  upsertMany_('ScoreItems', items);
  recalcAssign_(a);
  audit_(u, 'SAVE_SCORE_ITEMS', 'ScoreItems', a.assign_id, {
    items: items.map(function (i) { return i.name + ' (' + i.category + ':' + i.max_score + ')'; }),
    removed: removed.map(function (r) { return r.name; })
  });
  _DB = {};
  return getGradebook_({ assign_id: a.assign_id }, u);
}
function saveScores_(p, u) {
  const a = getAssign_(p.assign_id); assertAssign_(a, u); assertEditable_(getTerm_(a.term_id), u);
  const rt = ratios_(findBy_('Subjects', 'subject_id', a.subject_id));
  const items = itemsOf_(a.assign_id), imap = {};
  items.forEach(function (i) { imap[i.item_id] = i; });
  const gm = gradesOf_(a.assign_id), stu = mapBy_('Students', 'citizen_id');
  const out = [], changes = [];
  (p.rows || []).forEach(function (r) {
    const id = String(r.citizen_id);
    if (!stu[id]) throw new Error('ไม่พบนักเรียน ' + id);
    const ex = gm[id], old = ex ? json_(ex.scores_json, {}) : {}, sc = {}, diff = {};
    Object.keys(imap).forEach(function (iid) {
      const v = (r.scores && Object.prototype.hasOwnProperty.call(r.scores, iid)) ? r.scores[iid] : old[iid];
      if (v === '' || v === null || v === undefined) { if (old[iid] !== undefined) diff[imap[iid].name] = [old[iid], '']; return; }
      const n = Number(v);
      if (isNaN(n) || n < 0 || n > Number(imap[iid].max_score)) {
        throw new Error('คะแนน "' + imap[iid].name + '" ของ ' + stu[id].first_name + ' ต้องอยู่ระหว่าง 0–' + imap[iid].max_score);
      }
      sc[iid] = n;
      if (String(old[iid]) !== String(n)) diff[imap[iid].name] = [old[iid] === undefined ? '' : old[iid], n];
    });
    const special = (r.special !== undefined) ? (SPECIALS.indexOf(r.special) >= 0 ? r.special : '') : (ex ? ex.special : '');
    if (ex && ex.special !== special) diff['สถานะพิเศษ'] = [ex.special, special];
    const c = calcRow_(items, sc, rt.rc, rt.re, special);
    const rem = ex ? json_(ex.remedial_json, null) : null;
    out.push({ grade_key: a.assign_id + '|' + id, assign_id: a.assign_id, term_id: a.term_id, citizen_id: id,
      scores_json: JSON.stringify(sc), collect_score: c.collect_score, exam_score: c.exam_score, total: c.total, grade: c.grade,
      special: special, final_grade: finalGrade_(c.grade, rem), updated_by: u.user_id, updated_at: now_() });
    if (Object.keys(diff).length) changes.push({ id: id, name: stu[id].first_name + ' ' + stu[id].last_name, diff: diff });
  });
  upsertMany_('Grades', out);
  if (changes.length) audit_(u, 'SAVE_SCORES', 'Grades', a.assign_id, changes);
  const gm2 = gradesOf_(a.assign_id);
  return out.map(function (r) { return { citizen_id: r.citizen_id, g: gradeOut_(gm2[r.citizen_id]) }; });
}
function saveRemedial_(p, u) {
  const a = getAssign_(p.assign_id); assertAssign_(a, u); assertEditable_(getTerm_(a.term_id), u, { remedial: true });
  const id = String(p.citizen_id), g = gradesOf_(a.assign_id)[id];
  if (!g) throw new Error('ยังไม่มีผลการเรียนของนักเรียนคนนี้');
  const orig = g.grade, to = String(p.to === undefined ? '' : p.to);
  const rem = json_(g.remedial_json, null) || { history: [] };
  if (to !== '') {
    let allowed;
    if (orig === '0') allowed = ['0', '1'];
    else if (orig === 'ร') allowed = ['0', '1', '1.5', '2', '2.5', '3', '3.5', '4'];
    else if (orig === 'มส') allowed = ['มส', '0', '1'];
    else throw new Error('แก้ไขผลการเรียนได้เฉพาะผลการเรียน 0, ร หรือ มส');
    if (allowed.indexOf(to) < 0) throw new Error('ผลการเรียน ' + orig + ' แก้ไขได้เป็น ' + allowed.join(', ') + ' เท่านั้น');
  }
  (rem.history = rem.history || []).push({ from: finalGrade_(orig, rem), to: to, method: p.method || '', date: p.date || today_(), note: p.note || '', by: u.name, at: now_() });
  const next = to === '' ? { history: rem.history } : { from: orig, to: to, method: p.method || '', date: p.date || today_(), note: p.note || '', by: u.name, at: now_(), history: rem.history };
  upsertMany_('Grades', [{ grade_key: g.grade_key, remedial_json: JSON.stringify(next), final_grade: to === '' ? orig : to, updated_by: u.user_id, updated_at: now_() }]);
  audit_(u, 'REMEDIAL', 'Grades', g.grade_key, { from: orig, to: to, method: p.method, note: p.note });
  return { citizen_id: id, g: gradeOut_(gradesOf_(a.assign_id)[id]) };
}
function saveEvaluation_(p, u) {
  const a = getAssign_(p.assign_id); assertAssign_(a, u); assertEditable_(getTerm_(a.term_id), u);
  const lv = ['0', '1', '2', '3'], gm = gradesOf_(a.assign_id), ups = [];
  (p.rows || []).forEach(function (r) {
    const id = String(r.citizen_id), ch = {};
    for (let i = 1; i <= 8; i++) {
      const v = r.char ? r.char[i] : undefined;
      if (v === '' || v === null || v === undefined) continue;
      if (lv.indexOf(String(v)) < 0) throw new Error('ระดับคุณลักษณะต้องเป็น 0–3');
      ch[i] = String(v);
    }
    const vals = Object.keys(ch).map(function (k) { return Number(ch[k]); });
    const cs = vals.length === 8 ? String(Math.round(vals.reduce(function (x, y) { return x + y; }, 0) / 8)) : '';
    const rtw = (r.rtw === '' || r.rtw === null || r.rtw === undefined) ? '' : String(r.rtw);
    if (rtw !== '' && lv.indexOf(rtw) < 0) throw new Error('ระดับการอ่าน คิดวิเคราะห์ฯ ต้องเป็น 0–3');
    const o = { grade_key: a.assign_id + '|' + id, assign_id: a.assign_id, term_id: a.term_id, citizen_id: id,
      char_json: JSON.stringify(ch), char_score: cs, rtw_score: rtw, updated_by: u.user_id, updated_at: now_() };
    if (!gm[id]) o.scores_json = '{}';
    ups.push(o);
  });
  upsertMany_('Grades', ups);
  audit_(u, 'SAVE_EVALUATION', 'Grades', a.assign_id, { rows: ups.length });
  return true;
}

/* ============================ 13. HOMEROOM ============================ */
function getHomeroom_(p, u) {
  const h = getHR_(p.hr_id); assertHR_(h, u);
  const term = getTerm_(h.term_id), students = roster_(h.grade, h.room);
  const health = {}, acts = {}, comments = {};
  readAll_('Health').forEach(function (r) { if (r.term_id === term.term_id) health[r.citizen_id] = strip_(r); });
  readAll_('Comments').forEach(function (r) { if (r.term_id === term.term_id) comments[r.citizen_id] = r.comment; });
  readAll_('Activities').forEach(function (r) { if (r.term_id === term.term_id) (acts[r.citizen_id] = acts[r.citizen_id] || {})[r.activity] = r.result; });
  const idx = {}; idx['HR:' + h.hr_id] = 1;
  const ai = attIndex_(idx);
  return {
    homeroom: strip_(h), term: strip_(term), students: students, activities_list: ACTIVITY_LIST,
    health: health, activities: acts, comments: comments, attendance: ai['HR:' + h.hr_id] || {},
    locked: !isAdmin_(u) && (term.locked === 'TRUE' || term.status === 'CLOSED')
  };
}
function saveHealth_(p, u) {
  const h = getHR_(p.hr_id); assertHR_(h, u);
  const term = getTerm_(h.term_id); assertEditable_(term, u);
  const ups = [];
  (p.rows || []).forEach(function (r) {
    const w = num_(r.weight), ht = num_(r.height);
    if (w !== null && (w < 5 || w > 200)) throw new Error('น้ำหนักต้องอยู่ระหว่าง 5–200 กก.');
    if (ht !== null && (ht < 50 || ht > 230)) throw new Error('ส่วนสูงต้องอยู่ระหว่าง 50–230 ซม.');
    const bmi = (w && ht) ? r2_(w / Math.pow(ht / 100, 2)) : '';
    ups.push({ health_key: term.term_id + '|' + r.citizen_id, term_id: term.term_id, citizen_id: r.citizen_id,
      weight: w === null ? '' : w, height: ht === null ? '' : ht, bmi: bmi, status: r.status || '',
      measured_date: r.measured_date || today_(), updated_by: u.user_id, updated_at: now_() });
  });
  upsertMany_('Health', ups);
  audit_(u, 'SAVE_HEALTH', 'Health', h.hr_id, { rows: ups.length });
  return getHomeroom_(p, u);
}
/** ความคิดเห็นของครูประจำชั้น (รายบุคคล รายภาคเรียน) */
function saveComments_(p, u) {
  const h = getHR_(p.hr_id); assertHR_(h, u);
  const term = getTerm_(h.term_id); assertEditable_(term, u);
  const inRoom = {}; roster_(h.grade, h.room).forEach(function (s) { inRoom[s.citizen_id] = 1; });
  const ups = (p.rows || []).map(function (r) {
    if (!inRoom[r.citizen_id]) throw new Error('นักเรียนไม่ได้อยู่ในห้องนี้');
    const c = String(r.comment || '').replace(/\r/g, '').trim();
    if (c.length > 500) throw new Error('ความคิดเห็นยาวเกิน 500 ตัวอักษร');
    return { comment_key: term.term_id + '|' + r.citizen_id, term_id: term.term_id, citizen_id: r.citizen_id, comment: c, updated_by: u.user_id, updated_at: now_() };
  });
  upsertMany_('Comments', ups);
  audit_(u, 'SAVE_COMMENTS', 'Comments', h.hr_id, { rows: ups.length });
  return true;
}
function saveActivities_(p, u) {
  const h = getHR_(p.hr_id); assertHR_(h, u);
  const term = getTerm_(h.term_id); assertEditable_(term, u);
  const ups = [];
  (p.rows || []).forEach(function (r) {
    if (ACTIVITY_LIST.indexOf(r.activity) < 0) throw new Error('ไม่รู้จักกิจกรรม ' + r.activity);
    if (['ผ', 'มผ'].indexOf(r.result) < 0) throw new Error('ผลกิจกรรมต้องเป็น ผ หรือ มผ');
    ups.push({ act_key: term.term_id + '|' + r.citizen_id + '|' + r.activity, term_id: term.term_id, citizen_id: r.citizen_id,
      activity: r.activity, result: r.result, note: r.note || '', updated_by: u.user_id, updated_at: now_() });
  });
  upsertMany_('Activities', ups);
  audit_(u, 'SAVE_ACTIVITIES', 'Activities', h.hr_id, { not_pass: ups.filter(function (x) { return x.result === 'มผ'; }).length });
  return getHomeroom_(p, u);
}

/* ============================ 14. REPORTS (ปพ.6 / PORTAL) ============================ */
function studentReports_(term, students, opt) {
  opt = opt || {};
  const set = getSettings_();
  const amap = mapBy_('Assignments', 'assign_id'), smap = mapBy_('Subjects', 'subject_id'), umap = mapBy_('Users', 'user_id');
  const termAssigns = readAll_('Assignments').filter(function (a) { return a.term_id === term.term_id; });
  const hrs = readAll_('Homerooms').filter(function (h) { return h.term_id === term.term_id; });
  const ids = {}; students.forEach(function (s) { ids[s.citizen_id] = 1; });
  const gBy = {}, acts = {}, health = {}, itemsBy = {};
  readAll_('Grades').forEach(function (g) { if (g.term_id === term.term_id && ids[g.citizen_id]) (gBy[g.citizen_id] = gBy[g.citizen_id] || {})[g.assign_id] = g; });
  readAll_('Activities').forEach(function (r) { if (r.term_id === term.term_id && ids[r.citizen_id]) (acts[r.citizen_id] = acts[r.citizen_id] || {})[r.activity] = r.result; });
  readAll_('Health').forEach(function (r) { if (r.term_id === term.term_id && ids[r.citizen_id]) health[r.citizen_id] = strip_(r); });
  const comments = {};
  readAll_('Comments').forEach(function (r) { if (r.term_id === term.term_id && ids[r.citizen_id]) comments[r.citizen_id] = r.comment; });
  if (opt.items) {
    readAll_('ScoreItems').forEach(function (i) { (itemsBy[i.assign_id] = itemsBy[i.assign_id] || []).push({ item_id: i.item_id, name: i.name, indicator: i.indicator, category: i.category, max_score: i.max_score, seq: +i.seq }); });
    Object.keys(itemsBy).forEach(function (k) { itemsBy[k].sort(function (a, b) { return a.seq - b.seq; }); });
  }
  const idSet = {}; termAssigns.forEach(function (a) { idSet[a.assign_id] = 1; }); hrs.forEach(function (h) { idSet['HR:' + h.hr_id] = 1; });
  const ai = attIndex_(idSet);

  return students.map(function (st) {
    const gk = gradeKey_(st.grade), rm = roomKey_(st.room), mine = gBy[st.citizen_id] || {};
    let list = termAssigns.filter(function (a) { return gradeKey_(a.grade) === gk && roomKey_(a.room) === rm; });
    Object.keys(mine).forEach(function (aid) { if (!list.some(function (a) { return a.assign_id === aid; }) && amap[aid]) list.push(amap[aid]); });
    const subjects = list.map(function (a) {
      const s = smap[a.subject_id] || {}, g = mine[a.assign_id], at = (ai[a.assign_id] || {})[st.citizen_id] || null;
      const o = { assign_id: a.assign_id, code: s.code || '', name: s.name || '', type: s.type || '', learning_area: s.learning_area || '',
        credit: num_(s.credit) || 0, hours: s.hours || '', ratio_collect: s.ratio_collect, ratio_exam: s.ratio_exam,
        teacher: fullName_(umap[a.teacher_id]), collect_score: g ? g.collect_score : '', exam_score: g ? g.exam_score : '',
        total: g ? g.total : '', grade: g ? g.grade : '', special: g ? g.special : '', final_grade: g ? g.final_grade : '',
        remedial: g ? json_(g.remedial_json, null) : null, char_score: g ? g.char_score : '', rtw_score: g ? g.rtw_score : '', att: at };
      if (opt.items) { o.items = itemsBy[a.assign_id] || []; o.scores = g ? json_(g.scores_json, {}) : {}; }
      return o;
    }).sort(function (x, y) {
      const tx = x.type === 'พื้นฐาน' ? 0 : 1, ty = y.type === 'พื้นฐาน' ? 0 : 1;
      return (tx - ty) || String(x.code).localeCompare(String(y.code));
    });
    const sum = gpa_(subjects, set);
    const hr = hrs.find(function (h) { return gradeKey_(h.grade) === gk && roomKey_(h.room) === rm; });
    const actOut = {}; ACTIVITY_LIST.forEach(function (n) { actOut[n] = (acts[st.citizen_id] || {})[n] || 'ผ'; });
    return {
      student: stuBrief_(st), term: strip_(term),
      homeroom: hr ? { teacher: fullName_(umap[hr.teacher_id]), teacher2: fullName_(umap[hr.teacher2_id]) } : null,
      subjects: subjects, gpa: sum.gpa, credits: sum.credits, credits_earned: sum.earned,
      char_level: avgLevel_(subjects.map(function (s) { return s.char_score; })),
      rtw_level: avgLevel_(subjects.map(function (s) { return s.rtw_score; })),
      activities: actOut, health: health[st.citizen_id] || null, comment: comments[st.citizen_id] || '',
      attendance: hr ? ((ai['HR:' + hr.hr_id] || {})[st.citizen_id] || null) : null
    };
  });
}
function pp6Data_(p, u) {
  const h = getHR_(p.hr_id); assertHR_(h, u);
  const term = getTerm_(h.term_id), smap = mapBy_('Students', 'citizen_id');
  const students = roster_(h.grade, h.room).map(function (s) { return smap[s.citizen_id]; });
  return { homeroom: strip_(h), term: strip_(term), reports: studentReports_(term, students) };
}
function portalInit_() {
  const s = getSettings_();
  const terms = sortedTerms_();
  return {
    settings: { school_name: s.school_name, school_name_en: s.school_name_en, area_office: s.area_office, logo_url: s.logo_url,
      portal_require_birthdate: s.portal_require_birthdate },
    terms: terms.map(function (t) { return { term_id: t.term_id, year: t.year, term: t.term, is_current: t.is_current }; })
  };
}
function portalLookup_(p) {
  const id = normId_(p.citizen_id);
  if (!id) throw new Error('กรุณากรอกเลขประจำตัวประชาชน 13 หลักให้ถูกต้อง');
  const c = CacheService.getScriptCache(), k = 'P_' + id, n = +(c.get(k) || 0);
  if (n >= 30) throw new Error('มีการเรียกดูข้อมูลบ่อยเกินไป กรุณารอ 10 นาที');
  c.put(k, String(n + 1), 600);
  const set = getSettings_();
  const st = readAll_('Students').find(function (s) { return s.citizen_id === id; });
  const notFound = 'ไม่พบข้อมูลนักเรียน กรุณาตรวจสอบข้อมูลอีกครั้ง';
  if (!st) throw new Error(notFound);
  if (set.portal_require_birthdate === 'TRUE' && (!normBirth_(p.birth_date) || normBirth_(p.birth_date) !== normBirth_(st.birth_date))) throw new Error(notFound);
  const term = getTerm_(p.term_id);
  const rep = studentReports_(term, [st], { items: true })[0];
  const finalized = term.locked === 'TRUE' || term.status === 'CLOSED';
  rep.provisional = !finalized;
  if (!finalized && set.portal_show_grade === 'FALSE') {
    rep.subjects.forEach(function (s) { s.grade = ''; s.final_grade = ''; });
    rep.gpa = null; rep.grade_hidden = true;
  }
  delete rep.student.birth_date;
  return rep;
}

/* ============================ 15. ADMIN: TERMS ============================ */
function adminStats_(p, u) {
  const st = readAll_('Students');
  const active = st.filter(function (s) { return ACTIVE_STATUSES.indexOf(s.status) >= 0; });
  const byGrade = {};
  active.forEach(function (s) { const g = gradeKey_(s.grade); byGrade[g] = (byGrade[g] || 0) + 1; });
  return {
    students_active: active.length, students_total: st.length, by_grade: byGrade,
    teachers: readAll_('Users').filter(function (x) { return x.active !== 'FALSE'; }).length,
    subjects: readAll_('Subjects').filter(function (x) { return x.active !== 'FALSE'; }).length,
    work: myWork_({ term_id: p.term_id, all: true }, u)
  };
}
function saveTerm_(p, u) {
  const year = String(p.year || '').trim(), term = String(p.term || '').trim();
  if (!/^25\d\d$/.test(year)) throw new Error('ปีการศึกษาต้องเป็น พ.ศ. 4 หลัก');
  if (['1', '2', '3', 'ปี'].indexOf(term) < 0) throw new Error('ภาคเรียนต้องเป็น 1, 2, 3 หรือ ปี');
  const id = year + '-' + term, ex = findBy_('Terms', 'term_id', id);
  if (!p.term_id && ex) throw new Error('มีภาคเรียน ' + term + '/' + year + ' อยู่แล้ว');
  if (p.term_id && p.term_id !== id) throw new Error('ไม่สามารถเปลี่ยนปี/ภาคเรียนของรายการเดิมได้');
  upsertMany_('Terms', [{ term_id: id, year: year, term: term, start_date: p.start_date || '', end_date: p.end_date || '',
    is_current: ex ? ex.is_current : 'FALSE', status: ex ? ex.status : 'OPEN', locked: ex ? ex.locked : 'FALSE', updated_at: now_() }]);
  audit_(u, ex ? 'EDIT_TERM' : 'ADD_TERM', 'Terms', id, p);
  return sortedTerms_();
}
function setTermState_(p, u) {
  const t = getTerm_(p.term_id), ups = [];
  const o = { term_id: t.term_id, updated_at: now_() };
  if (p.status !== undefined) o.status = p.status === 'CLOSED' ? 'CLOSED' : 'OPEN';
  if (p.locked !== undefined) o.locked = p.locked ? 'TRUE' : 'FALSE';
  if (p.is_current) {
    readAll_('Terms').forEach(function (x) { if (x.term_id !== t.term_id && x.is_current === 'TRUE') ups.push({ term_id: x.term_id, is_current: 'FALSE' }); });
    o.is_current = 'TRUE';
  }
  ups.push(o);
  upsertMany_('Terms', ups);
  audit_(u, 'TERM_STATE', 'Terms', t.term_id, { before: { status: t.status, locked: t.locked, is_current: t.is_current }, after: o });
  return sortedTerms_();
}
function deleteTerm_(p, u) {
  if (readAll_('Assignments').some(function (a) { return a.term_id === p.term_id; })) throw new Error('ภาคเรียนนี้มีการมอบหมายงานสอนแล้ว ไม่สามารถลบได้');
  deleteWhere_('Terms', function (t) { return t.term_id === p.term_id; });
  deleteWhere_('Homerooms', function (h) { return h.term_id === p.term_id; });
  audit_(u, 'DELETE_TERM', 'Terms', p.term_id, '');
  return sortedTerms_();
}
function copyAssignments_(p, u) {
  getTerm_(p.from_term); getTerm_(p.to_term);
  if (p.from_term === p.to_term) throw new Error('กรุณาเลือกภาคเรียนต้นทางและปลายทางที่ต่างกัน');
  const as = readAll_('Assignments'), exist = {};
  as.forEach(function (a) { if (a.term_id === p.to_term) exist[a.subject_id + '|' + gradeKey_(a.grade) + '|' + roomKey_(a.room)] = 1; });
  const add = as.filter(function (a) { return a.term_id === p.from_term && !exist[a.subject_id + '|' + gradeKey_(a.grade) + '|' + roomKey_(a.room)]; })
    .map(function (a) { return { assign_id: uid_('A'), term_id: p.to_term, subject_id: a.subject_id, teacher_id: a.teacher_id, grade: a.grade, room: a.room, updated_at: now_() }; });
  upsertMany_('Assignments', add);
  let hrAdd = [];
  if (p.homerooms !== false) {
    const hs = readAll_('Homerooms'), hx = {};
    hs.forEach(function (h) { if (h.term_id === p.to_term) hx[gradeKey_(h.grade) + '|' + roomKey_(h.room)] = 1; });
    hrAdd = hs.filter(function (h) { return h.term_id === p.from_term && !hx[gradeKey_(h.grade) + '|' + roomKey_(h.room)]; })
      .map(function (h) { return { hr_id: uid_('H'), term_id: p.to_term, grade: h.grade, room: h.room, teacher_id: h.teacher_id, teacher2_id: h.teacher2_id, updated_at: now_() }; });
    upsertMany_('Homerooms', hrAdd);
  }
  audit_(u, 'COPY_ASSIGNMENTS', 'Assignments', p.from_term + '→' + p.to_term, { assignments: add.length, homerooms: hrAdd.length });
  return { assignments: add.length, homerooms: hrAdd.length };
}

/* ============================ 16. ADMIN: STUDENTS ============================ */
function listStudents_() { return readAll_('Students').map(strip_); }
function cleanStudent_(r) {
  return { student_code: String(r.student_code || '').trim(), prefix: String(r.prefix || '').trim(),
    first_name: String(r.first_name || '').trim(), last_name: String(r.last_name || '').trim(), gender: String(r.gender || '').trim(),
    birth_date: String(r.birth_date || '').trim(), grade: gradeKey_(r.grade), room: roomKey_(r.room), number: String(r.number || '').trim() };
}
function saveStudent_(p, u) {
  const id = normId_(p.citizen_id);
  if (!id) throw new Error('เลขประจำตัวประชาชนต้องเป็นตัวเลข 13 หลัก');
  const ex = findBy_('Students', 'citizen_id', id);
  if (p.is_new && ex) throw new Error('มีนักเรียนเลขประจำตัวประชาชนนี้อยู่แล้ว: ' + fullName_(ex));
  const o = Object.assign({ citizen_id: id }, cleanStudent_(p), { note: p.note || '', updated_at: now_() });
  if (!o.first_name || !o.grade || !o.room) throw new Error('กรุณากรอกชื่อ ชั้น และห้อง');
  if (STUDENT_STATUSES.indexOf(p.status) >= 0) { o.status = p.status; if (!ex || ex.status !== p.status) o.status_date = p.status_date || today_(); }
  else if (!ex) { o.status = 'กำลังศึกษา'; o.status_date = today_(); }
  upsertMany_('Students', [o]);
  audit_(u, ex ? 'EDIT_STUDENT' : 'ADD_STUDENT', 'Students', id, { before: ex ? strip_(ex) : null, after: o });
  return strip_(findBy_('Students', 'citizen_id', id));
}
function deleteStudent_(p, u) {
  if (readAll_('Grades').some(function (g) { return g.citizen_id === p.citizen_id; })) throw new Error('นักเรียนมีผลการเรียนในระบบแล้ว กรุณาเปลี่ยนสถานะเป็น "ย้ายออก" แทนการลบ');
  const ex = findBy_('Students', 'citizen_id', p.citizen_id);
  deleteWhere_('Students', function (s) { return s.citizen_id === p.citizen_id; });
  audit_(u, 'DELETE_STUDENT', 'Students', p.citizen_id, ex ? strip_(ex) : '');
  return true;
}
function setStudentStatus_(p, u) {
  if (STUDENT_STATUSES.indexOf(p.status) < 0) throw new Error('สถานะไม่ถูกต้อง');
  const ups = (p.ids || []).map(function (id) { return { citizen_id: id, status: p.status, status_date: p.date || today_(), note: p.note || '', updated_at: now_() }; });
  const smap = mapBy_('Students', 'citizen_id');
  ups.forEach(function (x) { if (!smap[x.citizen_id]) throw new Error('ไม่พบนักเรียน ' + x.citizen_id); });
  upsertMany_('Students', ups);
  audit_(u, 'STUDENT_STATUS', 'Students', (p.ids || []).length + ' คน', { status: p.status, ids: p.ids, note: p.note });
  return listStudents_();
}
/** นำเข้าจากไฟล์ DMC (ฝั่ง client แปลงคอลัมน์เป็นรูปแบบมาตรฐานแล้ว) */
function importStudents_(p, u) {
  const rows = p.rows || [], newStatus = STUDENT_STATUSES.indexOf(p.new_status) >= 0 ? p.new_status : 'กำลังศึกษา';
  const ex = mapBy_('Students', 'citizen_id'), seen = {}, ups = [];
  const res = { added: 0, updated: 0, unchanged: 0, reactivated: 0, invalid: [], duplicates: [], missing: [], marked_out: 0 };
  const fields = ['student_code', 'prefix', 'first_name', 'last_name', 'gender', 'birth_date', 'grade', 'room', 'number'];
  rows.forEach(function (r, i) {
    const line = r._line || (i + 2), id = normId_(r.citizen_id);
    if (!id) { res.invalid.push({ row: line, reason: 'เลขประจำตัวประชาชนไม่ถูกต้อง', value: String(r.citizen_id || '') }); return; }
    if (seen[id]) { res.duplicates.push({ row: line, citizen_id: id }); return; }
    const o = Object.assign({ citizen_id: id }, cleanStudent_(r));
    if (!o.first_name || !o.grade || !o.room) { res.invalid.push({ row: line, reason: 'ไม่มีชื่อ/ชั้น/ห้อง', value: id }); return; }
    seen[id] = 1;
    const old = ex[id];
    if (!old) { o.status = newStatus; o.status_date = today_(); o.updated_at = now_(); ups.push(o); res.added++; return; }
    // ช่องว่างในไฟล์ = คงค่าเดิมในระบบ (รวมเลขที่ เมื่อไฟล์ DMC ไม่มีคอลัมน์เลขที่)
    let changed = fields.some(function (k) { return o[k] !== '' && String(old[k]) !== String(o[k]); });
    fields.forEach(function (k) { if (o[k] === '') o[k] = old[k]; });
    if (ACTIVE_STATUSES.indexOf(old.status) < 0 && p.reactivate) { o.status = 'ย้ายเข้า'; o.status_date = today_(); res.reactivated++; changed = true; }
    if (changed) { o.updated_at = now_(); ups.push(o); res.updated++; } else res.unchanged++;
  });
  const gradesInFile = {};
  rows.forEach(function (r) { gradesInFile[gradeKey_(r.grade)] = 1; });
  readAll_('Students').forEach(function (s) {
    if (!seen[s.citizen_id] && ACTIVE_STATUSES.indexOf(s.status) >= 0 && gradesInFile[gradeKey_(s.grade)]) {
      res.missing.push({ citizen_id: s.citizen_id, name: fullName_(s), grade: s.grade, room: s.room });
    }
  });
  if (p.mark_missing) {
    res.missing.forEach(function (m) { ups.push({ citizen_id: m.citizen_id, status: 'ย้ายออก', status_date: today_(), note: 'ไม่พบในไฟล์นำเข้า ' + today_(), updated_at: now_() }); });
    res.marked_out = res.missing.length;
  }
  upsertMany_('Students', ups);
  // น้ำหนัก/ส่วนสูงจากไฟล์ DMC → ค่าตั้งต้นของภาคเรียน (ไม่ทับค่าที่ครูกรอกแล้ว ครูกรอกใหม่ทับได้เสมอ)
  res.health = 0; res.health_kept = 0;
  if (p.health_term) {
    const term = getTerm_(p.health_term), hm = {}, hu = [];
    readAll_('Health').forEach(function (r) { if (r.term_id === term.term_id) hm[r.citizen_id] = r; });
    rows.forEach(function (r) {
      const id = normId_(r.citizen_id), w = num_(r.weight), ht = num_(r.height);
      if (!id || !seen[id] || w === null || ht === null || w < 5 || w > 200 || ht < 50 || ht > 230) return;
      const ex = hm[id];
      if (ex && ex.updated_by !== 'DMC_IMPORT') { res.health_kept++; return; }
      hu.push({ health_key: term.term_id + '|' + id, term_id: term.term_id, citizen_id: id, weight: w, height: ht,
        bmi: r2_(w / Math.pow(ht / 100, 2)), status: '', measured_date: '', updated_by: 'DMC_IMPORT', updated_at: now_() });
    });
    upsertMany_('Health', hu); res.health = hu.length;
  }
  audit_(u, 'IMPORT_STUDENTS', 'Students', rows.length + ' แถว',
    { added: res.added, updated: res.updated, invalid: res.invalid.length, duplicates: res.duplicates.length, marked_out: res.marked_out });
  return res;
}

/* ============================ 17. ADMIN: USERS ============================ */
function listUsers_() {
  return readAll_('Users').map(function (x) { const o = strip_(x); delete o.password_hash; delete o.salt; return o; });
}
function saveUser_(p, u) {
  if (!p.user_id) {
    const row = createUser_(Object.assign({}, p, { password: p.password || getSettings_().default_password || p.username }));
    audit_(u, 'ADD_USER', 'Users', row.user_id, { username: row.username, role: row.role });
    return listUsers_();
  }
  const ex = findBy_('Users', 'user_id', p.user_id);
  if (!ex) throw new Error('ไม่พบผู้ใช้');
  const uname = String(p.username || ex.username).trim();
  if (readAll_('Users').some(function (x) { return x.user_id !== ex.user_id && x.username.toLowerCase() === uname.toLowerCase(); })) throw new Error('ชื่อผู้ใช้ซ้ำ');
  const role = p.role === 'ADMIN' ? 'ADMIN' : 'TEACHER', active = p.active === false || p.active === 'FALSE' ? 'FALSE' : 'TRUE';
  if (ex.user_id === u.user_id && (role !== 'ADMIN' || active === 'FALSE')) throw new Error('ไม่สามารถลดสิทธิ์หรือปิดบัญชีของตนเองได้');
  const o = { user_id: ex.user_id, username: uname, prefix: p.prefix || '', first_name: p.first_name || '', last_name: p.last_name || '',
    role: role, position: p.position || '', department: p.department || '', phone: p.phone || '', email: p.email || '', active: active, updated_at: now_() };
  upsertMany_('Users', [o]);
  audit_(u, 'EDIT_USER', 'Users', ex.user_id, { before: { role: ex.role, active: ex.active, username: ex.username }, after: { role: role, active: active, username: uname } });
  return listUsers_();
}
function deleteUser_(p, u) {
  if (p.user_id === u.user_id) throw new Error('ไม่สามารถลบบัญชีของตนเองได้');
  if (readAll_('Assignments').some(function (a) { return a.teacher_id === p.user_id; }) ||
      readAll_('Homerooms').some(function (h) { return h.teacher_id === p.user_id || h.teacher2_id === p.user_id; })) {
    throw new Error('ครูท่านนี้มีงานสอน/ประจำชั้นในระบบ กรุณาปิดการใช้งานแทนการลบ');
  }
  const ex = findBy_('Users', 'user_id', p.user_id);
  deleteWhere_('Users', function (x) { return x.user_id === p.user_id; });
  audit_(u, 'DELETE_USER', 'Users', p.user_id, ex ? ex.username : '');
  return listUsers_();
}
function resetPassword_(p, u) {
  const ex = findBy_('Users', 'user_id', p.user_id);
  if (!ex) throw new Error('ไม่พบผู้ใช้');
  const pw = String(p.password || getSettings_().default_password || ex.username);
  if (pw.length < 4) throw new Error('รหัสผ่านสั้นเกินไป');
  const salt = Utilities.getUuid();
  upsertMany_('Users', [{ user_id: ex.user_id, salt: salt, password_hash: hash_(pw, salt), must_change: 'TRUE', updated_at: now_() }]);
  audit_(u, 'RESET_PASSWORD', 'Users', ex.user_id, ex.username);
  return { username: ex.username, password: pw };
}
function importUsers_(p, u) {
  const res = { added: 0, updated: 0, errors: [] }, dp = getSettings_().default_password;
  (p.rows || []).forEach(function (r, i) {
    try {
      const uname = String(r.username || '').trim();
      const ex = readAll_('Users').find(function (x) { return x.username.toLowerCase() === uname.toLowerCase(); });
      if (ex) {
        upsertMany_('Users', [{ user_id: ex.user_id, prefix: r.prefix || ex.prefix, first_name: r.first_name || ex.first_name,
          last_name: r.last_name || ex.last_name, position: r.position || ex.position, department: r.department || ex.department,
          phone: r.phone || ex.phone, email: r.email || ex.email, updated_at: now_() }]);
        res.updated++;
      } else {
        createUser_(Object.assign({}, r, { username: uname, password: r.password || dp || uname, role: r.role === 'ADMIN' ? 'ADMIN' : 'TEACHER' }));
        res.added++;
      }
    } catch (e) { res.errors.push({ row: r._line || i + 2, error: e.message }); }
  });
  audit_(u, 'IMPORT_USERS', 'Users', '', res);
  return res;
}

/* ============================ 18. ADMIN: SUBJECTS & ASSIGNMENTS ============================ */
/** นำเข้ารายวิชาจากไฟล์ (ฝั่ง client แปลงคอลัมน์แล้ว) — รายวิชาที่มี รหัส+ชั้น ซ้ำจะอัปเดต */
function importSubjects_(p, u) {
  const res = { added: 0, updated: 0, errors: [] }, ups = [], recalc = {};
  const all = readAll_('Subjects'), seen = {};
  (p.rows || []).forEach(function (r, i) {
    const line = r._line || i + 2;
    try {
      const code = String(r.code || '').trim(), name = String(r.name || '').trim(), grade = gradeKey_(r.grade);
      if (!code || !name) throw new Error('ไม่มีรหัสวิชาหรือชื่อวิชา');
      if (!grade) throw new Error('ไม่ระบุชั้น');
      const k = code + '|' + grade;
      if (seen[k]) throw new Error('ซ้ำในไฟล์ (' + code + ' ' + grade + ')');
      seen[k] = 1;
      let rc = num_(r.ratio_collect), re = num_(r.ratio_exam);
      if (rc === null && re === null) { rc = 70; re = 30; } else if (rc === null) rc = 100 - re; else if (re === null) re = 100 - rc;
      if (rc < 0 || re < 0 || Math.abs(rc + re - 100) > 0.001) throw new Error('สัดส่วนเก็บ+สอบ ต้องรวม 100');
      const hours = num_(r.hours);
      let cr = num_(r.credit);
      if (cr === null && hours !== null) cr = Math.round(hours / 40 * 2) / 2;
      if (cr === null || cr < 0) throw new Error('หน่วยกิตไม่ถูกต้อง');
      const ex = all.find(function (s) { return s.code === code && gradeKey_(s.grade) === grade; });
      ups.push({ subject_id: ex ? ex.subject_id : uid_('S'), code: code, name: name, grade: grade,
        type: r.type === 'เพิ่มเติม' ? 'เพิ่มเติม' : 'พื้นฐาน', learning_area: r.learning_area || (ex ? ex.learning_area : ''),
        credit: cr, hours: hours === null ? (ex ? ex.hours : '') : hours, ratio_collect: rc, ratio_exam: re, active: 'TRUE', updated_at: now_() });
      if (ex) { res.updated++; if (Number(ex.ratio_collect) !== rc) recalc[ex.subject_id] = 1; } else res.added++;
    } catch (e) { res.errors.push({ row: line, error: e.message }); }
  });
  upsertMany_('Subjects', ups);
  if (Object.keys(recalc).length) {
    const tmap = mapBy_('Terms', 'term_id');
    readAll_('Assignments').forEach(function (a) { const t = tmap[a.term_id]; if (recalc[a.subject_id] && t && t.locked !== 'TRUE') recalcAssign_(a); });
  }
  audit_(u, 'IMPORT_SUBJECTS', 'Subjects', '', { added: res.added, updated: res.updated, errors: res.errors.length });
  res.subjects = readAll_('Subjects').map(strip_);
  return res;
}
/** ข้อมูลน้ำหนัก/ส่วนสูงทั้งโรงเรียนของภาคเรียน สำหรับส่งออกไปอัปเดต DMC */
/**
 * ผลการเรียนรายปีของทั้งระดับชั้น (ทุกห้อง) สำหรับส่งออกไป SchoolMIS
 * - มีภาคเรียน "ปี" → ใช้ผลการเรียน (หลังแก้ไข) ของภาคนั้นโดยตรง
 * - ไม่มี → รวมทุกภาคเรียนที่สอนวิชานั้น: คะแนนรวมรายปี = ค่าเฉลี่ยคะแนนรวมแต่ละภาค แล้วตัดเกรดตามเกณฑ์
 *   ภาคใดค้าง ร/มส → ผลรายปีเป็น ร/มส (มส มาก่อน) · ข้อมูลไม่ครบทุกภาค → ยังไม่ส่งออก (ว่าง)
 */
function gradeExportYear_(p) {
  const year = String(p.year || '').trim();
  const terms = readAll_('Terms').filter(function (t) { return t.year === year; });
  if (!terms.length) throw new Error('ไม่พบปีการศึกษา ' + year);
  const tmap = {}; terms.forEach(function (t) { tmap[t.term_id] = t; });
  const as = readAll_('Assignments').filter(function (a) { return tmap[a.term_id]; });
  const grades = []; as.forEach(function (a) { const g = gradeKey_(a.grade); if (grades.indexOf(g) < 0) grades.push(g); });
  const termInfo = terms.map(function (t) { return { term_id: t.term_id, term: t.term, locked: t.locked === 'TRUE' || t.status === 'CLOSED' }; })
    .sort(function (x, y) { return String(x.term).localeCompare(String(y.term)); });
  if (!p.grade) return { year: year, grades: grades, terms: termInfo };
  const g = gradeKey_(p.grade), smap = mapBy_('Subjects', 'subject_id');
  const mine = as.filter(function (a) { return gradeKey_(a.grade) === g; });
  const a2 = {}, subs = {}, subTerms = {};
  mine.forEach(function (a) {
    const t = tmap[a.term_id];
    a2[a.assign_id] = { sid: a.subject_id, term: t.term };
    if (smap[a.subject_id]) subs[a.subject_id] = smap[a.subject_id];
    const st = subTerms[a.subject_id] || (subTerms[a.subject_id] = []);
    if (st.indexOf(t.term) < 0) st.push(t.term);
  });
  const per = {};   // citizen_id → subject_id → term → result
  readAll_('Grades').forEach(function (x) {
    const m = a2[x.assign_id]; if (!m) return;
    const o = per[x.citizen_id] || (per[x.citizen_id] = {}), q = o[m.sid] || (o[m.sid] = {});
    q[m.term] = { total: x.total, final_grade: x.final_grade, special: x.special };
  });
  function combine(sid, rec) {
    rec = rec || {};
    const want = subTerms[sid] || [];
    if (want.indexOf('ปี') >= 0 && rec['ปี']) { const y = rec['ปี']; return { grade: y.final_grade || '', total: y.total, terms: rec, note: y.final_grade ? '' : 'ยังไม่มีผล' }; }
    const tl = want.filter(function (t) { return t !== 'ปี'; }).sort();
    const missing = tl.filter(function (t) { const r = rec[t]; return !r || (r.final_grade === '' && r.total === ''); });
    const sp = tl.map(function (t) { return rec[t] && rec[t].final_grade; }).filter(function (v) { return v === 'ร' || v === 'มส'; });
    if (sp.length) return { grade: sp.indexOf('มส') >= 0 ? 'มส' : 'ร', total: '', terms: rec, note: 'ค้าง ' + sp.join(',') };
    if (missing.length) return { grade: '', total: '', terms: rec, note: 'ยังไม่มีผลภาค ' + missing.join(', ') };
    const totals = tl.map(function (t) { return num_(rec[t].total); });
    if (totals.some(function (v) { return v === null; })) return { grade: '', total: '', terms: rec, note: 'คะแนนไม่ครบ' };
    const avg = r2_(totals.reduce(function (a, b) { return a + b; }, 0) / totals.length);
    return { grade: gradeOf_(avg), total: avg, terms: rec, note: '' };
  }
  const rows = readAll_('Students').filter(function (s) { return gradeKey_(s.grade) === g && (ACTIVE_STATUSES.indexOf(s.status) >= 0 || per[s.citizen_id]); })
    .sort(function (a, b) { return (+a.room - +b.room) || ((+a.number || 999) - (+b.number || 999)) || String(a.student_code).localeCompare(String(b.student_code)); })
    .map(function (s) {
      const v = {}; Object.keys(subs).forEach(function (sid) { v[sid] = combine(sid, (per[s.citizen_id] || {})[sid]); });
      return Object.assign(stuBrief_(s), { v: v });
    });
  const subjects = Object.keys(subs).map(function (k) { const s = subs[k]; return { subject_id: s.subject_id, code: s.code, name: s.name, type: s.type, terms: (subTerms[k] || []).sort() }; })
    .sort(function (a, b) { return ((a.type === 'พื้นฐาน' ? 0 : 1) - (b.type === 'พื้นฐาน' ? 0 : 1)) || String(a.code).localeCompare(String(b.code)); });
  return { year: year, grade: g, grades: grades, terms: termInfo, subjects: subjects, rows: rows };
}
function healthExport_(p) {
  const term = getTerm_(p.term_id), hm = {}, umap = mapBy_('Users', 'user_id'), hr = {};
  readAll_('Health').forEach(function (r) { if (r.term_id === term.term_id) hm[r.citizen_id] = r; });
  readAll_('Homerooms').forEach(function (h) { if (h.term_id === term.term_id) hr[gradeKey_(h.grade) + '/' + roomKey_(h.room)] = fullName_(umap[h.teacher_id]); });
  const rows = readAll_('Students').filter(function (s) { return ACTIVE_STATUSES.indexOf(s.status) >= 0; }).map(function (s) {
    const h = hm[s.citizen_id];
    return Object.assign(stuBrief_(s), { weight: h ? h.weight : '', height: h ? h.height : '', bmi: h ? h.bmi : '',
      status: h ? h.status : '', measured_date: h ? h.measured_date : '',
      source: !h || (h.weight === '' && h.height === '') ? '' : (h.updated_by === 'DMC_IMPORT' ? 'DMC' : 'TEACHER') });
  });
  return { term: strip_(term), rows: rows, homerooms: hr };
}
function saveSubject_(p, u) {
  const code = String(p.code || '').trim(), name = String(p.name || '').trim();
  if (!code || !name) throw new Error('กรุณากรอกรหัสวิชาและชื่อวิชา');
  const rc = num_(p.ratio_collect), re = num_(p.ratio_exam), cr = num_(p.credit);
  if (rc === null || re === null || rc < 0 || re < 0 || Math.abs(rc + re - 100) > 0.001) throw new Error('สัดส่วนคะแนนเก็บ + สอบ ต้องรวมเท่ากับ 100');
  if (cr === null || cr < 0) throw new Error('หน่วยกิต/น้ำหนักวิชาไม่ถูกต้อง');
  const grade = gradeKey_(p.grade);
  if (readAll_('Subjects').some(function (s) { return s.subject_id !== p.subject_id && s.code === code && gradeKey_(s.grade) === grade; })) throw new Error('รหัสวิชา ' + code + ' ของชั้น ' + grade + ' มีอยู่แล้ว');
  const ex = p.subject_id ? findBy_('Subjects', 'subject_id', p.subject_id) : null;
  const o = { subject_id: ex ? ex.subject_id : uid_('S'), code: code, name: name, grade: grade, type: p.type === 'เพิ่มเติม' ? 'เพิ่มเติม' : 'พื้นฐาน',
    learning_area: p.learning_area || '', credit: cr, hours: num_(p.hours) === null ? '' : num_(p.hours), ratio_collect: rc, ratio_exam: re,
    active: p.active === false || p.active === 'FALSE' ? 'FALSE' : 'TRUE', updated_at: now_() };
  upsertMany_('Subjects', [o]);
  if (ex && (Number(ex.ratio_collect) !== rc || Number(ex.ratio_exam) !== re)) {
    const tmap = mapBy_('Terms', 'term_id');
    readAll_('Assignments').forEach(function (a) {
      const t = tmap[a.term_id];
      if (a.subject_id === o.subject_id && t && t.locked !== 'TRUE') recalcAssign_(a);
    });
  }
  audit_(u, ex ? 'EDIT_SUBJECT' : 'ADD_SUBJECT', 'Subjects', o.subject_id, { before: ex ? strip_(ex) : null, after: o });
  return readAll_('Subjects').map(strip_);
}
function deleteSubject_(p, u) {
  if (readAll_('Assignments').some(function (a) { return a.subject_id === p.subject_id; })) throw new Error('รายวิชานี้ถูกมอบหมายงานสอนแล้ว กรุณาปิดการใช้งานแทนการลบ');
  deleteWhere_('Subjects', function (s) { return s.subject_id === p.subject_id; });
  audit_(u, 'DELETE_SUBJECT', 'Subjects', p.subject_id, '');
  return readAll_('Subjects').map(strip_);
}
function saveAssignments_(p, u) {
  getTerm_(p.term_id);
  if (!findBy_('Subjects', 'subject_id', p.subject_id)) throw new Error('กรุณาเลือกรายวิชา');
  if (!findBy_('Users', 'user_id', p.teacher_id)) throw new Error('กรุณาเลือกครูผู้สอน');
  const grade = gradeKey_(p.grade);
  if (p.assign_id) {
    const ex = getAssign_(p.assign_id);
    const o = { assign_id: ex.assign_id, teacher_id: p.teacher_id, updated_at: now_() };
    upsertMany_('Assignments', [o]);
    audit_(u, 'EDIT_ASSIGNMENT', 'Assignments', ex.assign_id, { teacher_before: ex.teacher_id, teacher_after: p.teacher_id });
    return true;
  }
  const rooms = (p.rooms || []).map(roomKey_).filter(String);
  if (!grade || !rooms.length) throw new Error('กรุณาระบุชั้นและห้องเรียน');
  const as = readAll_('Assignments'), ups = [];
  rooms.forEach(function (rm) {
    const ex = as.find(function (a) { return a.term_id === p.term_id && a.subject_id === p.subject_id && gradeKey_(a.grade) === grade && roomKey_(a.room) === rm; });
    ups.push(ex ? { assign_id: ex.assign_id, teacher_id: p.teacher_id, updated_at: now_() }
      : { assign_id: uid_('A'), term_id: p.term_id, subject_id: p.subject_id, teacher_id: p.teacher_id, grade: grade, room: rm, updated_at: now_() });
  });
  upsertMany_('Assignments', ups);
  audit_(u, 'ADD_ASSIGNMENT', 'Assignments', p.subject_id, { grade: grade, rooms: rooms, teacher: p.teacher_id });
  return true;
}
function deleteAssignment_(p, u) {
  const a = getAssign_(p.assign_id);
  const has = readAll_('Grades').some(function (g) { return g.assign_id === a.assign_id; });
  if (has && !p.force) throw new Error('HAS_DATA');
  deleteWhere_('Grades', function (g) { return g.assign_id === a.assign_id; });
  deleteWhere_('ScoreItems', function (i) { return i.assign_id === a.assign_id; });
  deleteWhere_('Attendance', function (r) { return r.assign_id === a.assign_id; });
  deleteWhere_('Assignments', function (x) { return x.assign_id === a.assign_id; });
  audit_(u, 'DELETE_ASSIGNMENT', 'Assignments', a.assign_id, strip_(a));
  return true;
}
function saveHomeroom_(p, u) {
  getTerm_(p.term_id);
  const grade = gradeKey_(p.grade), room = roomKey_(p.room);
  if (!grade || !room) throw new Error('กรุณาระบุชั้นและห้อง');
  if (!findBy_('Users', 'user_id', p.teacher_id)) throw new Error('กรุณาเลือกครูประจำชั้น');
  const dup = readAll_('Homerooms').find(function (h) { return h.hr_id !== p.hr_id && h.term_id === p.term_id && gradeKey_(h.grade) === grade && roomKey_(h.room) === room; });
  if (dup) throw new Error('ห้อง ' + grade + '/' + room + ' มีครูประจำชั้นในภาคเรียนนี้แล้ว');
  const o = { hr_id: p.hr_id || uid_('H'), term_id: p.term_id, grade: grade, room: room, teacher_id: p.teacher_id, teacher2_id: p.teacher2_id || '', updated_at: now_() };
  upsertMany_('Homerooms', [o]);
  audit_(u, p.hr_id ? 'EDIT_HOMEROOM' : 'ADD_HOMEROOM', 'Homerooms', o.hr_id, o);
  return true;
}
function deleteHomeroom_(p, u) {
  deleteWhere_('Homerooms', function (h) { return h.hr_id === p.hr_id; });
  deleteWhere_('Attendance', function (r) { return r.assign_id === 'HR:' + p.hr_id; });
  audit_(u, 'DELETE_HOMEROOM', 'Homerooms', p.hr_id, '');
  return true;
}

/* ============================ 19. AUDIT LOG VIEWER ============================ */
function listAudit_(p) {
  const s = sh_('AuditLog'), last = s.getLastRow(), lim = Math.min(Number(p.limit) || 300, 2000);
  if (last < 2) return [];
  const take = Math.min(last - 1, 3000), start = last - take + 1;
  const cols = SCHEMA.AuditLog;
  let rows = s.getRange(start, 1, take, cols.length).getDisplayValues().reverse().map(function (r) {
    const o = {}; cols.forEach(function (c, i) { o[c] = r[i]; }); return o;
  });
  const q = String(p.q || '').trim().toLowerCase();
  if (q) rows = rows.filter(function (r) { return cols.some(function (c) { return String(r[c]).toLowerCase().indexOf(q) >= 0; }); });
  if (p.action) rows = rows.filter(function (r) { return r.action === p.action; });
  return rows.slice(0, lim);
}

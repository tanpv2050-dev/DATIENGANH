/**
 * STEM-CLIL Digital Learning Hub – Backend Google Apps Script (v4.1 - có quản trị viên, đồng bộ 100% STEM-CLIL_Hub_Mau.xlsx)
 * Tương thích cấu trúc cột mặc định:
 * - Teachers: ['email', 'salt', 'hash']
 * - Classes:  ['code', 'name', 'owner']
 * - Lessons:  ['id', 'owner', 'code', 'subject', 'title', 'text', 'vocab']
 */

const SHEETS = {
  Teachers: ['email', 'salt', 'hash'],
  Classes: ['code', 'name', 'owner'],
  Lessons: ['id', 'owner', 'code', 'subject', 'title', 'text', 'vocab'],
  TeacherMeta: ['email', 'subject', 'classes'],
  ClassMeta: ['code', 'subject', 'studentCodes']
};

const WRITE_ACTIONS = ['register', 'saveClass', 'saveLesson', 'delLesson', 'delClass', 'adminSet', 'adminDel', 'updateClassStudents'];
// Quản trị viên: email trong Script property ADMIN_EMAILS (cách nhau bằng dấu phẩy).
function adm_() { return (PropertiesService.getScriptProperties().getProperty('ADMIN_EMAILS') || '').toLowerCase().split(/[,;\s]+/).filter(Boolean); }
const MAX_FAIL = 5;
const LOCK_SEC = 900;

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(SHEETS[name]);
    sheet.getRange(1, 1, 1, SHEETS[name].length).setFontWeight('bold').setBackground('#dff1ee');
  }
  return sheet;
}

function getRows_(name) {
  const sheet = getSheet_(name);
  if (sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getValues();
  const headers = values.shift().map(String);
  return values.map(row => {
    const obj = {};
    headers.forEach((h, i) => {
      obj[h] = row[i] != null ? String(row[i]) : '';
    });
    return obj;
  });
}

function hashPw_(pw, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + pw, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeCell_(val, maxLen) {
  const s = String(val == null ? '' : val).slice(0, maxLen || 8000);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function normEmail_(email) {
  return String(email || '').trim().toLowerCase().slice(0, 120);
}

// Môn, lớp phụ trách và danh sách mã học sinh lưu trong hai sheet riêng (TeacherMeta, ClassMeta),
// không còn dùng Script Properties (giới hạn ~9KB). Giao diện hàm giữ nguyên: {teachers:{}, classes:{}}.
function getMetaStore_() {
  const meta = { teachers: {}, classes: {} };
  getRows_('TeacherMeta').forEach(r => { if (r.email) meta.teachers[r.email.toLowerCase()] = { subject: r.subject, classes: r.classes }; });
  getRows_('ClassMeta').forEach(r => { if (r.code) meta.classes[r.code.toUpperCase()] = { subject: r.subject, studentCodes: r.studentCodes }; });
  if (!Object.keys(meta.teachers).length && !Object.keys(meta.classes).length) {   // chuyển dữ liệu cũ (nếu có) một lần
    try {
      const old = JSON.parse(PropertiesService.getScriptProperties().getProperty('CLIL_META_V4') || '');
      if (old && (old.teachers || old.classes)) {
        const m = { teachers: old.teachers || {}, classes: old.classes || {} };
        saveMetaStore_(m);
        return m;
      }
    } catch (_) {}
  }
  return meta;
}

function writeSheet_(name, rows) {
  const s = getSheet_(name), n = SHEETS[name].length;
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, n).clearContent();
  if (rows.length) {
    const r = s.getRange(2, 1, rows.length, n);
    r.setNumberFormat('@');   // định dạng văn bản: ô không bao giờ bị hiểu là công thức
    r.setValues(rows);
  }
}

function saveMetaStore_(meta) {
  writeSheet_('TeacherMeta', Object.keys(meta.teachers).map(e => [e, meta.teachers[e].subject || '', meta.teachers[e].classes || '']));
  writeSheet_('ClassMeta', Object.keys(meta.classes).map(c => [c, meta.classes[c].subject || '', meta.classes[c].studentCodes || '']));
}

function doGet(e) {
  return jsonOut_({
    ok: true,
    service: 'STEM-CLIL Digital Learning Hub API v4.0 (Excel Sync)',
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonOut_({ err: 'Dữ liệu gửi lên không đúng định dạng JSON.' });
  }

  const isWrite = WRITE_ACTIONS.indexOf(req && req.a) >= 0;
  const lock = LockService.getScriptLock();
  try {
    if (isWrite) lock.waitLock(15000);
    return jsonOut_(handleRequest_(req));
  } catch (err) {
    return jsonOut_({ err: 'Lỗi máy chủ Apps Script: ' + String(err.message || err) });
  } finally {
    if (isWrite) {
      try { lock.releaseLock(); } catch (_) {}
    }
  }
}

function handleRequest_(d) {
  const cache = CacheService.getScriptCache();
  const a = d.a;

  // 1. Đăng ký tài khoản Giáo viên theo Môn + Lớp
  if (a === 'register') {
    const regKey = PropertiesService.getScriptProperties().getProperty('REG_KEY');
    if (!regKey) return { err: 'Quản trị viên chưa cấu hình REG_KEY trong Script Properties.' };
    if (String(d.key || '').trim() !== regKey) return { err: 'Mã đăng ký giáo viên không chính xác.' };

    const email = normEmail_(d.email);
    const pw = String(d.pw || '');
    const subject = String(d.subject || 'Hóa học').trim().slice(0, 50);
    const classes = String(d.classes || '').trim().toUpperCase().slice(0, 200);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || pw.length < 8 || pw.length > 100) {
      return { err: 'Cần email hợp lệ và mật khẩu tối thiểu 8 ký tự.' };
    }
    if (getRows_('Teachers').some(t => t.email.toLowerCase() === email)) {
      return { err: 'Email này đã được đăng ký tài khoản.' };
    }

    const salt = Utilities.getUuid();
    getSheet_('Teachers').appendRow([email, salt, hashPw_(pw, salt)]);

    const meta = getMetaStore_();
    meta.teachers[email] = { subject: subject, classes: classes };

    if (classes) {
      const existingCodes = new Set(getRows_('Classes').map(c => c.code.toUpperCase()));
      classes.split(/[,;\s]+/).map(x => x.trim().toUpperCase()).filter(Boolean).forEach(clsCode => {
        if (/^[A-Z0-9_-]{2,15}$/.test(clsCode) && !existingCodes.has(clsCode)) {
          getSheet_('Classes').appendRow([clsCode, safeCell_('Lớp ' + clsCode + ' (' + subject + ')', 80), email]);
          meta.classes[clsCode] = { subject: subject, studentCodes: '' };
          existingCodes.add(clsCode);
        }
      });
    }
    saveMetaStore_(meta);

    return createSession_(email, subject, classes, cache);
  }

  // 2. Đăng nhập Giáo viên
  if (a === 'login') {
    const email = normEmail_(d.email);
    const failKey = 'fail_' + email;
    if (Number(cache.get(failKey) || 0) >= MAX_FAIL) {
      return { err: 'Tài khoản tạm khóa 15 phút do nhập sai mật khẩu quá 5 lần.' };
    }
    const teacher = getRows_('Teachers').find(t => t.email.toLowerCase() === email);
    if (!teacher || teacher.hash !== hashPw_(String(d.pw || ''), teacher.salt)) {
      cache.put(failKey, String(Number(cache.get(failKey) || 0) + 1), LOCK_SEC);
      return { err: 'Sai email hoặc mật khẩu.' };
    }
    cache.remove(failKey);

    const meta = getMetaStore_();
    const tMeta = meta.teachers[email] || { subject: 'Hóa học', classes: '' };
    return createSession_(email, tMeta.subject, tMeta.classes, cache);
  }

  // 3. Cổng Học sinh vào học không cần tài khoản (Mã lớp hoặc Mã học sinh)
  if (a === 'joinStudent' || a === 'getClass') {
    const inputCode = String(d.code || '').trim().toUpperCase();
    if (!inputCode) return { err: 'Vui lòng nhập Mã lớp hoặc Mã học sinh.' };

    const meta = getMetaStore_();
    const allClasses = getRows_('Classes');
    let targetClass = allClasses.find(c => c.code.toUpperCase() === inputCode);
    let matchedStudent = '';

    if (!targetClass) {
      targetClass = allClasses.find(c => {
        const cMeta = meta.classes[c.code.toUpperCase()] || {};
        const list = String(cMeta.studentCodes || '')
          .split(/[,;\s\n]+/)
          .map(s => s.trim().toUpperCase())
          .filter(Boolean);
        return list.includes(inputCode);
      });
      if (targetClass) {
        matchedStudent = inputCode;
      } else if (inputCode.includes('-')) {
        const prefix = inputCode.split('-')[0];
        targetClass = allClasses.find(c => c.code.toUpperCase() === prefix);
        if (targetClass) matchedStudent = inputCode;
      }
    }

    if (!targetClass) {
      return { err: 'Không tìm thấy Mã lớp hoặc Mã học sinh "' + inputCode + '".' };
    }

    const cMeta = meta.classes[targetClass.code.toUpperCase()] || {};
    const lessons = getRows_('Lessons')
      .filter(l => l.code.toUpperCase() === targetClass.code.toUpperCase())
      .map(l => ({
        id: l.id,
        code: l.code,
        subject: l.subject || cMeta.subject || '',
        title: l.title,
        text: l.text,
        vocab: l.vocab
      }));

    return {
      cls: {
        code: targetClass.code,
        name: targetClass.name,
        subject: cMeta.subject || ''
      },
      studentCode: matchedStudent,
      lessons: lessons
    };
  }

  // Xác thực phiên Giáo viên
  const me = cache.get('tok_' + d.token);
  if (!d.token || !me) {
    return { err: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
  }

  if (a.indexOf('admin') === 0) {
    if (adm_().indexOf(me) < 0) return { err: 'Chỉ quản trị viên được thực hiện thao tác này.' };
    const meta = getMetaStore_(), tSheet = getSheet_('Teachers');
    if (a === 'adminList') {
      const cls = getRows_('Classes'), ls = getRows_('Lessons'), ts = getRows_('Teachers');
      return {
        teachers: ts.map(t => { const e = t.email.toLowerCase(), m = meta.teachers[e] || {}; return { email: t.email, subject: m.subject || '', classes: m.classes || '', n: cls.filter(c => c.owner.toLowerCase() === e).length, admin: adm_().indexOf(e) >= 0 }; }),
        classes: cls.map(c => ({ code: c.code, name: c.name, owner: c.owner, n: ls.filter(l => l.code.toUpperCase() === c.code.toUpperCase()).length })),
        totals: { teachers: ts.length, classes: cls.length, lessons: ls.length }
      };
    }
    const em = normEmail_(d.email), tv = tSheet.getDataRange().getValues();
    if (a === 'adminSet') {   // tạo tài khoản mới hoặc đặt lại mật khẩu
      const pw = String(d.pw || ''), subject = String(d.subject || 'Hóa học').trim().slice(0, 50), classes = String(d.classes || '').trim().toUpperCase().slice(0, 200);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) || pw.length < 8 || pw.length > 100) return { err: 'Cần email hợp lệ và mật khẩu từ 8 ký tự.' };
      const salt = Utilities.getUuid(), h = hashPw_(pw, salt);
      let found = false;
      for (let i = 1; i < tv.length; i++) if (String(tv[i][0]).toLowerCase() === em) { tSheet.getRange(i + 1, 2, 1, 2).setValues([[salt, h]]); found = true; }
      if (!found) tSheet.appendRow([em, salt, h]);
      cache.remove('fail_' + em);
      meta.teachers[em] = { subject: subject, classes: classes };
      const used = new Set(getRows_('Classes').map(c => c.code.toUpperCase()));
      classes.split(/[,;\s]+/).filter(Boolean).forEach(code => {
        if (/^[A-Z0-9_-]{2,15}$/.test(code) && !used.has(code)) { getSheet_('Classes').appendRow([code, safeCell_('Lớp ' + code + ' (' + subject + ')', 80), em]); meta.classes[code] = { subject: subject, studentCodes: '' }; used.add(code); }
      });
      saveMetaStore_(meta);
      return { ok: true };
    }
    if (a === 'adminDel') {
      if (em === me) return { err: 'Không thể xóa chính tài khoản đang đăng nhập.' };
      for (let i = tv.length - 1; i >= 1; i--) if (String(tv[i][0]).toLowerCase() === em) tSheet.deleteRow(i + 1);
      delete meta.teachers[em]; saveMetaStore_(meta);
      return { ok: true };
    }
  }

  if (a === 'logout') {
    cache.remove('tok_' + d.token);
    return { ok: true };
  }

  if (a === 'myData') {
    const meta = getMetaStore_();
    const tMeta = meta.teachers[me] || { subject: 'Hóa học', classes: '' };
    const myClasses = getRows_('Classes')
      .filter(c => c.owner.toLowerCase() === me)
      .map(c => {
        const cMeta = meta.classes[c.code.toUpperCase()] || {};
        return {
          code: c.code,
          name: c.name,
          owner: c.owner,
          subject: cMeta.subject || tMeta.subject || 'Hóa học',
          studentCodes: cMeta.studentCodes || ''
        };
      });

    return {
      profile: {
        email: me,
        subject: tMeta.subject || 'Hóa học',
        classes: tMeta.classes || ''
      },
      classes: myClasses,
      lessons: getRows_('Lessons').filter(l => l.owner.toLowerCase() === me)
    };
  }

  if (a === 'saveClass') {
    const name = String(d.name || '').trim().slice(0, 80);
    const subject = String(d.subject || 'Hóa học').trim().slice(0, 50);
    const studentCodes = String(d.studentCodes || '').trim().toUpperCase().slice(0, 3000);
    let customCode = String(d.code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 15);
    if (!name) return { err: 'Vui lòng nhập tên lớp.' };

    const usedCodes = new Set(getRows_('Classes').map(c => c.code.toUpperCase()));
    if (customCode) {
      if (usedCodes.has(customCode)) return { err: 'Mã lớp "' + customCode + '" đã tồn tại.' };
    } else {
      do {
        customCode = Utilities.getUuid().replace(/-/g, '').slice(0, 6).toUpperCase();
      } while (usedCodes.has(customCode));
    }

    getSheet_('Classes').appendRow([customCode, safeCell_(name, 80), me]);

    const meta = getMetaStore_();
    meta.classes[customCode] = { subject: subject, studentCodes: studentCodes };
    saveMetaStore_(meta);

    return { code: customCode };
  }

  if (a === 'updateClassStudents') {
    const code = String(d.code || '').trim().toUpperCase();
    const mine = getRows_('Classes').find(c => c.code.toUpperCase() === code && c.owner.toLowerCase() === me);
    if (!mine) return { err: 'Bạn không có quyền quản trị lớp này.' };
    const meta = getMetaStore_();
    const list = String(d.studentCodes || '').toUpperCase().split(/[\s,;]+/).filter(x => /^[A-Z0-9_-]{2,20}$/.test(x));
    meta.classes[code] = Object.assign(meta.classes[code] || {}, { studentCodes: Array.from(new Set(list)).join(', ').slice(0, 20000) });
    saveMetaStore_(meta);
    return { ok: true, n: list.length };
  }

  if (a === 'saveLesson') {
    const l = d.l || {};
    const targetCode = String(l.code || '').trim().toUpperCase();
    const myClass = getRows_('Classes').find(c => c.code.toUpperCase() === targetCode && c.owner.toLowerCase() === me);
    if (!myClass) return { err: 'Bạn không có quyền quản trị lớp này.' };

    const title = String(l.title || '').trim();
    const vocab = String(l.vocab || '').trim();
    let text = String(l.text || '').trim();
    // Bài chỉ có bảng từ vựng vẫn hợp lệ: nội dung (text) lấy từ cột định nghĩa của vocab (en|vi|định nghĩa).
    if (!text && vocab) {
      text = vocab.split(/\n+/).map(s => (s.split('|')[2] || '').trim()).filter(Boolean).join('\n')
        || vocab.split(/\n+/).map(s => s.split('|').slice(0, 2).join(' – ').trim()).filter(Boolean).join('\n');
    }
    if (!title) return { err: 'Thiếu tiêu đề bài học.' };
    if (!text) return { err: 'Thiếu nội dung bài học: hãy chọn ít nhất một từ vựng, khung câu hoặc bài tập.' };

    const meta = getMetaStore_();
    const cMeta = meta.classes[targetCode] || {};

    // Cùng lớp + cùng tiêu đề (hoặc cùng id): cập nhật bài cũ, không nhân đôi.
    // Tiêu đề so khớp sau khi bỏ hậu tố tỷ lệ " [EN: 27%]" để lưu lại với tỷ lệ khác vẫn là CẬP NHẬT, không tạo bài trùng.
    const baseTitle_ = t => String(t || '').replace(/\s*\[EN:[^\]]*\]\s*$/i, '').trim().toLowerCase();
    const ls = getSheet_('Lessons'), lv = ls.getDataRange().getValues(), st = safeCell_(title, 180);
    const vals = [targetCode, safeCell_(l.subject || cMeta.subject || 'Hóa học', 50), st, safeCell_(text, 25000), safeCell_(vocab, 12000)];
    for (let i = 1; i < lv.length; i++) {
      const hit = l.id ? String(lv[i][0]) === String(l.id) : (String(lv[i][2]).toUpperCase() === targetCode && baseTitle_(lv[i][4]) === baseTitle_(title));
      if (hit && String(lv[i][1]).toLowerCase() === me) { ls.getRange(i + 1, 3, 1, 5).setValues([vals]); return { ok: true, updated: true }; }
    }
    ls.appendRow([Utilities.getUuid(), me, ...vals]);
    return { ok: true };
  }

  if (a === 'delLesson') {
    const sheet = getSheet_('Lessons');
    const values = sheet.getDataRange().getValues();
    for (let i = values.length - 1; i >= 1; i--) {
      if (String(values[i][0]) === String(d.id) && String(values[i][1]).toLowerCase() === me) {
        sheet.deleteRow(i + 1);
      }
    }
    return { ok: true };
  }

  if (a === 'delClass') {
    const delCode = String(d.code || '').trim().toUpperCase();
    const cSheet = getSheet_('Classes');
    const cVals = cSheet.getDataRange().getValues();
    let deleted = false;
    for (let i = cVals.length - 1; i >= 1; i--) {
      if (String(cVals[i][0]).toUpperCase() === delCode && String(cVals[i][2]).toLowerCase() === me) {
        cSheet.deleteRow(i + 1);
        deleted = true;
      }
    }
    if (!deleted) return { err: 'Bạn không có quyền xóa lớp này.' };

    const lSheet = getSheet_('Lessons');
    const lVals = lSheet.getDataRange().getValues();
    for (let i = lVals.length - 1; i >= 1; i--) {
      if (String(lVals[i][2]).toUpperCase() === delCode && String(lVals[i][1]).toLowerCase() === me) {
        lSheet.deleteRow(i + 1);
      }
    }

    const meta = getMetaStore_();
    delete meta.classes[delCode];
    saveMetaStore_(meta);

    return { ok: true };
  }

  return { err: 'Hành động không hợp lệ.' };
}

function createSession_(email, subject, classes, cache) {
  const token = Utilities.getUuid();
  cache.put('tok_' + token, email, 21600);
  return {
    token: token,
    admin: adm_().indexOf(String(email).toLowerCase()) >= 0,
    profile: {
      email: email,
      subject: subject,
      classes: classes
    }
  };
}
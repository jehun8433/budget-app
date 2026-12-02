/* ===== 구글시트 연결부 (Apps Script 전용) =====
 * 시트의 불러오기 코드(loader.js)가 이 파일을 받아 실행해요. doGet/doPost → handleGet_/handlePost_
 */
var LEDGER_LOGIC_VERSION = 4;

// 지출 표가 있는 탭: 스크립트 속성 'SHEET_NAME'에 탭 이름을 적으면 그 탭을 써요.
// 비워 두면 '월 | 대분류 | 소분류 ...' 제목 줄이 있는 탭 중 가장 왼쪽 탭을 자동으로 찾아요.
function sheetName_() {
  return String(PropertiesService.getScriptProperties().getProperty('SHEET_NAME') || '').trim();
}

function handleGet_(e) {
  // 주소 확인용. 데이터는 PIN과 함께 POST로만 내려줘요.
  return respond_(function () {
    return { app: 'budget', version: LEDGER_LOGIC_VERSION };
  });
}

function handlePost_(e) {
  return respond_(function () {
    var body = JSON.parse(e.postData.contents);
    checkPin_(body.pin);
    if (body.action === 'data') return { data: loadData_() };
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var ctx = context_();
      var result;
      if (body.action === 'add') result = ledgerAdd(ctx.adapter, body.entry);
      else if (body.action === 'update') result = ledgerUpdate(ctx.adapter, body.row, body.expect, body.fields);
      else if (body.action === 'delete') result = ledgerDelete(ctx.adapter, body.row, body.expect);
      else if (body.action === 'settings') {
        var sh = settingsSheet_(ctx);
        writeSettings_(sh, ledgerSettingsApply(readSettings_(sh), body.change));
        result = { row: 0, action: 'settings', newMonth: false };
      }
      else throw codeError_('UNKNOWN_ACTION', '알 수 없는 요청이에요');
      SpreadsheetApp.flush();
      return { result: result, data: loadData_() };
    } finally {
      lock.releaseLock();
    }
  });
}

/* ===== PIN 잠금 =====
 * PIN은 코드가 아니라 [프로젝트 설정 → 스크립트 속성]의 'PIN' 항목에 저장해요.
 * 5번 틀리면 10분 동안 잠겨요.
 */
var PIN_MAX_FAILS = 5;
var PIN_LOCK_MINUTES = 10;

function codeError_(code, message) {
  var err = new Error(message);
  err.code = code;
  return err;
}

function checkPin_(pin) {
  var props = PropertiesService.getScriptProperties();
  var real = String(props.getProperty('PIN') || '').trim();
  if (!real)
    throw codeError_('PIN_NOT_SET', "시트 쪽에 PIN이 아직 없어요. Apps Script ⚙️ 프로젝트 설정 → 스크립트 속성에 'PIN'을 추가해 주세요.");
  var lockUntil = Number(props.getProperty('PIN_LOCK_UNTIL') || 0);
  if (Date.now() < lockUntil)
    throw codeError_('PIN_LOCKED', 'PIN을 여러 번 틀려서 잠겼어요. ' + Math.ceil((lockUntil - Date.now()) / 60000) + '분 뒤에 다시 해 주세요.');
  pin = String(pin || '').trim();
  if (!pin) throw codeError_('PIN_REQUIRED', 'PIN을 입력해 주세요');
  if (pin !== real) {
    var fails = Number(props.getProperty('PIN_FAILS') || 0) + 1;
    if (fails >= PIN_MAX_FAILS) {
      props.setProperty('PIN_LOCK_UNTIL', String(Date.now() + PIN_LOCK_MINUTES * 60000));
      props.setProperty('PIN_FAILS', '0');
      throw codeError_('PIN_LOCKED', 'PIN을 ' + PIN_MAX_FAILS + '번 틀려서 ' + PIN_LOCK_MINUTES + '분 동안 잠겼어요.');
    }
    props.setProperty('PIN_FAILS', String(fails));
    throw codeError_('PIN_WRONG', 'PIN이 틀렸어요. (남은 기회 ' + (PIN_MAX_FAILS - fails) + '번)');
  }
  if (props.getProperty('PIN_FAILS') && props.getProperty('PIN_FAILS') !== '0') props.setProperty('PIN_FAILS', '0');
}

function respond_(fn) {
  var out;
  try {
    out = fn();
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err), code: (err && err.code) || '' };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function loadData_() {
  var ctx = context_();
  var rows = ledgerParse(ctx.adapter.read());
  var d = ledgerData(rows, 13, readSettings_(settingsSheet_(ctx, rows)));
  d.logicVersion = LEDGER_LOGIC_VERSION;
  d.autoUpdate = typeof LEDGER_LOADER !== 'undefined';
  d.sheetName = ctx.name;
  return d;
}

/* ===== 앱설정 탭 =====
 * A: 대분류 | B: 소분류 | D: 결제자 | F: 결제수단  (2행부터, 위에서부터 순서대로)
 * 탭이 없으면 기존 내역에서 목록을 뽑아 새로 만들어요. 시트에서 직접 고쳐도 돼요.
 */
var SETTINGS_SHEET = '앱설정';

function settingsSheet_(ctx, rows) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SETTINGS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SETTINGS_SHEET);
    writeSettings_(sh, ledgerSettingsFromRows(rows || ledgerParse(ctx.adapter.read())));
  }
  return sh;
}

function readSettings_(sh) {
  var st = { categories: [], payers: [], methods: [] };
  var last = sh.getLastRow();
  if (last < 2) return st;
  var vals = sh.getRange(2, 1, last - 1, 6).getDisplayValues();
  var index = {};
  vals.forEach(function (r) {
    var major = String(r[0]).trim();
    var minor = String(r[1]).trim();
    if (major) {
      if (!(major in index)) {
        index[major] = st.categories.length;
        st.categories.push({ major: major, minors: [] });
      }
      var c = st.categories[index[major]];
      if (minor && c.minors.indexOf(minor) < 0) c.minors.push(minor);
    }
    var payer = String(r[3]).trim();
    var method = String(r[5]).trim();
    if (payer && st.payers.indexOf(payer) < 0) st.payers.push(payer);
    if (method && st.methods.indexOf(method) < 0) st.methods.push(method);
  });
  return st;
}

function writeSettings_(sh, st) {
  var pairs = [];
  st.categories.forEach(function (c) {
    if (!c.minors.length) pairs.push([c.major, '']);
    c.minors.forEach(function (m) {
      pairs.push([c.major, m]);
    });
  });
  var n = Math.max(pairs.length, st.payers.length, st.methods.length, 1);
  var out = [];
  for (var i = 0; i < n; i++) {
    out.push([
      pairs[i] ? pairs[i][0] : '',
      pairs[i] ? pairs[i][1] : '',
      '',
      st.payers[i] || '',
      '',
      st.methods[i] || '',
    ]);
  }
  var maxRows = Math.max(sh.getMaxRows(), n + 1);
  if (sh.getMaxRows() < n + 1) sh.insertRowsAfter(sh.getMaxRows(), n + 1 - sh.getMaxRows());
  sh.getRange(2, 1, maxRows - 1, 6).clearContent();
  sh.getRange(1, 1, 1, 6).setValues([['대분류', '소분류', '', '결제자', '', '결제수단']]).setFontWeight('bold').setBackground('#EEF2FF');
  sh.getRange(1, 3).setBackground(null);
  sh.getRange(1, 5).setBackground(null);
  sh.getRange(2, 1, n, 6).setValues(out);
  sh.setFrozenRows(1);
  sh.getRange(1, 8).setValue('가계부 앱이 쓰는 목록이에요. 직접 고쳐도 되고, 위에서부터 순서대로 앱에 보여요.').setFontColor('#8A94A3');
}

function findHeader_(sh) {
  var lastRow = Math.min(10, sh.getLastRow());
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 8) return null;
  var vals = sh.getRange(1, 1, lastRow, lastCol).getDisplayValues();
  for (var r = 0; r < vals.length; r++) {
    for (var c = 0; c + 8 <= vals[r].length; c++) {
      if (String(vals[r][c]).trim() !== '월') continue;
      var cols = {};
      for (var k = 0; k < 8; k++) {
        var name = String(vals[r][c + k]).trim();
        if (LEDGER_FIELDS.indexOf(name) >= 0) cols[name] = c + k + 1;
      }
      if (Object.keys(cols).length === 8) return { row: r + 1, col: c + 1, cols: cols };
    }
  }
  return null;
}

function context_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = sheetName_();
  if (name && !ss.getSheetByName(name)) throw new Error("스크립트 속성 SHEET_NAME에 적힌 '" + name + "' 탭이 없어요");
  var sheets = name ? [ss.getSheetByName(name)] : ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    if (!sh) continue;
    var hdr = findHeader_(sh);
    if (hdr) return { sheet: sh, name: sh.getName(), adapter: adapter_(ss, sh, hdr) };
  }
  throw new Error("시트에서 '월 | 대분류 | 소분류 | 내용 | 금액 | 결제일자 | 결제자 | 결제수단' 제목 줄을 찾지 못했어요");
}

function adapter_(ss, sh, hdr) {
  var tz = ss.getSpreadsheetTimeZone();
  var C = hdr.col;
  var W = 8;
  var toDate = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    var m = String(v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (!m) return '';
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  };
  return {
    read: function () {
      var first = hdr.row + 1;
      var n = sh.getLastRow() - hdr.row;
      if (n <= 0) return [];
      var vals = sh.getRange(first, C, n, W).getValues();
      return vals.map(function (row, i) {
        var values = {};
        LEDGER_FIELDS.forEach(function (name) {
          var v = row[hdr.cols[name] - C];
          values[name] = name === '결제일자' ? toDate(v) : v;
        });
        return { r: first + i, values: values };
      });
    },
    insertRows: function (before, count) {
      // 지출 표 열만 아래로 밀기 (같은 줄의 다른 표는 건드리지 않음)
      sh.getRange(before, C, count, W).insertCells(SpreadsheetApp.Dimension.ROWS);
    },
    deleteRow: function (row) {
      sh.getRange(row, C, 1, W).deleteCells(SpreadsheetApp.Dimension.ROWS);
    },
    copyFormat: function (from, to, count) {
      sh.getRange(from, C, count, W).copyTo(sh.getRange(to, C, count, W), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    },
    writeRow: function (row, fields) {
      Object.keys(fields).forEach(function (name) {
        var v = fields[name];
        if (v === null || v === undefined) v = '';
        if (typeof v === 'string' && /^[=+\-@]/.test(v) && name !== '결제자') v = "'" + v;
        sh.getRange(row, hdr.cols[name]).setValue(v);
      });
    },
  };
}

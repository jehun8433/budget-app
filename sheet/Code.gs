// 가계부 앱 ↔ 구글시트 연결 코드 (https://github.com/jehun8433/budget-app)
// 이 파일 전체를 Apps Script 편집기에 붙여넣으세요.

/*
 * 가계부 ↔ 구글시트 공통 로직
 * - 구글 Apps Script(Code.gs)와 앱의 체험 모드가 같은 코드를 사용합니다.
 * - 시트 양식: 월 | 대분류 | 소분류 | 내용 | 금액 | 결제일자 | 결제자 | 결제수단
 *   최신 달이 맨 위, 달마다 항목 줄을 미리 만들어 두고 금액/날짜를 채우는 방식.
 */
var LEDGER_FIELDS = ['월', '대분류', '소분류', '내용', '금액', '결제일자', '결제자', '결제수단'];

function ledgerNum(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return v;
  var s = String(v).replace(/[,\s원₩]/g, '');
  if (s === '') return null;
  var n = Number(s);
  return isNaN(n) ? null : n;
}

function ledgerStr(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

/** 금액 → 내용에 붙이는 천 원 단위 표기: 22000 → "22", 20400 → "20.4" */
function ledgerTag(amount) {
  return String(Math.round(amount / 100) / 10);
}

function ledgerHasTag(memo) {
  return /\(\d+(\.\d+)?\)/.test(memo);
}

/** adapter.read() 결과([{r, values:{월:..}}]) → 줄 목록 */
function ledgerParse(raw) {
  return raw.map(function (x) {
    var v = x.values;
    return {
      row: x.r,
      month: ledgerNum(v['월']),
      major: ledgerStr(v['대분류']),
      minor: ledgerStr(v['소분류']),
      memo: ledgerStr(v['내용']),
      amount: ledgerNum(v['금액']),
      date: ledgerStr(v['결제일자']),
      payer: ledgerStr(v['결제자']),
      method: ledgerStr(v['결제수단']),
    };
  });
}

/** 위에서부터 같은 '월' 값이 이어지는 줄들을 한 달 묶음으로 */
function ledgerBlocks(rows) {
  var blocks = [];
  var cur = null;
  rows.forEach(function (r) {
    if (r.month === null) return;
    if (!cur || cur.month !== r.month) {
      cur = { year: null, month: r.month, rows: [] };
      blocks.push(cur);
    }
    cur.rows.push(r);
  });
  // 연도: 결제일자에서 가장 많이 나온 연도
  blocks.forEach(function (b) {
    var count = {};
    var best = null;
    b.rows.forEach(function (r) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(r.date)) {
        var y = r.date.slice(0, 4);
        count[y] = (count[y] || 0) + 1;
        if (best === null || count[y] > count[best]) best = y;
      }
    });
    b.year = best === null ? null : Number(best);
  });
  var i;
  var fill = function () {
    for (i = 1; i < blocks.length; i++) {
      var up = blocks[i - 1];
      if (blocks[i].year === null && up.year !== null)
        blocks[i].year = blocks[i].month < up.month ? up.year : up.year - 1;
    }
    for (i = blocks.length - 2; i >= 0; i--) {
      var down = blocks[i + 1];
      if (blocks[i].year === null && down.year !== null)
        blocks[i].year = blocks[i].month > down.month ? down.year : down.year + 1;
    }
  };
  fill();
  if (blocks.length && blocks[0].year === null) {
    blocks[0].year = new Date().getFullYear();
    fill();
  }
  return blocks;
}

/** 앱에 보낼 데이터: 최근 달 묶음 + 카테고리/결제자/결제수단 목록 (시트 순서대로) */
function ledgerData(rows, limit) {
  var blocks = ledgerBlocks(rows);
  var cats = [];
  var catIndex = {};
  var payers = [];
  var methods = [];
  blocks.forEach(function (b) {
    b.rows.forEach(function (r) {
      if (r.major) {
        if (!(r.major in catIndex)) {
          catIndex[r.major] = cats.length;
          cats.push({ major: r.major, minors: [] });
        }
        var c = cats[catIndex[r.major]];
        if (r.minor && c.minors.indexOf(r.minor) < 0) c.minors.push(r.minor);
      }
      if (r.payer && r.payer !== '-' && payers.indexOf(r.payer) < 0) payers.push(r.payer);
      if (r.method && r.method !== '-' && methods.indexOf(r.method) < 0) methods.push(r.method);
    });
  });
  return {
    months: blocks.slice(0, limit || 13),
    categories: cats,
    payers: payers,
    methods: methods,
  };
}

function ledgerLast(list) {
  return list.length ? list[list.length - 1] : null;
}

/** 새 달 묶음을 맨 위에 만들기: 바로 위(최신) 달의 항목 구성을 복사, 금액·날짜는 비움 */
function ledgerCreateMonth(adapter, top, newMonth) {
  // 고정 항목(내용에 금액 표기가 없는 줄)은 내용까지 그대로,
  // 그때그때 쓴 줄은 (소분류, 결제자, 결제수단) 조합마다 빈 줄 하나로
  var fixed = {};
  top.rows.forEach(function (r) {
    if (!ledgerHasTag(r.memo)) fixed[[r.major, r.minor, r.payer, r.method].join('|')] = true;
  });
  var seen = {};
  var template = [];
  top.rows.forEach(function (r) {
    var tagged = ledgerHasTag(r.memo);
    var combo = [r.major, r.minor, r.payer, r.method].join('|');
    if (tagged && fixed[combo]) return;
    var key = tagged ? combo : combo + '|' + r.memo;
    if (seen[key]) return;
    seen[key] = true;
    template.push({ src: r, memo: tagged ? '' : r.memo });
  });
  var first = top.rows[0].row;
  var n = template.length;
  adapter.insertRows(first, n);
  adapter.copyFormat(first + n, first, n);
  template.forEach(function (t, i) {
    adapter.writeRow(first + i, {
      월: newMonth,
      대분류: t.src.major,
      소분류: t.src.minor,
      내용: t.memo,
      금액: null,
      결제일자: '',
      결제자: t.src.payer,
      결제수단: t.src.method,
    });
  });
}

/**
 * 지출 추가. entry = {date:'YYYY-MM-DD', major, minor, memo, amount, payer, method}
 * 규칙: ① 같은 소분류의 빈 줄이 있으면 채우기 ② 같은 결제자·결제수단 줄이 있으면 합치기 ③ 없으면 새 줄
 * 반환: {row, action:'fill'|'merge'|'insert', newMonth:boolean}
 */
function ledgerAdd(adapter, e) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error('날짜 형식이 올바르지 않아요');
  if (!(e.amount > 0)) throw new Error('금액을 입력해 주세요');
  if (!e.major || !e.minor) throw new Error('분류를 선택해 주세요');
  var y = Number(e.date.slice(0, 4));
  var m = Number(e.date.slice(5, 7));
  var blocks = ledgerBlocks(ledgerParse(adapter.read()));
  var find = function () {
    return blocks.filter(function (b) {
      return b.year === y && b.month === m;
    })[0];
  };
  var blk = find();
  var newMonth = false;
  if (!blk) {
    var top = blocks[0];
    if (!top) throw new Error('시트에 기존 내역이 하나도 없어요');
    if (y * 12 + m <= top.year * 12 + top.month)
      throw new Error(m + '월 줄이 시트에 없어서 넣을 수 없어요');
    ledgerCreateMonth(adapter, top, m);
    newMonth = true;
    blocks = ledgerBlocks(ledgerParse(adapter.read()));
    blk = blocks[0];
  }

  var memo = ledgerStr(e.memo);
  var piece = (memo || e.minor) + '(' + ledgerTag(e.amount) + ')';
  var same = blk.rows.filter(function (r) {
    return r.major === e.major && r.minor === e.minor;
  });
  var score = function (r) {
    return (r.payer === e.payer ? 2 : 0) + (r.method === e.method ? 1 : 0);
  };

  // ① 빈 줄 채우기 (결제자가 같거나 비어 있거나 '-'인 줄)
  var empties = same
    .filter(function (r) {
      return r.amount === null && (!r.payer || r.payer === '-' || r.payer === e.payer);
    })
    .sort(function (a, b) {
      return score(b) - score(a);
    });
  if (empties.length) {
    var t = empties[0];
    adapter.writeRow(t.row, {
      내용: memo ? piece : t.memo || piece,
      금액: e.amount,
      결제일자: e.date,
      결제자: t.payer === '-' ? '-' : e.payer,
      결제수단: e.method,
    });
    return { row: t.row, action: 'fill', newMonth: newMonth };
  }

  // ② 같은 결제자·결제수단 줄에 합치기
  var mergeTo = ledgerLast(
    same.filter(function (r) {
      return r.amount !== null && r.payer === e.payer && r.method === e.method;
    }),
  );
  if (mergeTo) {
    adapter.writeRow(mergeTo.row, {
      내용: mergeTo.memo ? mergeTo.memo + '+' + piece : piece,
      금액: mergeTo.amount + e.amount,
      결제일자: mergeTo.date > e.date ? mergeTo.date : e.date,
    });
    return { row: mergeTo.row, action: 'merge', newMonth: newMonth };
  }

  // ③ 새 줄: 같은 소분류 → 같은 대분류 → 그 달 마지막 줄 아래
  var anchor =
    ledgerLast(same) ||
    ledgerLast(
      blk.rows.filter(function (r) {
        return r.major === e.major;
      }),
    ) ||
    ledgerLast(blk.rows);
  var at = anchor.row + 1;
  adapter.insertRows(at, 1);
  adapter.copyFormat(anchor.row, at, 1);
  adapter.writeRow(at, {
    월: blk.month,
    대분류: e.major,
    소분류: e.minor,
    내용: piece,
    금액: e.amount,
    결제일자: e.date,
    결제자: e.payer,
    결제수단: e.method,
  });
  return { row: at, action: 'insert', newMonth: newMonth };
}

function ledgerCheck(adapter, row, expect) {
  var t = ledgerParse(adapter.read()).filter(function (r) {
    return r.row === row;
  })[0];
  if (!t || t.major !== expect.major || t.minor !== expect.minor || t.memo !== expect.memo)
    throw new Error('그 사이 시트 내용이 바뀌었어요. 새로고침 후 다시 해 주세요.');
  return t;
}

/** 줄 수정. fields: {major, minor, memo, amount(null이면 비움), date, payer, method} */
function ledgerUpdate(adapter, row, expect, fields) {
  ledgerCheck(adapter, row, expect);
  var map = { major: '대분류', minor: '소분류', memo: '내용', amount: '금액', date: '결제일자', payer: '결제자', method: '결제수단' };
  var out = {};
  Object.keys(map).forEach(function (k) {
    if (k in fields) out[map[k]] = fields[k];
  });
  if ('amount' in fields && fields.amount === null) out['결제일자'] = '';
  adapter.writeRow(row, out);
  return { row: row, action: 'update', newMonth: false };
}

/** 줄 삭제 (지출 표 열만 위로 당김) */
function ledgerDelete(adapter, row, expect) {
  ledgerCheck(adapter, row, expect);
  adapter.deleteRow(row);
  return { row: row, action: 'delete', newMonth: false };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    LEDGER_FIELDS: LEDGER_FIELDS,
    ledgerParse: ledgerParse,
    ledgerBlocks: ledgerBlocks,
    ledgerData: ledgerData,
    ledgerAdd: ledgerAdd,
    ledgerUpdate: ledgerUpdate,
    ledgerDelete: ledgerDelete,
    ledgerTag: ledgerTag,
  };
}

/* ===== 구글시트 연결부 (Apps Script 전용) ===== */

// 지출 표가 있는 탭 이름. 비워 두면 '월 | 대분류 | 소분류 ...' 제목 줄이 있는 탭을 자동으로 찾아요.
var SHEET_NAME = '';

function doGet(e) {
  // 주소 확인용. 데이터는 PIN과 함께 POST로만 내려줘요.
  return respond_(function () {
    return { app: 'budget', version: 2 };
  });
}

function doPost(e) {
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
  return ledgerData(ledgerParse(ctx.adapter.read()), 13);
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
  var sheets = SHEET_NAME ? [ss.getSheetByName(SHEET_NAME)] : ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    var sh = sheets[i];
    if (!sh) continue;
    var hdr = findHeader_(sh);
    if (hdr) return { sheet: sh, adapter: adapter_(ss, sh, hdr) };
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

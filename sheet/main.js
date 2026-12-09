/* ===== 구글시트 연결부 (Apps Script 전용) =====
 * 시트의 불러오기 코드(loader.js)가 이 파일을 받아 실행해요. doGet/doPost → handleGet_/handlePost_
 */
var LEDGER_LOGIC_VERSION = 5;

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

var REQ_START_ = 0; // 이번 요청 시작 시각 (불러오기 속도 측정용)

function handlePost_(e) {
  REQ_START_ = Date.now();
  return respond_(function () {
    var body = JSON.parse(e.postData.contents);
    checkPin_(body.pin);
    if (body.action === 'data') return { data: loadData_(null, true) };
    if (String(body.action || '').indexOf('ocr.') === 0) return { result: ocrAction_(body) }; // 시트는 건드리지 않음
    if (body.action === 'items.add') return { result: itemsAdd_(body.rows) }; // 앱 전용 '품목기록' 탭에 덧붙이기만
    if (String(body.action || '').indexOf('items.') === 0) return { result: itemsAction_(body) }; // 품목기록 탭 + 지출 줄의 안 보이는 꼬리표만
    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      var ctx = context_();
      var result;
      if (body.action === 'batch') {
        // 여러 작업을 한 번에 (예: 지출 기록 + 지역화폐 잔액 빼기)
        (body.ops || []).forEach(function (op, i) {
          var r = runAction_(ctx, op);
          if (i === 0) result = r;
        });
      } else result = runAction_(ctx, body);
      SpreadsheetApp.flush();
      // 탭 구성이 그대로면 방금 찾은 탭·제목 줄 위치를 다시 쓰기 (탭마다 다시 훑지 않게)
      var rowOnly = ['add', 'update', 'delete', 'table.add', 'table.update', 'table.delete', 'asset.set', 'asset.adjust'];
      var tabsChanged = (body.action === 'batch' ? body.ops || [] : [body]).some(function (op) {
        return rowOnly.indexOf(op.action) < 0;
      });
      return { result: result, data: loadData_(tabsChanged ? null : ctx) };
    } finally {
      lock.releaseLock();
    }
  });
}

function runAction_(ctx, body) {
  var wb = workbook_();
  var names = tabNames_(ctx);
  var tab;
  switch (body.action) {
    case 'add':
      return ledgerAddTabs(ctx.tabs, body.entry);
    case 'update':
      tab = ledgerTabByName(ctx.tabs, body.sheet);
      return ledgerUpdate(tab.adapter, body.row, body.expect, body.fields);
    case 'delete':
      tab = ledgerTabByName(ctx.tabs, body.sheet);
      return ledgerDelete(tab.adapter, body.row, body.expect);
    case 'table.add':
      if (body.table === 'voucher') names.ledger = voucherTab_(ctx, body.record && body.record.date);
      return ledgerTableAdd(wb, names, body.table, body.record);
    case 'table.update':
      if (body.table === 'voucher') names.ledger = body.sheet || names.ledger;
      return ledgerTableUpdate(wb, names, body.table, body.row, body.expect, body.record);
    case 'table.delete':
      if (body.table === 'voucher') names.ledger = body.sheet || names.ledger;
      return ledgerTableDelete(wb, names, body.table, body.row, body.expect);
    case 'asset.set':
      return ledgerAssetSet(wb, names, body.row, body.col, body.value, body.name);
    case 'asset.adjust':
      return ledgerAssetAdjust(wb, names, body.row, body.col, body.delta, body.name);
    case 'ledger.newYear':
      return newYearTab_(ctx, body.year);
    case 'settings':
      var sh = settingsSheet_(ctx);
      writeSettings_(sh, ledgerSettingsApply(readSettings_(sh, ctx), body.change));
      return { row: 0, action: 'settings', newMonth: false };
    default:
      throw codeError_('UNKNOWN_ACTION', '알 수 없는 요청이에요');
  }
}

/** 상품권 사용 기록을 넣을 지출 탭: 날짜의 연도 탭, 없으면 가장 최근 탭 */
function voucherTab_(ctx, date) {
  var t = date ? ledgerTabFor(ctx.tabs, Number(String(date).slice(0, 4))) : null;
  return (t || ctx.tabs[0]).name;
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

function loadData_(ctx, measure) {
  // 단계별 시간 (앱의 '더보기 → 불러오기 속도'에 보여 줌)
  var t0 = Date.now(), last = t0, steps = [];
  var mark = function (name) {
    var now = Date.now();
    steps.push([name, now - last]);
    last = now;
  };
  if (REQ_START_) steps.push(['시작~PIN 확인', t0 - REQ_START_]);
  ctx = ctx || context_();
  mark('탭 찾기 (' + SpreadsheetApp.getActiveSpreadsheet().getSheets().length + '개 탭)');
  // 불러오기 동안은 같은 탭을 여러 번 읽지 않게 (읽기만 하는 구간이라 안전)
  ctx.tabs.forEach(function (t) {
    t.adapter.memo = true;
  });
  var rows = ledgerParse(ctx.adapter.read());
  var d = ledgerDataBlocks(ledgerMerged(ctx.tabs), 36, readSettings_(settingsSheet_(ctx, rows), ctx));
  d.ledgerTabs = ctx.tabs.map(function (t) {
    return { name: t.name, year: ledgerTabYear(t), named: !!t.year };
  });
  mark('지출 내역 읽기 (' + ctx.tabs.length + '개 탭) + 앱설정');
  // 연도별 탭의 [예상지출] 표 → 그 해 월말 정산의 용돈·저축 차감
  var wb = workbook_(); // 탭마다 한 번만 읽고 아래에서 같이 씀
  var names = tabNames_(ctx);
  d.plans = ctx.tabs.map(function (t) {
    return { sheet: t.name, year: ledgerTabYear(t), deductions: ledgerPlanDeductions(wb.grid(t.name)) };
  });
  mark('예상지출 표');
  var extras = ledgerExtras(wb, names);
  mark('수입·자금현황·경조사·상품권');
  d.income = extras.income;
  d.transfers = extras.transfers;
  d.assets = extras.assets;
  d.events = extras.events;
  d.vouchers = extras.vouchers;
  // 자산기록 탭: 없으면 만들고, 이번 달 총자금을 기록 (바뀌었을 때만 씀)
  try {
    snapshotSheet_();
    d.snapshots = ledgerSnapshotSync(wb, names, extras.assets, Utilities.formatDate(new Date(), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd'));
  } catch (err) {
    d.snapshots = [];
  }
  mark('자산기록');
  if (measure) d.timing = { steps: steps, server: Date.now() - (REQ_START_ || t0) };
  d.logicVersion = LEDGER_LOGIC_VERSION;
  d.autoUpdate = typeof LEDGER_LOADER !== 'undefined';
  d.sheetName = ctx.name;
  return d;
}

/* ===== 워크북 어댑터 (수입·이체·자금현황·경조사 탭) ===== */
function tabNames_(ctx) {
  var props = PropertiesService.getScriptProperties();
  return {
    asset: String(props.getProperty('ASSET_SHEET') || '자금현황').trim(),
    event: String(props.getProperty('EVENT_SHEET') || '경조사').trim(),
    snap: '자산기록',
    ledger: (ctx || context_()).name, // 가장 최근 지출 탭 (A~H열 상품권 사용 표)
    ledgers: (ctx || context_()).tabs.map(function (t) {
      return t.name;
    }),
  };
}

function workbook_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var tz = ss.getSpreadsheetTimeZone();
  var cache = {};
  var fmt = function (v) {
    return v instanceof Date ? Utilities.formatDate(v, tz, 'yyyy-MM-dd') : v;
  };
  var range = function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return null;
    var lr = sh.getLastRow();
    var lc = sh.getLastColumn();
    return lr && lc ? sh.getRange(1, 1, lr, lc) : null;
  };
  return {
    grid: function (name) {
      if (!(name in cache)) {
        var sh = ss.getSheetByName(name);
        var rg = range(name);
        cache[name] = !sh ? null : !rg ? [] : rg.getValues().map(function (row) {
          return row.map(fmt);
        });
      }
      return cache[name];
    },
    formulas: function (name) {
      var rg = range(name);
      return rg ? rg.getFormulas() : null;
    },
    write: function (name, r, c, v) {
      if (v === null || v === undefined) v = '';
      if (typeof v === 'string' && /^[=+@]/.test(v)) v = "'" + v;
      ss.getSheetByName(name).getRange(r, c).setValue(v);
      delete cache[name];
    },
    writeFormula: function (name, r, c, f) {
      ss.getSheetByName(name).getRange(r, c).setFormula(f);
      delete cache[name];
    },
    deleteCells: function (name, r, c, nr, nc) {
      ss.getSheetByName(name).getRange(r, c, nr, nc).deleteCells(SpreadsheetApp.Dimension.ROWS);
      delete cache[name];
    },
  };
}

/* ===== 품목기록 탭 (가격표·영수증 품목. 앱 전용, 아래에 덧붙이기만) ===== */
var ITEMS_SHEET = '품목기록';
var ITEMS_COLS = ['날짜', '가게', '상품명', '기준 이름', '브랜드', '용량', '단위', '묶음', '수량', '금액', '행사', '실제 개당', '단위가격', '출처', '입력자', '연결', '지출', '종류'];
var ITEM_TAG = 'bi'; // 지출 줄에 붙이는 안 보이는 꼬리표(개발자 메타데이터) 이름

function itemsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(ITEMS_SHEET);
  if (!sh) {
    sh = ss.insertSheet(ITEMS_SHEET);
    sh.getRange(1, 1, 1, ITEMS_COLS.length).setValues([ITEMS_COLS]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
  } else {
    // 예전에 만든 탭: 뒤에 새로 생긴 제목만 덧붙임 (있는 칸은 그대로)
    var head = sh.getRange(1, 1, 1, ITEMS_COLS.length).getValues()[0];
    for (var c = ITEMS_COLS.length - 1; c >= 0 && String(head[c]) !== ITEMS_COLS[c]; c--) {
      if (String(head[c]) === '') sh.getRange(1, c + 1).setValue(ITEMS_COLS[c]).setFontWeight('bold').setBackground('#EEF2FF');
    }
  }
  return sh;
}

/** rows: [{date, store, name, baseName, brand, size, unit, pack, qty, amount, promo, perPack, per, perLabel, source, who, link}] */
function itemsAdd_(rows, locked) {
  rows = (rows || []).slice(0, 200);
  if (!rows.length) return { added: 0 };
  var clean = function (v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') {
      v = v.slice(0, 200);
      if (/^[=+\-@]/.test(v)) v = "'" + v; // 수식으로 들어가지 않게
    }
    return v;
  };
  var vals = rows.map(function (r) {
    return [
      r.date, r.store, r.name, r.baseName, r.brand, r.size, r.unit, r.pack, r.qty, r.amount, r.promo, r.perPack,
      r.per ? r.per + '원/' + String(r.perLabel || '').replace(/당$/, '') : '', r.source, r.who, r.link, r.entry, r.kind,
    ].map(clean);
  });
  var lock = locked ? null : LockService.getScriptLock();
  if (lock) lock.waitLock(20000);
  try {
    var sh = itemsSheet_();
    var start = Math.max(sh.getLastRow(), 1) + 1;
    sh.getRange(start, 1, vals.length, ITEMS_COLS.length).setValues(vals);
  } finally {
    if (lock) lock.releaseLock();
  }
  return { added: vals.length };
}

/* ----- 지출 ↔ 품목 연결 -----
 * 지출 줄에 칸 값은 그대로 두고, 줄에 '안 보이는 꼬리표'(개발자 메타데이터 bi=아이디)를 붙여요.
 * 품목기록 탭의 '연결' 칸에 같은 아이디, '지출' 칸에 '날짜|금액|내용'을 적어서
 * 꼬리표가 없거나 어긋나면 내용으로 다시 찾아요.
 */
function rowTagFind_(sh, row) {
  try {
    var list = sh.getRange(row + ':' + row).getDeveloperMetadata();
    for (var i = 0; i < list.length; i++) if (list[i].getKey() === ITEM_TAG) return list[i].getValue();
  } catch (err) {}
  return '';
}
function rowTagAdd_(sh, row, id) {
  try {
    sh.getRange(row + ':' + row)
      .getDeveloperMetadata()
      .forEach(function (md) {
        if (md.getKey() === ITEM_TAG) md.remove(); // 어긋난 예전 꼬리표는 떼고
      });
    sh.getRange(row + ':' + row).addDeveloperMetadata(ITEM_TAG, id);
    return true;
  } catch (err) {
    return false; // 한도 등으로 못 붙이면 내용으로 찾기만
  }
}
/** 앱이 지출 칸을 아래로 밀거나(+n) 당길 때(-1) 꼬리표도 같이 옮김. 실패해도 지출 쓰기는 계속 */
function rowTagsShift_(sh, from, delta, removeRow) {
  try {
    var list = sh.createDeveloperMetadataFinder().withKey(ITEM_TAG).find();
    list.forEach(function (md) {
      var loc = md.getLocation().getRow();
      if (!loc) return;
      var r = loc.getRow();
      if (removeRow && r === removeRow) return md.remove();
      if (r >= from) md.moveToRow(sh.getRange(r + delta + ':' + (r + delta)));
    });
  } catch (err) {}
}

function itemsAll_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ITEMS_SHEET);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, ITEMS_COLS.length).getValues();
  var tz = SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone();
  return vals.map(function (v, i) {
    var num = function (x) {
      return x === '' || x === null || isNaN(Number(x)) ? null : Number(x);
    };
    return {
      r: i + 2,
      date: v[0] instanceof Date ? Utilities.formatDate(v[0], tz, 'yyyy-MM-dd') : String(v[0]),
      store: String(v[1]),
      name: String(v[2]),
      baseName: String(v[3]),
      brand: String(v[4]),
      size: num(v[5]),
      unit: String(v[6] || '개'),
      pack: num(v[7]) || 1,
      qty: num(v[8]) || 1,
      amount: num(v[9]),
      promo: String(v[10]),
      source: String(v[13]),
      who: String(v[14]),
      link: String(v[15]),
      entry: String(v[16]),
      kind: String(v[17] || ''),
    };
  });
}

/** 이 지출의 품목: 꼬리표 → 없거나 어긋나면 '날짜|금액|내용'이 같은 것 */
function itemsForRow_(ctx, body) {
  var tab = ledgerTabByName(ctx.tabs, body.sheet);
  var key = itemsEntryKey(body.entry || {});
  var id = rowTagFind_(tab.sheet, body.row);
  return { items: itemsPick(itemsAll_(), id, key), tagged: !!id };
}

/** 품목기록 전체 + 지출 줄 꼬리표 위치를 한 번에 (읽기만 → 잠금 없이). 앱이 받아 두고 상세 화면에서 바로 보여 줌 */
function itemsIndex_() {
  var ctx = context_();
  var tags = [];
  try {
    SpreadsheetApp.getActiveSpreadsheet()
      .createDeveloperMetadataFinder()
      .withKey(ITEM_TAG)
      .find()
      .forEach(function (md) {
        var loc = md.getLocation().getRow();
        if (loc) tags.push({ sheet: loc.getSheet().getName(), row: loc.getRow(), id: md.getValue() });
      });
  } catch (err) {}
  var items = itemsAll_();
  return { items: items, tags: tags, main: ctx.tabs[0] ? ctx.tabs[0].name : '', kinds: kindsAll_(), unkinded: items.filter(function (it) { return !it.kind; }).length };
}

function itemsAction_(body) {
  if (body.action === 'items.index') return itemsIndex_();
  if (body.action === 'items.kinds') return { kinds: kindsAll_() };
  if (body.action === 'items.classify') return { kinds: kindsClassify_(body.names || []) };
  if (body.action === 'items.backfill') return itemsBackfill_();
  if (body.action === 'items.forRow') return itemsForRow_(context_(), body); // 읽기만 → 저장 중이어도 기다리지 않음
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var ctx = context_();
    switch (body.action) {
      case 'items.forRow':
        return itemsForRow_(ctx, body);
      case 'items.attach': {
        // 지출 줄이 그대로인지 확인 → 꼬리표(없으면 새로) → 품목기록 탭에 덧붙이기
        var tab = ledgerTabByName(ctx.tabs, body.sheet);
        ledgerCheck(tab.adapter, body.row, body.expect);
        var key = itemsEntryKey(body.entry || {});
        var id = rowTagFind_(tab.sheet, body.row);
        if (id) {
          var prev = itemsAll_().filter(function (it) {
            return it.link === id;
          });
          if (prev.length && !itemsKeyClose(prev[0].entry, key)) id = ''; // 어긋난 꼬리표는 쓰지 않음
        }
        if (!id) {
          id = 'i' + Utilities.getUuid().replace(/-/g, '').slice(0, 7);
          rowTagAdd_(tab.sheet, body.row, id);
        }
        itemsAdd_(
          kindsKeep_(body.rows || []).map(function (r) {
            r.link = id;
            r.entry = key;
            return r;
          }),
          true,
        );
        return itemsForRow_(ctx, body);
      }
      case 'items.update':
      case 'items.delete': {
        var sh = itemsSheet_();
        var cur = itemsAll_().filter(function (it) {
          return it.r === body.r;
        })[0];
        var ex = body.expect || {};
        if (!cur || cur.name !== ex.name || String(cur.amount) !== String(ex.amount)) throw new Error('그 사이 품목기록이 바뀌었어요. 새로고침 후 다시 해 주세요.');
        if (body.action === 'items.delete') sh.deleteRow(body.r);
        else {
          var f = body.fields || {};
          var clean = function (v) {
            v = v === null || v === undefined ? '' : v;
            return typeof v === 'string' && /^[=+\-@]/.test(v) ? "'" + v.slice(0, 200) : typeof v === 'string' ? v.slice(0, 200) : v;
          };
          sh.getRange(body.r, 3, 1, 3).setValues([[clean(f.name), clean(f.baseName || f.name), clean(f.brand)]]);
          sh.getRange(body.r, 6, 1, 5).setValues([[clean(f.size), clean(f.unit), clean(f.pack || 1), clean(f.qty || 1), clean(f.amount)]]);
          if (f.kind !== undefined) {
            var kk = kindsKeep_([f]);
            sh.getRange(body.r, 18).setValue(clean(kk[0].kind));
          }
        }
        return itemsForRow_(ctx, body);
      }
      default:
        throw codeError_('UNKNOWN_ACTION', '알 수 없는 요청이에요');
    }
  } finally {
    lock.releaseLock();
  }
}

/* ===== 품목종류 탭 (비교 기준: 묶음 | 종류 | 비교 단위 | 비슷한 이름) =====
 * 처음 쓸 때 기본 목록으로 채우고, 그 뒤로는 두 분이 시트에서 고친 걸 그대로 따름.
 * 앱은 맨 아래에 새 종류를 덧붙이기만 하고, 있는 줄은 고치지 않아요.
 */
var KIND_SHEET = '품목종류';
var KIND_COLS = ['묶음', '종류', '비교 단위', '비슷한 이름'];
function kindsSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(KIND_SHEET);
  if (sh) return sh;
  var lock = LockService.getScriptLock();
  var mine = !lock.hasLock(); // 이미 잠금 안(품목 기록하기 등)에서 불렸으면 다시 잠그지 않음
  if (mine) lock.waitLock(20000);
  try {
    sh = ss.getSheetByName(KIND_SHEET);
    if (sh) return sh;
    sh = ss.insertSheet(KIND_SHEET);
    var seed = kindSeed();
    sh.getRange(1, 1, 1, KIND_COLS.length).setValues([KIND_COLS]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.getRange(2, 1, seed.length, KIND_COLS.length).setValues(
      seed.map(function (k) {
        return [k.group, k.name, k.unit, k.alias.join(', ')];
      }),
    );
    sh.setFrozenRows(1);
    sh.getRange(1, 6).setValue('가격 비교 기준이에요. 고치거나 지우거나 더해도 돼요. 이름을 바꾸면 예전 이름을 "비슷한 이름"에 남겨 두세요. 비교 단위: 100ml, 100g, 개, 롤, 매, 구, m, 송이').setFontColor('#8A94A3');
    return sh;
  } finally {
    if (mine) lock.releaseLock();
  }
}
/** 탭이 아직 없으면 기본 목록 (읽기만 할 때는 탭을 만들지 않음 → 품목을 처음 기록할 때 만들어짐) */
function kindsAll_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(KIND_SHEET);
  if (!sh) return kindSeed();
  if (sh.getLastRow() < 2) return [];
  return sh
    .getRange(2, 1, sh.getLastRow() - 1, KIND_COLS.length)
    .getValues()
    .map(function (v) {
      var unit = String(v[2]).trim();
      return { group: String(v[0]).trim(), name: String(v[1]).trim(), unit: KIND_UNITS.indexOf(unit) >= 0 ? unit : '개', alias: kindAliasList(v[3]) };
    })
    .filter(function (k) {
      return k.name;
    });
}
/** 새 종류를 맨 아래에 덧붙이기 (이미 있으면 건너뜀) */
function kindsAppend_(list, kinds) {
  var add = [];
  list.forEach(function (k) {
    if (!k.kind || kindResolve(k.kind, kinds.concat(add))) return;
    add.push({ group: '새 종류', name: String(k.kind).slice(0, 40), unit: KIND_UNITS.indexOf(k.kindUnit) >= 0 ? k.kindUnit : '개', alias: [] });
  });
  if (!add.length) return add;
  var sh = kindsSheet_();
  sh.getRange(sh.getLastRow() + 1, 1, add.length, KIND_COLS.length).setValues(
    add.map(function (k) {
      return [k.group, /^[=+\-@]/.test(k.name) ? "'" + k.name : k.name, k.unit, ''];
    }),
  );
  return add;
}
/** 저장할 품목의 종류를 목록 이름으로 맞추고, 새 종류는 탭에 덧붙임 */
function kindsKeep_(rows) {
  kindsSheet_(); // 처음 기록할 때 탭을 만들어 두 분이 보고 고칠 수 있게
  var kinds = kindsAll_();
  var fixed = rows.map(function (r) {
    if (!r.kind) return r;
    var k = kindResolve(r.kind, kinds);
    r.kind = k ? k.name : String(r.kind).trim().slice(0, 40);
    if (!k) r.kindNew = true;
    return r;
  });
  kindsAppend_(
    fixed.filter(function (r) {
      return r.kindNew;
    }),
    kinds,
  );
  return fixed;
}
/** 이름만으로 종류 붙이기: 목록에서 먼저 찾고, 못 찾은 것만 Claude에 (글자만, 사진 없이). Claude가 없으면 찾은 것만 */
function kindsClassify_(names, kinds, items) {
  names = (names || []).slice(0, 200).map(function (n) {
    return String(n || '').slice(0, 100);
  });
  kinds = kinds || kindsAll_();
  var out = names.map(function (n) {
    var k = kindGuess(n, kinds);
    return k ? { kind: k.name, kindNew: false, kindUnit: k.unit } : { kind: '', kindNew: false, kindUnit: '' };
  });
  var todo = [];
  out.forEach(function (o, i) {
    if (!o.kind && names[i]) todo.push(i);
  });
  var key = PropertiesService.getScriptProperties().getProperty(OCR_KEYS.claude);
  if (!todo.length || !key) return out;
  var ask = todo.map(function (i) {
    return names[i];
  });
  try {
    var res = UrlFetchApp.fetch(CLAUDE_API + '/messages', claudeTextRequest_(key, classifyPrompt(ask, kindsForPrompt(kinds, items || itemsAll_())), classifySchema()));
    var r = claudeReadResponse_(CLAUDE_READER, res, 0, classifyParse);
    if (r.ok)
      r.value.kinds.forEach(function (k) {
        var i = todo[k.i];
        if (i === undefined || !k.kind) return;
        out[i] = kindApply(k, kinds);
      });
  } catch (err) {}
  return out;
}
/** 예전에 쌓인 품목 중 종류가 빈 것에 한 번에 종류 붙이기 (품목기록 '종류' 칸만 채움) */
function itemsBackfill_() {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = itemsAll_();
    var todo = all
      .filter(function (it) {
        return !it.kind && it.name;
      })
      .slice(0, 100);
    if (!todo.length) return { filled: 0, left: 0 };
    var kinds = kindsAll_();
    var got = kindsClassify_(
      todo.map(function (it) {
        return it.name;
      }),
      kinds,
      all,
    );
    var rows = todo.map(function (it, i) {
      return { r: it.r, kind: got[i].kind, kindNew: got[i].kindNew, kindUnit: got[i].kindUnit };
    });
    kindsAppend_(
      rows.filter(function (x) {
        return x.kind && x.kindNew;
      }),
      kinds,
    );
    var sh = itemsSheet_();
    var filled = 0;
    rows.forEach(function (x) {
      if (!x.kind) return;
      sh.getRange(x.r, 18).setValue(x.kind);
      filled++;
    });
    return { filled: filled, left: all.filter(function (it) { return !it.kind; }).length - filled };
  } finally {
    lock.releaseLock();
  }
}

/* ===== 자산기록 탭 (총자금 추이) ===== */
function snapshotSheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName('자산기록');
  if (!sh) {
    sh = ss.insertSheet('자산기록');
    sh.getRange(1, 1, 1, 4).setValues([['월', '총자금', '총대출', '기록일']]).setFontWeight('bold').setBackground('#EEF2FF');
    sh.setFrozenRows(1);
    sh.getRange(1, 6).setValue('가계부 앱이 달마다 자금현황의 총자금을 자동으로 적어요 (추이 그래프용). 직접 고치거나 지난 달을 추가해도 돼요.').setFontColor('#8A94A3');
  }
  return sh;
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
    var st = ledgerSettingsFromRows(rows || ledgerParse(ctx.adapter.read()));
    st.deductions = ledgerPlanDeductions(workbook_().grid(ctx.name));
    writeSettings_(sh, st);
  }
  return sh;
}

function readSettings_(sh, ctx) {
  var st = { categories: [], payers: [], methods: [], deductions: [], budgets: [] };
  // 정산 차감 항목(H~J열)이 아직 없으면 지출내역 탭의 [예상지출] 표에서 만들어 둠
  if (ctx && String(sh.getRange(1, 8).getValue()).trim() !== '사람') {
    sh.getRange(1, 8).setValue('사람'); // 표시를 먼저 해서 아래 읽기에서 다시 들어오지 않게
    var cur = readSettings_(sh, null);
    cur.deductions = ledgerPlanDeductions(workbook_().grid(ctx.name));
    writeSettings_(sh, cur);
  }
  var last = sh.getLastRow();
  if (last < 2) return st;
  var vals = sh.getRange(2, 1, last - 1, 14).getDisplayValues();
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
    var dPerson = String(r[7]).trim();
    var dItem = String(r[8]).trim();
    var dAmount = ledgerNum(r[9]);
    if (dPerson && dItem && dAmount !== null) st.deductions.push({ person: dPerson, item: dItem, amount: dAmount });
    var bMajor = String(r[11]).trim();
    var bMinor = String(r[12]).trim();
    var bAmount = ledgerNum(r[13]);
    if (bMajor && bAmount !== null) st.budgets.push({ major: bMajor, minor: bMinor, amount: bAmount });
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
  var ded = st.deductions || [];
  var bud = st.budgets || [];
  var n = Math.max(pairs.length, st.payers.length, st.methods.length, ded.length, bud.length, 1);
  var out = [];
  for (var i = 0; i < n; i++) {
    out.push([
      pairs[i] ? pairs[i][0] : '',
      pairs[i] ? pairs[i][1] : '',
      '',
      st.payers[i] || '',
      '',
      st.methods[i] || '',
      '',
      ded[i] ? ded[i].person : '',
      ded[i] ? ded[i].item : '',
      ded[i] ? ded[i].amount : '',
      '',
      bud[i] ? bud[i].major : '',
      bud[i] ? bud[i].minor : '',
      bud[i] ? bud[i].amount : '',
    ]);
  }
  var maxRows = Math.max(sh.getMaxRows(), n + 1);
  if (sh.getMaxRows() < n + 1) sh.insertRowsAfter(sh.getMaxRows(), n + 1 - sh.getMaxRows());
  sh.getRange(2, 1, maxRows - 1, 14).clearContent();
  sh.getRange(1, 1, 1, 14)
    .setValues([['대분류', '소분류', '', '결제자', '', '결제수단', '', '사람', '정산 차감 항목', '금액', '', '예산 대분류', '예산 소분류', '월 예산']])
    .setFontWeight('bold')
    .setBackground('#EEF2FF');
  [3, 5, 7, 11].forEach(function (c) {
    sh.getRange(1, c).setBackground(null);
  });
  sh.getRange(2, 1, n, 14).setValues(out);
  sh.setFrozenRows(1);
  sh.getRange(1, 16).setValue('가계부 앱이 쓰는 목록이에요. 직접 고쳐도 되고, 위에서부터 순서대로 앱에 보여요. 정산 차감 항목 = 월말 정산 때 급여에서 빼는 용돈·저축. 예산 소분류를 비우면 대분류 전체 예산이에요.').setFontColor('#8A94A3');
  sh.getRange(1, 8, 1, 1).setFontWeight('bold');
}

function findHeader_(sh) {
  var lastRow = Math.min(10, sh.getLastRow());
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 8) return null;
  var vals = sh.getRange(1, 1, lastRow, lastCol).getValues(); // 제목 글자만 보면 돼서 표시값보다 빠른 원래 값으로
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

var HDR_CACHE_ = 'ledger_hdr_v1';

/** 기억해 둔 제목 줄이 아직 그 자리에 있는지 (8칸만 읽음) */
function headerStillThere_(sh, hdr) {
  var row = sh.getRange(hdr.row, hdr.col, 1, 8).getValues()[0];
  return LEDGER_FIELDS.every(function (name) {
    return String(row[hdr.cols[name] - hdr.col]).trim() === name;
  });
}

function context_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var name = sheetName_();
  if (name && !ss.getSheetByName(name)) throw new Error("스크립트 속성 SHEET_NAME에 적힌 '" + name + "' 탭이 없어요");
  var sheets = name ? [ss.getSheetByName(name)] : ss.getSheets();
  // 탭마다 제목 줄을 찾는 게 느려서(탭 10개면 4초+), 찾은 위치를 6시간 기억.
  // 탭 이름·순서가 같으면 기억한 지출 탭의 제목 줄 8칸만 확인하고, 다르면 처음부터 다시 찾음
  var cache = CacheService.getScriptCache();
  var sig = sheets
    .map(function (sh) {
      return sh ? sh.getName() : '';
    })
    .join('\u0001');
  var known = null;
  try {
    known = JSON.parse(cache.get(HDR_CACHE_) || 'null');
  } catch (err) {}
  if (!known || known.sig !== sig) known = null;
  var found = {};
  var tabs = [];
  sheets.forEach(function (sh) {
    if (!sh) return;
    var hdr = known ? known.hdr[sh.getName()] || null : findHeader_(sh);
    if (known && hdr && !headerStillThere_(sh, hdr)) hdr = findHeader_(sh);
    found[sh.getName()] = hdr;
    if (!hdr) return;
    var m = sh.getName().match(/(20\d{2})/);
    var year = m ? Number(m[1]) : null;
    tabs.push({ name: sh.getName(), year: year, sheet: sh, hdr: hdr, adapter: adapter_(ss, sh, hdr, year) });
  });
  if (!known || JSON.stringify(known.hdr) !== JSON.stringify(found)) cache.put(HDR_CACHE_, JSON.stringify({ sig: sig, hdr: found }), 21600);
  if (!tabs.length) throw new Error("시트에서 '월 | 대분류 | 소분류 | 내용 | 금액 | 결제일자 | 결제자 | 결제수단' 제목 줄을 찾지 못했어요");
  tabs = ledgerSortTabs(tabs);
  var main = tabs[0];
  return { tabs: tabs, sheet: main.sheet, name: main.name, adapter: main.adapter };
}

/** 새 연도 지출 탭: 가장 최근 탭을 통째로 복사 → 내역(지출 표·상품권 표)만 비우고 → 1월 고정 항목 넣기 */
function newYearTab_(ctx, year) {
  year = Number(year);
  if (!(year > 2000)) throw new Error('연도가 올바르지 않아요');
  ctx.tabs.forEach(function (t) {
    if (ledgerTabYear(t) === year) throw new Error("'" + t.name + "' 탭에 이미 " + year + '년 지출이 있어요');
  });
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var src = ctx.tabs[0];
  var name = year + ' 지출내역';
  if (ss.getSheetByName(name)) throw new Error("'" + name + "' 탭이 이미 있어요");
  var sh = src.sheet.copyTo(ss).setName(name);
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(src.sheet.getIndex()); // 원본 탭 바로 왼쪽 (최신 연도가 앞에)
  // 지출 표 내역 비우기
  var hdr = findHeader_(sh);
  var last = sh.getLastRow();
  if (last > hdr.row) {
    var rg = sh.getRange(hdr.row + 1, hdr.col, last - hdr.row, 8);
    rg.clearContent();
    rg.setBackground(null);
  }
  // 상품권 표(A~H) 내역 비우기
  var t = ledgerTable(workbook_(), 'voucher', { ledger: name });
  if (t && t.rows.length) sh.getRange(t.h.r + 1, t.h.c, t.last - t.h.r, t.spec.headers.length).clearContent();
  SpreadsheetApp.flush();
  var tab = { name: name, year: year, sheet: sh, hdr: hdr, adapter: adapter_(ss, sh, hdr, year) };
  return ledgerSeedYear(tab, ctx.tabs.concat([tab]));
}

function adapter_(ss, sh, hdr, year) {
  var tz = ss.getSpreadsheetTimeZone();
  var C = hdr.col;
  var W = 8;
  var memoVals = null;
  var toDate = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    var m = String(v).match(/(\d{4})\D+(\d{1,2})\D+(\d{1,2})/);
    if (!m) return '';
    return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  };
  return {
    year: year || null,
    firstRow: function () {
      return hdr.row + 1;
    },
    memo: false,
    read: function () {
      var first = hdr.row + 1;
      var vals = this.memo ? memoVals : null;
      if (!vals) {
        var n = sh.getLastRow() - hdr.row;
        vals = n > 0 ? sh.getRange(first, C, n, W).getValues() : [];
        if (this.memo) memoVals = vals;
      }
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
      rowTagsShift_(sh, before, count);
    },
    deleteRow: function (row) {
      sh.getRange(row, C, 1, W).deleteCells(SpreadsheetApp.Dimension.ROWS);
      rowTagsShift_(sh, row + 1, -1, row);
    },
    copyFormat: function (from, to, count) {
      sh.getRange(from, C, count, W).copyTo(sh.getRange(to, C, count, W), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    },
    writeRow: function (row, fields) {
      var clean = function (name) {
        var v = fields[name];
        if (v === null || v === undefined) v = '';
        if (typeof v === 'string' && /^[=+\-@]/.test(v) && name !== '결제자') v = "'" + v;
        return v;
      };
      var names = Object.keys(fields);
      // 8칸을 다 쓰고 칸이 나란히 붙어 있으면 한 번에 (칸마다 쓰면 느림)
      var cols = LEDGER_FIELDS.map(function (n) {
        return hdr.cols[n];
      });
      var together = names.length === LEDGER_FIELDS.length && cols.every(function (c, i) {
        return c === C + i;
      });
      if (together) {
        sh.getRange(row, C, 1, W).setValues([LEDGER_FIELDS.map(clean)]);
        return;
      }
      names.forEach(function (name) {
        sh.getRange(row, hdr.cols[name]).setValue(clean(name));
      });
    },
  };
}


/* ===== 영수증 인식 =====
 * 기본: Claude (스크립트 속성 'ANTHROPIC_KEY'). 키가 없거나 막히면(크레딧 소진 등) OpenRouter 무료 모델('OPENROUTER_KEY')로.
 * 키는 스크립트 속성에만 저장하고 앱에는 돌려주지 않아요.
 * 'OCR_MODELS'에 쉼표로 무료 모델 이름을 적으면 그 모델을 먼저 써요. 'OCR_DAILY_LIMIT'로 하루 횟수 제한(기본 30).
 */
var OCR_API = 'https://openrouter.ai/api/v1';
var CLAUDE_API = 'https://api.anthropic.com/v1';
var CLAUDE_VERSION = '2026-10-21';
var CLAUDE_READER = 'claude-haiku-5-5'; // 빠르고 싼 기본 읽기
var OCR_KEYS = { claude: 'ANTHROPIC_KEY', openrouter: 'OPENROUTER_KEY' };

function ocrStatus_() {
  var props = PropertiesService.getScriptProperties();
  var st = { hasKey: false, claude: !!props.getProperty(OCR_KEYS.claude), openrouter: !!props.getProperty(OCR_KEYS.openrouter), models: [], usedToday: ocrUsedToday_(), dailyLimit: ocrDailyLimit_() };
  st.hasKey = st.claude || st.openrouter;
  if (st.claude) st.models.push(CLAUDE_READER);
  if (st.openrouter) {
    try {
      st.models = st.models.concat(ocrModels_().slice(0, st.claude ? 2 : 4));
    } catch (err) {
      st.error = String(err.message || err);
    }
  }
  return st;
}

function ocrAction_(body) {
  var props = PropertiesService.getScriptProperties();
  switch (body.action) {
    case 'ocr.status':
      return ocrStatus_();
    case 'ocr.setKey':
      var provider = body.provider === 'claude' ? 'claude' : 'openrouter';
      var key = String(body.key || '').trim();
      if (!key) {
        props.deleteProperty(OCR_KEYS[provider]);
        return ocrStatus_();
      }
      if (provider === 'claude') {
        if (!/^sk-ant-[\w-]{10,}$/.test(key)) throw codeError_('OCR_BAD_KEY', "Claude API 키는 'sk-ant-'로 시작해요. 다시 복사해 주세요.");
        var c = UrlFetchApp.fetch(CLAUDE_API + '/models', { headers: { 'x-api-key': key, 'anthropic-version': CLAUDE_VERSION }, muteHttpExceptions: true });
        if (c.getResponseCode() === 401 || c.getResponseCode() === 403) throw codeError_('OCR_BAD_KEY', 'Claude가 이 키를 받지 않아요. 키를 다시 확인해 주세요.');
      } else {
        if (!/^sk-or-[\w-]{10,}$/.test(key)) throw codeError_('OCR_BAD_KEY', "OpenRouter 키는 'sk-or-'로 시작해요. 다시 복사해 주세요.");
        var o = UrlFetchApp.fetch(OCR_API + '/key', { headers: { Authorization: 'Bearer ' + key }, muteHttpExceptions: true });
        if (o.getResponseCode() === 401 || o.getResponseCode() === 403) throw codeError_('OCR_BAD_KEY', 'OpenRouter가 이 키를 받지 않아요. 키를 다시 확인해 주세요.');
      }
      props.setProperty(OCR_KEYS[provider], key);
      return ocrStatus_();
    case 'ocr.receipt':
      return ocrReceipt_(props.getProperty(OCR_KEYS.claude), props.getProperty(OCR_KEYS.openrouter), body.image, body.hints || {});
    case 'ocr.items':
      return ocrItems_(props.getProperty(OCR_KEYS.claude), props.getProperty(OCR_KEYS.openrouter), body.image);
    case 'ocr.priceTag':
      return ocrPriceTag_(props.getProperty(OCR_KEYS.claude), props.getProperty(OCR_KEYS.openrouter), body.image, body.hints || {});
    default:
      throw codeError_('UNKNOWN_ACTION', '알 수 없는 요청이에요');
  }
}

/* 하루 사용 횟수 (PIN이 새도 크레딧이 새지 않게) */
function ocrDailyLimit_() {
  var n = Number(PropertiesService.getScriptProperties().getProperty('OCR_DAILY_LIMIT'));
  return n > 0 ? n : 30;
}
function ocrToday_() {
  return Utilities.formatDate(new Date(), SpreadsheetApp.getActiveSpreadsheet().getSpreadsheetTimeZone(), 'yyyy-MM-dd');
}
function ocrUsedToday_() {
  var v = String(PropertiesService.getScriptProperties().getProperty('OCR_USED') || '').split(':');
  return v[0] === ocrToday_() ? Number(v[1]) || 0 : 0;
}
function ocrCount_() {
  var used = ocrUsedToday_();
  if (used >= ocrDailyLimit_()) throw codeError_('OCR_LIMIT', '오늘 영수증 인식을 ' + used + '번 써서 더는 못 써요. 내일 다시 쓰거나 직접 입력해 주세요.');
  PropertiesService.getScriptProperties().setProperty('OCR_USED', ocrToday_() + ':' + (used + 1));
}

function ocrModels_() {
  var fixed = String(PropertiesService.getScriptProperties().getProperty('OCR_MODELS') || '')
    .split(',')
    .map(function (x) {
      return x.trim();
    })
    .filter(Boolean);
  var cache = CacheService.getScriptCache();
  var cached = cache.get('ocr_models4');
  var list;
  if (cached) list = JSON.parse(cached);
  else {
    var res = UrlFetchApp.fetch(OCR_API + '/models', { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('무료 모델 목록을 받지 못했어요 (' + res.getResponseCode() + ')');
    list = ocrPickModels(JSON.parse(res.getContentText()).data || []);
    cache.put('ocr_models4', JSON.stringify(list), 21600);
  }
  var bad = JSON.parse(cache.get('ocr_bad') || '{}');
  var stats = JSON.parse(PropertiesService.getScriptProperties().getProperty('OCR_STATS') || '{}');
  return fixed.concat(
    ocrRankModels(
      list.filter(function (m) {
        return fixed.indexOf(m) < 0 && !(bad[m] > Date.now());
      }),
      stats,
    ),
  );
}

/** 계속 안 되는 무료 모델은 6시간 동안 건너뛰기 */
function ocrMarkBad_(results) {
  var cache = CacheService.getScriptCache();
  var bad = JSON.parse(cache.get('ocr_bad') || '{}');
  var changed = false;
  var now = Date.now();
  Object.keys(bad).forEach(function (m) {
    if (bad[m] < now) delete bad[m];
  });
  results.forEach(function (r) {
    if (r.ok || r.provider === 'claude') return;
    var busy = r.code === 429 || /rate.?limit/i.test(r.error || '');
    if (r.code === 404 || r.code === 402 || busy) {
      bad[r.model] = now + (busy ? 15 : 360) * 60000; // 붐비면 15분, 없거나 돈 받는 모델이면 6시간
      changed = true;
    }
  });
  if (changed) cache.put('ocr_bad', JSON.stringify(bad), 21600);
  // 모델별 성공/실패 기록 → 다음부터 잘 되는 모델을 먼저
  var props = PropertiesService.getScriptProperties();
  var stats = ocrAddStats(JSON.parse(props.getProperty('OCR_STATS') || '{}'), results);
  props.setProperty('OCR_STATS', JSON.stringify(stats).slice(0, 8000));
}

/* --- 요청 만들기 --- */
function ocrRequest_(key, model, prompt, image) {
  return {
    url: OCR_API + '/chat/completions',
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + key },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      model: model,
      temperature: 0,
      max_tokens: 6000,
      reasoning: { effort: 'low' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + image } },
          ],
        },
      ],
    }),
  };
}

/** 글자만 보내는 Claude 요청 (종류 붙이기) */
function claudeTextRequest_(key, prompt, schema) {
  return {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': CLAUDE_VERSION },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      model: CLAUDE_READER,
      max_tokens: 4000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: schema } },
      messages: [{ role: 'user', content: prompt }],
    }),
  };
}

function claudeRequest_(key, model, prompt, image, schema, effort) {
  return {
    url: CLAUDE_API + '/messages',
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': key, 'anthropic-version': CLAUDE_VERSION },
    muteHttpExceptions: true,
    payload: JSON.stringify({
      model: model,
      max_tokens: 8000,
      output_config: { effort: effort, format: { type: 'json_schema', schema: schema } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } },
            { type: 'text', text: prompt },
          ],
        },
      ],
    }),
  };
}

/* --- 응답 읽기 --- */
function ocrJson_(res) {
  try {
    return JSON.parse(res.getContentText());
  } catch (err) {
    return null;
  }
}

/** OpenRouter 오류를 알기 쉬운 말로 (원문도 같이) */
function ocrFreeError_(code, json) {
  var e = (json && json.error) || {};
  var raw = String(e.message || '') + (e.metadata && e.metadata.raw ? ' / ' + String(e.metadata.raw).slice(0, 160) : '');
  var why =
    /data policy|privacy|publication|training/i.test(raw)
      ? 'OpenRouter 설정 → Privacy에서 무료 모델 허용을 켜 주세요'
      : code === 401
        ? '키가 맞지 않아요'
        : code === 429 || /rate.?limit/i.test(raw)
          ? '지금 이 무료 모델이 붐벼요 (다른 모델로 시도해요)'
          : code === 402 || /credit|key limit|insufficient/i.test(raw)
            ? '이 모델은 요금을 받는 모델이라 막혔어요 (돈은 안 나갔어요, 다음부터 건너뛰어요)'
            : code === 404
              ? '이 모델은 지금 쓸 수 없어요'
              : code >= 500
                ? '모델 서버 오류'
                : '';
  return (why ? why + ' · ' : '') + (raw || 'HTTP ' + code);
}

function ocrReadResponse_(model, res, ms, parse) {
  var r = { model: model, ok: false, ms: ms };
  var code = res.getResponseCode();
  var json = ocrJson_(res);
  if (code !== 200 || !json || json.error) {
    r.error = ocrFreeError_(code, json);
    r.code = (json && json.error && json.error.code) || code;
    return r;
  }
  var msg = json.choices && json.choices[0] && json.choices[0].message;
  var content = msg && msg.content;
  if (Array.isArray(content))
    content = content
      .map(function (c) {
        return c.text || '';
      })
      .join('');
  // 생각하는 모델은 답을 reasoning 쪽에만 남기기도 해요
  if (!content || String(content).indexOf('{') < 0) content = String(content || '') + '\n' + String((msg && msg.reasoning) || '');
  try {
    r.value = (parse || ocrParse)(content);
    r.ok = true;
  } catch (err) {
    var fin = json.choices && json.choices[0] && json.choices[0].finish_reason;
    r.error = '결과를 읽지 못했어요' + (fin ? ' (' + fin + ')' : '') + ': ' + String(content || '(빈 답)').replace(/\s+/g, ' ').slice(0, 120);
  }
  return r;
}

function claudeReadResponse_(model, res, ms, parse) {
  var r = { model: model, ok: false, ms: ms, provider: 'claude' };
  var code = res.getResponseCode();
  var json = ocrJson_(res);
  if (code !== 200 || !json || json.type === 'error') {
    var e = (json && json.error) || {};
    r.error =
      code === 401 || code === 403
        ? 'Claude 키가 맞지 않아요'
        : code === 402 || /credit|billing/i.test(e.message || '')
          ? 'Claude 크레딧이 없어요'
          : code === 429
            ? 'Claude 사용 한도에 걸렸어요'
            : code === 529 || code >= 500
              ? 'Claude 서버가 붐벼요'
              : e.message || 'HTTP ' + code;
    return r;
  }
  if (json.stop_reason === 'refusal' || json.stop_reason === 'max_tokens') {
    r.error = json.stop_reason === 'refusal' ? 'Claude가 이 사진을 읽지 않았어요' : '결과가 너무 길어요';
    return r;
  }
  var text = (json.content || [])
    .filter(function (b) {
      return b.type === 'text';
    })
    .map(function (b) {
      return b.text;
    })
    .join('');
  try {
    r.value = (parse || ocrParse)(text);
    r.ok = true;
  } catch (err) {
    r.error = '결과를 읽지 못했어요';
  }
  return r;
}

function ocrOk_(results) {
  return results.filter(function (r) {
    return r.ok;
  }).length;
}


/**
 * 1) Claude Haiku + 무료 모델 하나를 동시에 → 2) 엇갈리거나 하나뿐이면 Claude Opus가 한 번 더 읽어 판정
 * Claude가 안 되면(키 없음·크레딧 소진·한도) 무료 모델 두 개로 교차 확인
 */
function ocrReceipt_(claudeKey, freeKey, image, hints) {
  var out = ocrRun_(claudeKey, freeKey, image, {
    prompt: ocrPrompt(hints),
    schema: ocrSchema(hints),
    parse: ocrParse,
    usable: function (results) {
      return ocrMerge(results, hints).total !== null; // 금액을 못 읽었으면 무료 모델에게도 물어봄
    },
    unusableMsg: 'Claude가 금액을 읽지 못했어요',
  });
  return { merged: ocrMerge(out.results, hints), results: out.results, engine: out.engine };
}

/** 가격표: 상품·용량·가격·행사를 읽고 단가 계산 (시트는 건드리지 않음) */
function ocrItems_(claudeKey, freeKey, image) {
  var kinds = kindsAll_();
  var out = ocrRun_(claudeKey, freeKey, image, {
    prompt: itemsPrompt(kindsForPrompt(kinds, itemsAll_())),
    schema: itemsSchema(),
    parse: itemsParse,
    need: 1,
    noCount: true, // 품목 읽기는 하루 횟수에 넣지 않음
    usable: function (results) {
      return results.some(function (r) {
        return r.ok && r.value && r.value.items.length;
      });
    },
    unusableMsg: 'Claude가 품목을 찾지 못했어요',
  });
  var best = out.results.filter(function (r) {
    return r.ok && r.value && r.value.items.length;
  })[0];
  var items = best
    ? best.value.items.map(function (it) {
        var k = kindApply(it, kinds); // AI가 붙인 종류를 목록 이름으로 맞춤
        it.kind = k.kind;
        it.kindNew = k.kindNew;
        it.kindUnit = k.kindUnit;
        return it;
      })
    : [];
  return { items: items, results: out.results, engine: out.engine };
}

function ocrPriceTag_(claudeKey, freeKey, image, hints) {
  var kinds = kindsAll_();
  var out = ocrRun_(claudeKey, freeKey, image, {
    prompt: tagPrompt(hints, kindsForPrompt(kinds, itemsAll_())),
    schema: tagSchema(),
    parse: tagParse,
    need: 1, // 가격표는 글자가 크고 단순해서 하나만 읽어도 충분 (무료는 두 개 동시에 보내 먼저 성공한 쪽)
    usable: function (results) {
      return !!tagMerge(results);
    },
    unusableMsg: 'Claude가 가격을 읽지 못했어요',
  });
  var merged = tagMerge(out.results);
  if (merged) {
    var tk = kindApply(merged, kinds);
    merged.kind = tk.kind;
    merged.kindNew = tk.kindNew;
    merged.kindUnit = tk.kindUnit;
  }
  return { merged: merged, unit: tagUnit(merged), results: out.results, engine: out.engine };
}

/**
 * 사진 한 장을 AI로 읽기 (영수증·가격표 공통)
 * Claude가 있으면 Haiku + 무료 하나 → 애매하면 Opus 판정. 없거나 안 되면 무료 모델 두 개가 맞을 때까지.
 */
function ocrRun_(claudeKey, freeKey, image, spec) {
  if (!claudeKey && !freeKey) throw codeError_('OCR_NO_KEY', '사진 인식을 쓰려면 Claude나 OpenRouter 키를 먼저 등록해 주세요');
  image = String(image || '');
  if (!image || image.length > 6000000) throw codeError_('OCR_BAD_IMAGE', '사진이 없거나 너무 커요');
  if (!spec.noCount) ocrCount_();
  var prompt = spec.prompt;
  var free = [];
  if (freeKey) {
    try {
      free = ocrModels_();
    } catch (err) {
      free = [];
    }
  }
  var results = [];
  var next = 0;
  var need0 = spec.need || 2; // 성공이 몇 개 모이면 끝낼지
  var run = function (reqs) {
    var t0 = Date.now();
    var responses = UrlFetchApp.fetchAll(
      reqs.map(function (q) {
        return q.req;
      }),
    );
    var ms = Date.now() - t0;
    responses.forEach(function (res, i) {
      results.push(reqs[i].read(reqs[i].model, res, ms, spec.parse));
    });
  };
  var freeReq = function (m) {
    return { model: m, req: ocrRequest_(freeKey, m, prompt, image), read: ocrReadResponse_ };
  };
  var claudeReq = function (m, effort) {
    return { model: m, req: claudeRequest_(claudeKey, m, prompt, image, spec.schema, effort), read: claudeReadResponse_ };
  };

  if (claudeKey) {
    // Claude 하나만 → 느린 무료 모델을 같이 기다리지 않음. 실패하거나 핵심 칸을 못 읽었을 때만 무료 모델로
    run([claudeReq(CLAUDE_READER, 'low')]);
    if (results[0].ok && (!spec.usable || spec.usable(results))) return { results: results, engine: 'claude' };
    if (results[0].ok) {
      results[0].ok = false;
      results[0].error = spec.unusableMsg || 'Claude가 핵심 내용을 읽지 못했어요';
    }
  }
  // 무료 모델로 (Claude가 없거나 실패한 경우). 두 개가 성공할 때까지 최대 세 번.
  // 첫 번째는 하나 더 얹어 동시에 보냄 → 하나가 붐벼도 다시 기다리지 않게
  for (var round = 0; round < 3 && free.length; round++) {
    var need = need0 - ocrOk_(results);
    if (need <= 0) break;
    if (round === 0) need++;
    var batch = free.slice(next, next + need);
    next += batch.length;
    if (!batch.length) break;
    run(batch.map(freeReq));
  }
  ocrMarkBad_(results);
  return { results: results, engine: claudeKey ? 'free-fallback' : 'free' };
}

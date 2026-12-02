/** @OnlyCurrentDoc */
// 가계부 앱 ↔ 구글시트 연결 코드 (자동 업데이트판) — https://github.com/jehun8433/budget-app
// 이 코드는 앞으로 다시 바꿀 필요가 없어요. 실제 기능은 앱 주소에서 최신판을 받아 실행해요.
// @OnlyCurrentDoc: 이 시트 파일에만 접근할 수 있어요 (다른 구글 문서에는 접근 불가).

var LOGIC_URL = 'https://jehun8433.github.io/budget-app/sheet-logic.js';
var LOGIC_CACHE_SECONDS = 600; // 10분마다 새 버전 확인
var LEDGER_LOADER = true;

function doGet(e) {
  return runLogic_(function () {
    return handleGet_(e);
  });
}

function doPost(e) {
  return runLogic_(function () {
    return handlePost_(e);
  });
}

function runLogic_(fn) {
  try {
    loadLogic_();
  } catch (err) {
    var out = { ok: false, code: 'LOGIC_UNAVAILABLE', error: '앱 기능을 불러오지 못했어요. 잠시 뒤 다시 해 주세요. (' + err.message + ')' };
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  return fn();
}

function loadLogic_() {
  SpreadsheetApp.getActiveSpreadsheet(); // 이 시트 접근 권한 요청용
  var cache = CacheService.getScriptCache();
  var code = cache.get('ledger-logic');
  if (!code) {
    try {
      var res = UrlFetchApp.fetch(LOGIC_URL + '?t=' + Date.now(), { muteHttpExceptions: true });
      if (res.getResponseCode() === 200 && res.getContentText().indexOf('LEDGER_LOGIC_VERSION') >= 0) {
        code = res.getContentText();
        cache.put('ledger-logic', code, LOGIC_CACHE_SECONDS);
        saveBackup_(code);
      }
    } catch (err) {
      // 인터넷 문제면 아래에서 마지막으로 받아 둔 코드 사용
    }
    if (!code) code = loadBackup_();
  }
  if (!code) throw new Error('받아 둔 코드도 없어요');
  (0, eval)(code);
}

// 마지막으로 받은 코드를 보관 (스크립트 속성, 8천 자씩 나눠 저장)
function saveBackup_(code) {
  var props = PropertiesService.getScriptProperties();
  var parts = Math.ceil(code.length / 8000);
  var data = { LOGIC_PARTS: String(parts) };
  for (var i = 0; i < parts; i++) data['LOGIC_' + i] = code.slice(i * 8000, (i + 1) * 8000);
  props.setProperties(data);
}

function loadBackup_() {
  var props = PropertiesService.getScriptProperties();
  var parts = Number(props.getProperty('LOGIC_PARTS') || 0);
  var code = '';
  for (var i = 0; i < parts; i++) code += props.getProperty('LOGIC_' + i) || '';
  return code;
}

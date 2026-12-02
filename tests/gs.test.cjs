// 실제 Code.gs를 가짜 구글시트에 돌려 보는 테스트: node tests/gs.test.cjs
const assert = require('assert');
const { Sheet, loadScript } = require('./gs-mock.cjs');

// 사용자 시트 모양: K~R열에 지출 표(2행 제목), A~C열에는 같은 줄에 다른 표(수입 등)
const K = 11;
const d = (s) => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd); };
function makeSheet() {
  const sh = new Sheet('가계부');
  sh.set(1, K + 1, '[지출]');
  ['월', '대분류', '소분류', '내용', '금액', '결제일자', '결제자', '결제수단'].forEach((h, i) => sh.set(2, K + i, h));
  const rows = [
    [12, '공과금', '관리비', '관리비+전기+수도', '', '', '제훈', '국민(LG)'],
    [12, '생활비', '식비', '식비', '', '', '-', '경기화폐'],
    [12, '생활비', '외식/배달', '자담치킨(22)', 22000, d('2026-12-01'), '신록', '국민'],
    [12, '통신비', '핸드폰', '11월(신록)', '', '', '제훈', '경남'],
    [11, '공과금', '관리비', '관리비+전기+수도', 144460, d('2026-11-25'), '제훈', '국민(LG)'],
    [11, '생활비', '외식/배달', '피자(25)', 25000, d('2026-11-20'), '신록', '국민'],
    [11, '통신비', '핸드폰', '10월(신록)', 71480, d('2026-11-25'), '제훈', '경남'],
  ];
  rows.forEach((r, i) => r.forEach((v, j) => sh.set(3 + i, K + j, v)));
  // 왼쪽 다른 표
  ['[수입]', '월', '금액'].forEach((v, i) => sh.set(2, 1 + i, v));
  [['급여', 12, 3200000], ['급여', 11, 3200000], ['이자', 11, 1200]].forEach((r, i) => r.forEach((v, j) => sh.set(3 + i, 1 + j, v)));
  return sh;
}
const leftTable = (sh) => [3, 4, 5].map((r) => [sh.get(r, 1), sh.get(r, 2), sh.get(r, 3)].join('|'));
const row = (sh, r) => Array.from({ length: 8 }, (_, j) => { const v = sh.get(r, K + j); return v instanceof Date ? `${v.getMonth() + 1}/${v.getDate()}` : v; }).join(' | ');

let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log('✓', name); };

const sh = makeSheet();
const left0 = leftTable(sh);
const { ss, post, props, net, clearCache } = loadScript([sh], { PIN: '1234' });
const call = (b) => { const r = post({ pin: '1234', ...b }); if (!r.ok) throw new Error(r.error); return r; };

test('PIN 없으면 거절', () => assert.equal(post({ action: 'data' }).code, 'PIN_REQUIRED'));

test('처음 불러오면 앱설정 탭을 기존 내역에서 만든다', () => {
  const r = call({ action: 'data' });
  const st = ss.getSheetByName('앱설정');
  assert.ok(st, '앱설정 탭 생성');
  assert.deepEqual(st.column(1).slice(0, 1), ['대분류']);
  assert.deepEqual(r.data.categories.map((c) => c.major), ['공과금', '생활비', '통신비']);
  assert.deepEqual(r.data.categories[1].minors, ['식비', '외식/배달']);
  assert.deepEqual(r.data.payers, ['제훈', '신록']);
  assert.ok(r.data.methods.includes('경기화폐'));
  assert.equal(r.data.managed, true);
  assert.deepEqual(r.data.months.map((m) => `${m.year}-${m.month}`), ['2026-12', '2026-11']);
});

test('빈칸 채우기: 숫자·날짜로 들어간다', () => {
  const r = call({ action: 'add', entry: { date: '2026-12-02', major: '공과금', minor: '관리비', memo: '', amount: 151200, payer: '제훈', method: '국민(LG)' } });
  assert.equal(r.result.action, 'fill');
  assert.equal(sh.get(r.result.row, K + 4), 151200);
  assert.ok(sh.get(r.result.row, K + 5) instanceof Date);
});

test('같은 결제자·수단이면 합치기', () => {
  const r = call({ action: 'add', entry: { date: '2026-12-02', major: '생활비', minor: '외식/배달', memo: '피자', amount: 25000, payer: '신록', method: '국민' } });
  assert.equal(r.result.action, 'merge');
  assert.equal(sh.get(r.result.row, K + 3), '자담치킨(22)+피자(25)');
  assert.equal(sh.get(r.result.row, K + 4), 47000);
});

test('처음 쓰는 대분류는 가나다 자리에 새 줄 (세금 → 생활비와 통신비 사이)', () => {
  call({ action: 'settings', change: { op: 'add', kind: 'category', major: '세금', minor: '재산세' } });
  const r = call({ action: 'add', entry: { date: '2026-12-03', major: '세금', minor: '재산세', memo: '', amount: 300000, payer: '제훈', method: '경남' } });
  assert.equal(r.result.action, 'insert');
  assert.equal(sh.get(r.result.row - 1, K + 1), '생활비');
  assert.equal(sh.get(r.result.row + 1, K + 1), '통신비');
  assert.equal(sh.get(r.result.row, K), 12);
});

test('맨 앞 대분류도 그 달 맨 위에 들어간다 (가스 < 공과금)', () => {
  call({ action: 'settings', change: { op: 'add', kind: 'category', major: '가스', minor: '충전' } });
  const top = 3;
  const r = call({ action: 'add', entry: { date: '2026-12-03', major: '가스', minor: '충전', memo: '', amount: 1000, payer: '제훈', method: '경남' } });
  assert.equal(r.result.row, top);
  assert.equal(sh.get(top + 1, K + 1), '공과금');
});

test('새 달은 맨 위에 생기고 지난달 항목 구성을 복사한다', () => {
  const r = call({ action: 'add', entry: { date: '2027-01-05', major: '생활비', minor: '외식/배달', memo: '짜장면', amount: 16000, payer: '신록', method: '국민' } });
  assert.equal(r.result.newMonth, true);
  assert.equal(sh.get(3, K), 1);
  assert.deepEqual(r.data.months.slice(0, 2).map((m) => `${m.year}-${m.month}`), ['2027-1', '2026-12']);
  const jan = r.data.months[0].rows;
  assert.ok(jan.some((x) => x.minor === '관리비' && x.memo === '관리비+전기+수도' && x.amount === null), '고정 항목 복사');
});

test('줄 삭제는 지출 표 열만 당긴다', () => {
  const r0 = call({ action: 'data' });
  const target = r0.data.months[1].rows.find((x) => x.minor === '재산세');
  const before = sh.getLastRow();
  call({ action: 'delete', row: target.row, expect: { major: target.major, minor: target.minor, memo: target.memo } });
  assert.notEqual(sh.get(target.row, K + 2), '재산세');
  assert.ok(sh.getLastRow() <= before);
});

test('다른 표(A~C열)는 한 번도 움직이지 않았다', () => assert.deepEqual(leftTable(sh), left0));

test('앱설정: 결제수단 추가/삭제, 중복 거절', () => {
  let r = call({ action: 'settings', change: { op: 'add', kind: 'method', name: '카카오페이' } });
  assert.ok(r.data.methods.includes('카카오페이'));
  assert.equal(post({ pin: '1234', action: 'settings', change: { op: 'add', kind: 'method', name: '카카오페이' } }).ok, false);
  r = call({ action: 'settings', change: { op: 'remove', kind: 'method', name: '카카오페이' } });
  assert.ok(!r.data.methods.includes('카카오페이'));
  r = call({ action: 'settings', change: { op: 'remove', kind: 'category', major: '가스' } });
  assert.ok(!r.data.categories.some((c) => c.major === '가스'));
  assert.ok(r.data.months[0].rows.length > 0, '지난 내역은 그대로');
});

test('앱설정 탭을 손으로 고치면 그대로 읽는다', () => {
  const st = ss.getSheetByName('앱설정');
  st.set(st.getLastRow() + 1, 1, '의료비');
  st.set(st.getLastRow(), 2, '예방접종');
  const r = call({ action: 'data' });
  assert.ok(r.data.categories.find((c) => c.major === '의료비')?.minors.includes('예방접종'));
});

test('불러오기 코드: 최신 기능을 받아 실행하고 10분 동안 재사용', () => {
  const before = net.calls;
  call({ action: 'data' });
  call({ action: 'data' });
  assert.equal(net.calls, before, '캐시가 있으면 다시 받지 않음');
  assert.ok(Number(props.LOGIC_PARTS) >= 2, '백업 저장 (8천 자씩)');
});

test('인터넷이 안 되면 마지막으로 받아 둔 코드로 동작', () => {
  clearCache();
  net.up = false;
  const r = call({ action: 'data' });
  assert.ok(r.data.months.length > 0);
  net.up = true;
});

test('받아 둔 코드도 없고 인터넷도 안 되면 알기 쉬운 오류', () => {
  const fresh = loadScript([makeSheet()], { PIN: '1234' }, { up: false });
  const r = fresh.post({ pin: '1234', action: 'data' });
  assert.equal(r.code, 'LOGIC_UNAVAILABLE');
});

test('스크립트 속성 SHEET_NAME으로 쓸 탭을 고른다', () => {
  const a = makeSheet();
  const b = makeSheet();
  b.name = '2027';
  b.set(3, K + 3, '새 탭 관리비');
  const env = loadScript([a, b], { PIN: '1234' });
  let r = env.post({ pin: '1234', action: 'data' });
  assert.equal(r.data.sheetName, '가계부', '기본은 가장 왼쪽 탭');
  env.props.SHEET_NAME = '2027';
  r = env.post({ pin: '1234', action: 'data' });
  assert.equal(r.data.sheetName, '2027');
  assert.equal(r.data.months[0].rows[0].memo, '새 탭 관리비');
  env.props.SHEET_NAME = '없는탭';
  assert.match(env.post({ pin: '1234', action: 'data' }).error, /없어요/);
});

console.log(`\n${pass}개 통과`);
console.log('\n최종 시트 (위 8줄):');
for (let r = 3; r <= 10; r++) console.log(' ', r, row(sh, r));

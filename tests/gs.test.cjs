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
    [12, '공과금', '관리비', '관리비+전기+수도', '', '', '민준', '국민(LG)'],
    [12, '생활비', '식비', '식비', '', '', '-', '경기화폐'],
    [12, '생활비', '외식/배달', '자담치킨(22)', 22000, d('2026-12-01'), '서연', '국민'],
    [12, '통신비', '핸드폰', '11월(서연)', '', '', '민준', '경남'],
    [11, '공과금', '관리비', '관리비+전기+수도', 144460, d('2026-11-25'), '민준', '국민(LG)'],
    [11, '생활비', '외식/배달', '피자(25)', 25000, d('2026-11-20'), '서연', '국민'],
    [11, '통신비', '핸드폰', '10월(서연)', 71480, d('2026-11-25'), '민준', '경남'],
  ];
  rows.forEach((r, i) => r.forEach((v, j) => sh.set(3 + i, K + j, v)));
  // 왼쪽 다른 표
  ['[수입]', '월', '금액'].forEach((v, i) => sh.set(2, 1 + i, v));
  [['급여', 12, 3200000], ['급여', 11, 3200000], ['이자', 11, 1200]].forEach((r, i) => r.forEach((v, j) => sh.set(3 + i, 1 + j, v)));
  // [예상지출] 표 (T열부터, 병합 칸은 맨 위 칸에만 값)
  const T = 20;
  const plan = [
    ['[예상지출]'],
    ['구분', '결제자', '은행', '대분류', '소분류', '금액'],
    ['지출', '공동', '각자 통장', '용돈+교통비', '서연', 300000],
    ['', '', '', '', '민준', 400000],
    ['', '민준', '은행', '대출', '이자', 1000000],
    ['월지출'],
    ['저축', '공동', '토스', '저축', '비상금', 500000],
    ['', '서연', '은행A', '적금', '청년적금', 600000],
    ['', '', '은행B', '청약', '-', 20000],
    ['', '민준', '증권', '주식', '해외주식', 200000],
    ['월저축'],
  ];
  plan.forEach((r, i) => r.forEach((v, j) => v !== '' && sh.set(15 + i, T + j, v)));
  // 상품권으로 산 것 (A~H열, 20행부터)
  ['월', '대분류', '소분류', '내용', '금액', '결제일자', '사용자', '상품권명'].forEach((h, i) => sh.set(20, 1 + i, h));
  [11, '쇼핑', '의류', '바지', 90000, d('2026-11-04'), '민준', '신세계'].forEach((v, i) => sh.set(21, 1 + i, v));
  return sh;
}

function makeAssetSheet() {
  const sh = new Sheet('자금현황');
  const G = 7;
  const put = (r, c, v, f) => { sh.set(r, c, v); if (f) sh.formulas[`${r},${c}`] = f; };
  put(1, G, '[자금현황]');
  put(2, G, '**총자금**'); put(2, G + 2, '현재'); put(2, G + 3, '연말목표');
  put(3, G + 2, 60000000, '=sum(H6:I9)'); put(3, G + 3, 80000000);
  put(5, G + 1, '민준'); put(5, G + 2, '서연'); put(5, G + 3, '은행');
  put(6, G, '공동저축'); put(6, G + 1, 10000000, '=sum(W:W)'); put(6, G + 3, '토스');
  put(7, G, '주식'); put(7, G + 1, 20000000, '=15000000+5000000'); put(7, G + 2, 25000000); put(7, G + 3, '증권');
  put(8, G, '청약'); put(8, G + 1, '-'); put(8, G + 2, 5000000); put(8, G + 3, '은행');
  put(9, G, '*분기별 업데이트');
  put(11, G, '**총대출**'); put(11, G + 2, 300000000, '=sum(I12:I12)');
  put(12, G, '주담대'); put(12, G + 1, '3억원, 4%'); put(12, G + 2, 300000000);
  // [수입] M~S, [토스 모임통장 이체] U~Y
  ['월', '대분류', '소분류', '내용', '금액', '일자', '비고'].forEach((h, i) => put(2, 13 + i, h));
  [[11, '급여', '민준', '10월 급여', 3000000, d('2026-11-25'), ''], [11, '급여', '서연', '10월 급여', 2800000, d('2026-11-10'), '']].forEach((r, i) => r.forEach((v, j) => put(3 + i, 13 + j, v)));
  ['월', '이체자', '이체금액', '이체일자', '비고'].forEach((h, i) => put(2, 21 + i, h));
  put(3, 21, 11); put(3, 22, '민준'); put(3, 23, 500000, '=Q3-500000'); put(3, 24, d('2026-11-26')); put(3, 25, '정산');
  return sh;
}

function makeEventSheet() {
  const sh = new Sheet('경조사');
  ['구분', '관계', '성함', '대분류', '소분류', '금액', '일자', 'Remark'].forEach((h, i) => sh.set(3, 1 + i, h));
  ['수입', '친구', '홍길동', '집들이', '선물', 100000, d('2026-06-06'), '선물'].forEach((v, i) => sh.set(4, 1 + i, v));
  ['구분', '성함', '대분류', '소분류', '금액', '일자', 'Remark'].forEach((h, i) => sh.set(3, 10 + i, h));
  ['지출', '부모님', '용돈', '추석', -300000, d('2026-09-25'), '현금'].forEach((v, i) => sh.set(4, 10 + i, v));
  sh.set(2, 18, '[양가 부모님 용돈 기준]'); sh.set(2, 19, '민준'); sh.set(2, 20, '서연');
  sh.set(3, 18, '설'); sh.set(3, 19, 300000); sh.set(3, 20, 300000);
  sh.set(4, 18, '총'); sh.set(4, 19, 600000);
  return sh;
}
const leftTable = (sh) => [3, 4, 5].map((r) => [sh.get(r, 1), sh.get(r, 2), sh.get(r, 3)].join('|'));
const row = (sh, r) => Array.from({ length: 8 }, (_, j) => { const v = sh.get(r, K + j); return v instanceof Date ? `${v.getMonth() + 1}/${v.getDate()}` : v; }).join(' | ');

let pass = 0;
const test = (name, fn) => { fn(); pass++; console.log('✓', name); };

const sh = makeSheet();
const left0 = leftTable(sh);
const assetSh = makeAssetSheet();
const eventSh = makeEventSheet();
const { ss, post, props, net, clearCache } = loadScript([sh, assetSh, eventSh], { PIN: '1234' });
const call = (b) => { const r = post({ pin: '1234', ...b }); if (!r.ok) throw new Error(r.error); return r; };

test('PIN 없으면 거절', () => assert.equal(post({ action: 'data' }).code, 'PIN_REQUIRED'));

test('처음 불러오면 앱설정 탭을 기존 내역에서 만든다', () => {
  const r = call({ action: 'data' });
  const st = ss.getSheetByName('앱설정');
  assert.ok(st, '앱설정 탭 생성');
  assert.deepEqual(st.column(1).slice(0, 1), ['대분류']);
  assert.deepEqual(r.data.categories.map((c) => c.major), ['공과금', '생활비', '통신비']);
  assert.deepEqual(r.data.categories[1].minors, ['식비', '외식/배달']);
  assert.deepEqual(r.data.payers, ['민준', '서연']);
  assert.ok(r.data.methods.includes('경기화폐'));
  assert.equal(r.data.managed, true);
  assert.deepEqual(r.data.months.map((m) => `${m.year}-${m.month}`), ['2026-12', '2026-11']);
});

test('빈칸 채우기: 숫자·날짜로 들어간다', () => {
  const r = call({ action: 'add', entry: { date: '2026-12-02', major: '공과금', minor: '관리비', memo: '', amount: 151200, payer: '민준', method: '국민(LG)' } });
  assert.equal(r.result.action, 'fill');
  assert.equal(sh.get(r.result.row, K + 4), 151200);
  assert.ok(sh.get(r.result.row, K + 5) instanceof Date);
});

test('같은 결제자·수단이면 합치기', () => {
  const r = call({ action: 'add', entry: { date: '2026-12-02', major: '생활비', minor: '외식/배달', memo: '피자', amount: 25000, payer: '서연', method: '국민' } });
  assert.equal(r.result.action, 'merge');
  assert.equal(sh.get(r.result.row, K + 3), '자담치킨(22)+피자(25)');
  assert.equal(sh.get(r.result.row, K + 4), 47000);
});

test('처음 쓰는 대분류는 가나다 자리에 새 줄 (세금 → 생활비와 통신비 사이)', () => {
  call({ action: 'settings', change: { op: 'add', kind: 'category', major: '세금', minor: '재산세' } });
  const r = call({ action: 'add', entry: { date: '2026-12-03', major: '세금', minor: '재산세', memo: '', amount: 300000, payer: '민준', method: '경남' } });
  assert.equal(r.result.action, 'insert');
  assert.equal(sh.get(r.result.row - 1, K + 1), '생활비');
  assert.equal(sh.get(r.result.row + 1, K + 1), '통신비');
  assert.equal(sh.get(r.result.row, K), 12);
});

test('맨 앞 대분류도 그 달 맨 위에 들어간다 (가스 < 공과금)', () => {
  call({ action: 'settings', change: { op: 'add', kind: 'category', major: '가스', minor: '충전' } });
  const top = 3;
  const r = call({ action: 'add', entry: { date: '2026-12-03', major: '가스', minor: '충전', memo: '', amount: 1000, payer: '민준', method: '경남' } });
  assert.equal(r.result.row, top);
  assert.equal(sh.get(top + 1, K + 1), '공과금');
});

test('새 달은 맨 위에 생기고 지난달 항목 구성을 복사한다', () => {
  const r = call({ action: 'add', entry: { date: '2027-01-05', major: '생활비', minor: '외식/배달', memo: '짜장면', amount: 16000, payer: '서연', method: '국민' } });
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

test('정산 차감 항목을 [예상지출] 표에서 뽑아 앱설정에 저장', () => {
  const r = call({ action: 'data' });
  const ded = r.data.deductions.map((x) => `${x.person}:${x.item}:${x.amount}`);
  assert.deepEqual(ded, ['서연:용돈:300000', '민준:용돈:400000', '서연:적금(청년적금):600000', '서연:청약:20000', '민준:주식(해외주식):200000']);
  assert.equal(ss.getSheetByName('앱설정').get(1, 8), '사람');
});

test('정산 차감 항목 추가/삭제', () => {
  let r = call({ action: 'settings', change: { op: 'add', kind: 'deduction', person: '민준', name: '개인연금', amount: 100000 } });
  assert.ok(r.data.deductions.some((x) => x.item === '개인연금' && x.amount === 100000));
  r = call({ action: 'settings', change: { op: 'remove', kind: 'deduction', person: '민준', name: '개인연금' } });
  assert.ok(!r.data.deductions.some((x) => x.item === '개인연금'));
  assert.ok(r.data.categories.length > 0, '분류 목록은 그대로');
});

test('수입·이체·자금현황·경조사를 읽는다', () => {
  const r = call({ action: 'data' });
  assert.equal(r.data.income.rows.length, 2);
  assert.deepEqual(r.data.income.majors, ['급여']);
  assert.equal(r.data.transfers[0].amount, 500000);
  const a = r.data.assets;
  assert.deepEqual(a.people, ['민준', '서연']);
  assert.equal(a.current, 60000000);
  assert.equal(a.target, 80000000);
  assert.deepEqual(a.items.map((i) => i.name), ['공동저축', '주식', '청약']);
  assert.equal(a.items[0].values[0].editable, false, '=sum(W:W)는 수정 불가');
  assert.equal(a.items[1].values[0].editable, true, '=15000000+5000000은 수정 가능');
  assert.equal(a.loans[0].rate, 4);
  assert.equal(r.data.events.events[0].name, '홍길동');
  assert.equal(r.data.events.parents[0].amount, -300000);
  assert.equal(r.data.events.budget.rows[0].label, '설');
});

test('수입 추가는 표 맨 아래에, 다른 표는 그대로', () => {
  const r = call({ action: 'table.add', table: 'income', record: { month: 12, major: '급여', person: '서연', memo: '11월 급여', amount: 2900000, date: '2026-12-10', note: '' } });
  assert.equal(r.result.row, 5);
  assert.equal(assetSh.get(5, 17), 2900000);
  assert.ok(assetSh.get(5, 18) instanceof Date);
  assert.equal(assetSh.get(3, 23), 500000, '옆 이체 표 그대로');
  assert.equal(r.data.income.rows.length, 3);
});

test('수입 수정·삭제 (이체 표는 안 움직임)', () => {
  let r = call({ action: 'table.update', table: 'income', row: 5, expect: { amount: 2900000, memo: '11월 급여' }, record: { amount: 2950000 } });
  assert.equal(assetSh.get(5, 17), 2950000);
  r = call({ action: 'table.delete', table: 'income', row: 3, expect: { amount: 3000000 } });
  assert.equal(r.data.income.rows.length, 2);
  assert.equal(assetSh.get(3, 22), '민준', '이체 표 첫 줄 그대로');
  assert.equal(post({ pin: '1234', action: 'table.delete', table: 'income', row: 3, expect: { amount: 1 } }).ok, false, '내용이 다르면 거절');
});

test('토스 이체 기록, 경조사 추가', () => {
  let r = call({ action: 'table.add', table: 'transfer', record: { month: 12, who: '서연', amount: 1200000, date: '2026-12-14', note: '11월 정산' } });
  assert.equal(r.data.transfers.length, 2);
  r = call({ action: 'table.add', table: 'event', record: { kind: '지출', relation: '친구', name: '김철수', major: '결혼식', minor: '축의금', amount: -100000, date: '2026-12-20', remark: '계좌이체' } });
  assert.equal(r.data.events.events.length, 2);
  assert.equal(eventSh.get(4, 10), '지출', '부모님 표 그대로');
});

test('자금현황 금액 고치기 (수식 칸은 거절)', () => {
  let r = call({ action: 'asset.set', row: 7, col: 9, value: 27000000, name: '주식' });
  assert.equal(assetSh.get(7, 9), 27000000);
  assert.equal(post({ pin: '1234', action: 'asset.set', row: 6, col: 8, value: 1, name: '공동저축' }).ok, false);
  assert.equal(post({ pin: '1234', action: 'asset.set', row: 7, col: 9, value: 1, name: '청약' }).ok, false, '이름이 다르면 거절');
});

test('예산: 한 번에 만들기 · 고치기 · 빼기, 앱설정 L~N열에 저장', () => {
  const st = ss.getSheetByName('앱설정');
  st.set(1, 12, '옛날 안내 문구'); // 예전 버전 안내 문구 자리
  let r = call({ action: 'settings', change: { op: 'replace', kind: 'budget', items: [{ major: '생활비', amount: 700000 }, { major: '공과금', amount: 200000 }, { major: '빈값', amount: 0 }] } });
  assert.deepEqual(r.data.budgets.map((b) => `${b.major}|${b.minor}|${b.amount}`), ['생활비||700000', '공과금||200000']);
  assert.equal(st.get(1, 12), '예산 대분류');
  assert.equal(st.get(2, 12), '생활비');
  assert.equal(st.get(2, 14), 700000);
  r = call({ action: 'settings', change: { op: 'add', kind: 'budget', major: '생활비', minor: '외식/배달', amount: 200000 } });
  r = call({ action: 'settings', change: { op: 'add', kind: 'budget', major: '생활비', amount: 650000 } });
  assert.deepEqual(r.data.budgets.map((b) => `${b.major}|${b.minor}|${b.amount}`), ['생활비||650000', '공과금||200000', '생활비|외식/배달|200000']);
  r = call({ action: 'settings', change: { op: 'remove', kind: 'budget', major: '공과금' } });
  assert.equal(r.data.budgets.length, 2);
  assert.ok(r.data.deductions.length > 0, '정산 차감 항목은 그대로');
  assert.equal(post({ pin: '1234', action: 'settings', change: { op: 'add', kind: 'budget', major: '생활비', amount: 0 } }).ok, false);
});

test('상품권 사용 표(A~H)를 읽고 추가한다', () => {
  let r = call({ action: 'data' });
  assert.equal(r.data.vouchers.length, 1);
  assert.equal(r.data.vouchers[0].brand, '신세계');
  r = call({ action: 'table.add', table: 'voucher', record: { month: 12, major: '생활비', minor: '식비', memo: '이마트', amount: 50000, date: '2026-12-02', user: '공동', brand: '현대' } });
  assert.equal(r.result.row, 22);
  assert.equal(r.data.vouchers.length, 2);
  assert.equal(sh.get(22, 8), '현대');
});

test('잔액 칸 더하기·빼기: 수식 뒤에 덧붙여 내역이 남는다', () => {
  // 주식 민준 '=15000000+5000000' → '-30000' 덧붙임
  let r = call({ action: 'asset.adjust', row: 7, col: 8, delta: -30000, name: '주식' });
  assert.equal(assetSh.formulas['7,8'], '=15000000+5000000-30000');
  assert.equal(assetSh.get(7, 8), 19970000);
  // 숫자만 있던 칸 → 수식으로
  r = call({ action: 'asset.adjust', row: 7, col: 9, delta: 500000, name: '주식' });
  assert.equal(assetSh.formulas['7,9'], '=27000000+500000');
  // '-' 칸
  call({ action: 'asset.adjust', row: 8, col: 8, delta: 30000, name: '청약' });
  assert.equal(assetSh.formulas['8,8'], '=30000');
  // 다른 칸을 참조하는 수식은 거절
  assert.equal(post({ pin: '1234', action: 'asset.adjust', row: 6, col: 8, delta: -1, name: '공동저축' }).ok, false);
  assert.equal(r.data.assets.items[1].values[1].value, 27500000);
});

test('한 번에 여러 작업 (상품권 사용 기록 + 잔액 빼기)', () => {
  const r = call({
    action: 'batch',
    ops: [
      { action: 'table.add', table: 'voucher', record: { month: 12, major: '쇼핑', minor: '신발', memo: '운동화', amount: 100000, date: '2026-12-03', user: '서연', brand: '현대' } },
      { action: 'asset.adjust', row: 7, col: 9, delta: -100000, name: '주식' },
    ],
  });
  assert.equal(r.result.row, 23, '첫 작업 결과');
  assert.equal(r.data.vouchers.length, 3);
  assert.equal(assetSh.formulas['7,9'], '=27000000+500000-100000');
});

test('아래로 쌓이는 표: 중간 빈 줄을 건너뛰고 읽고, 새 기록은 진짜 맨 아래에', () => {
  const before = call({ action: 'data' }).data.income.rows.length;
  const last = Math.max(...call({ action: 'data' }).data.income.rows.map((x) => x.row));
  // 빈 줄 2개 띄우고 손으로 한 줄 추가
  [12, '상여금', '서연', '연말 상여', 500000, d('2026-12-20'), ''].forEach((v, i) => assetSh.set(last + 3, 13 + i, v));
  let r = call({ action: 'data' });
  assert.equal(r.data.income.rows.length, before + 1, '빈 줄 아래도 읽음');
  r = call({ action: 'table.add', table: 'income', record: { month: 12, major: '급여', person: '민준', memo: '테스트', amount: 1000, date: '2026-12-21', note: '' } });
  assert.equal(r.result.row, last + 4, '빈 줄을 채우지 않고 맨 아래에');
  assert.equal(assetSh.get(last + 1, 13), '', '중간 빈 줄은 그대로');
  // 빈 줄이 10줄 넘게 이어지면 그 아래는 다른 내용으로 봄
  assetSh.set(last + 20, 14, '다른 메모');
  assert.equal(call({ action: 'data' }).data.income.rows.length, before + 2);
});

test('지출 표는 그대로 위쪽(최신 달)에 들어간다', () => {
  const r = call({ action: 'add', entry: { date: '2027-01-09', major: '통신비', minor: '핸드폰', memo: '', amount: 30000, payer: '민준', method: '경남' } });
  assert.equal(r.data.months[0].month, 1, '맨 위 묶음이 1월');
  assert.ok(r.result.row < r.data.months[1].rows[0].row, '12월 묶음보다 위');
});

test('자산기록: 탭을 만들고 이번 달 총자금을 기록, 과거 시점 칸도 옮김, 바뀔 때만 고침', () => {
  assetSh.set(2, 8, "신혼초 자금('26.8월)");
  assetSh.set(3, 8, 50000000);
  let r = call({ action: 'data' });
  const snap = ss.getSheetByName('자산기록');
  assert.ok(snap, '탭 생성');
  assert.deepEqual(r.data.snapshots.map((x) => x.ym), ['2026-08', r.data.snapshots.at(-1).ym]);
  assert.equal(r.data.snapshots[0].total, 50000000);
  const rows = snap.getLastRow();
  r = call({ action: 'data' });
  assert.equal(snap.getLastRow(), rows, '안 바뀌면 다시 안 씀');
  assetSh.set(3, 9, 61000000); // 총자금 변경
  r = call({ action: 'data' });
  assert.equal(snap.getLastRow(), rows, '같은 달은 줄을 고침');
  assert.equal(r.data.snapshots.at(-1).total, 61000000);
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

test('연도별 지출 탭: 모두 읽어서 합치고, SHEET_NAME이면 그 탭만', () => {
  const a = makeSheet(); // 이름에 연도 없음 → 날짜로 2026년
  const b = makeSheet();
  b.name = '2027 지출내역';
  b.set(3, K + 3, '새 탭 관리비');
  const env = loadScript([a, b], { PIN: '1234' });
  let r = env.post({ pin: '1234', action: 'data' });
  assert.equal(r.data.sheetName, '2027 지출내역', '가장 최근 연도 탭이 기본');
  assert.deepEqual(r.data.ledgerTabs.map((t) => `${t.name}:${t.year}`), ['2027 지출내역:2027', '가계부:2026']);
  assert.deepEqual(r.data.months.slice(0, 3).map((m) => `${m.year}-${m.month}`), ['2027-12', '2027-11', '2026-12']);
  assert.equal(r.data.months[0].rows[0].sheet, '2027 지출내역');
  env.props.SHEET_NAME = '가계부';
  r = env.post({ pin: '1234', action: 'data' });
  assert.equal(r.data.sheetName, '가계부');
  env.props.SHEET_NAME = '없는탭';
  assert.match(env.post({ pin: '1234', action: 'data' }).error, /없어요/);
});

test('새 연도 지출 만들기 → 1월 고정 항목, 지출은 연도에 맞는 탭으로', () => {
  const a = makeSheet();
  a.name = '2026 지출내역';
  const env = loadScript([a, makeAssetSheet(), makeEventSheet()], { PIN: '1234' });
  const p = (b) => env.post({ pin: '1234', ...b });
  // 2027 탭이 없으면 1월 지출은 거절하고 안내
  let r = p({ action: 'add', entry: { date: '2027-01-03', major: '생활비', minor: '식비', memo: '', amount: 1000, payer: '민준', method: '현대' } });
  assert.equal(r.ok, false);
  assert.match(r.error, /새 연도 지출 만들기/);
  r = p({ action: 'ledger.newYear', year: 2027 });
  assert.ok(r.ok, r.error);
  const nt = env.ss.getSheetByName('2027 지출내역');
  assert.ok(nt, '새 탭');
  assert.equal(env.ss.sheets.indexOf(nt), 0, '최신 탭이 맨 앞');
  assert.equal(nt.get(2, K), '월', '제목 줄 유지');
  assert.equal(nt.get(3, K), 1, '1월 묶음');
  assert.equal(nt.get(3, K + 3), '관리비+전기+수도', '고정 항목 복사');
  assert.equal(nt.get(3, K + 4), '', '금액은 비움');
  assert.equal(nt.get(15, 20), '[예상지출]', '예상지출 표는 그대로');
  assert.equal(nt.get(21, 1), '', '상품권 표 내역은 비움');
  assert.equal(nt.get(20, 1), '월', '상품권 표 제목은 유지');
  assert.deepEqual(r.data.months.slice(0, 2).map((m) => `${m.year}-${m.month}`), ['2027-1', '2026-12']);
  assert.equal(p({ action: 'ledger.newYear', year: 2027 }).ok, false, '두 번은 안 됨');
  // 연도별 [예상지출]: 새 탭은 복사본이라 같고, 고치면 그 해만 바뀜
  nt.set(17, 25, 350000); // 2027 탭: 서연 용돈 30만 → 35만
  r = p({ action: 'data' });
  const plan = (y) => r.data.plans.find((x) => x.year === y).deductions.map((x) => `${x.person}:${x.item}:${x.amount}`);
  assert.ok(plan(2027).includes('서연:용돈:350000'));
  assert.ok(plan(2026).includes('서연:용돈:300000'));
  // 1월 지출 → 2027 탭, 지난해 12월 지출 → 2026 탭
  r = p({ action: 'add', entry: { date: '2027-01-03', major: '공과금', minor: '관리비', memo: '', amount: 150000, payer: '민준', method: '국민(LG)' } });
  assert.equal(r.result.sheet, '2027 지출내역');
  assert.equal(nt.get(r.result.row, K + 4), 150000);
  r = p({ action: 'add', entry: { date: '2026-12-30', major: '통신비', minor: '핸드폰', memo: '', amount: 30000, payer: '민준', method: '경남' } });
  assert.equal(r.result.sheet, '2026 지출내역');
  // 수정은 그 줄이 있는 탭으로
  const dec = r.data.months.find((m) => m.year === 2026 && m.month === 12).rows.find((x) => x.minor === '핸드폰');
  r = p({ action: 'update', sheet: '2026 지출내역', row: dec.row, expect: { major: dec.major, minor: dec.minor, memo: dec.memo }, fields: { amount: 31000 } });
  assert.ok(r.ok, r.error);
  assert.equal(a.get(dec.row, K + 4), 31000);
  // 상품권 사용: 날짜 연도 탭에 기록, 읽을 땐 합침
  r = p({ action: 'table.add', table: 'voucher', record: { month: 1, major: '쇼핑', minor: '의류', memo: '코트', amount: 100000, date: '2027-01-05', user: '서연', brand: '현대' } });
  assert.equal(nt.get(21, 4), '코트');
  assert.deepEqual(r.data.vouchers.map((v) => v.sheet).sort(), ['2026 지출내역', '2027 지출내역']);
});

test('영수증 인식: 키 등록 → 무료 사진 모델 2개 호출 → 결과 맞춰 보기 (시트는 그대로)', () => {
  const sh = makeSheet();
  const props = { PIN: '1234' };
  const net = { up: true };
  const calls = [];
  const reply = {
    'google/gemma-x:free': { total: 18000, date: '2026-12-02', minor: '외식/배달' },
    'qwen/qwen-vl:free': { total: 18000, date: '2026-12-02', minor: '외식/배달' },
    'google/gemma-y:free': { total: 18000, date: '2026-12-02', minor: '외식/배달' },
  };
  net.openrouter = (url, opts) => {
    if (url.endsWith('/models'))
      return {
        code: 200,
        body: {
          data: [
            { id: 'meta/text-only:free', architecture: { input_modalities: ['text'] } },
            { id: 'paid/vision', architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0.1', completion: '0.1' } },
            { id: 'photo/paid', architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '0', completion: '0', image: '0.001' } },
            { id: 'openrouter/auto', architecture: { input_modalities: ['text', 'image'] }, pricing: { prompt: '-1', completion: '-1' } },
            { id: 'qwen/qwen-vl:free', architecture: { input_modalities: ['text', 'image'] } },
            { id: 'google/gemma-x:free', architecture: { input_modalities: ['text', 'image'] } },
            { id: 'google/gemma-y:free', architecture: { input_modalities: ['image', 'text'] } },
          ],
        },
      };
    if (url.endsWith('/key')) return { code: opts.headers.Authorization === 'Bearer sk-or-v1-good0000000' ? 200 : 401, body: {} };
    const body = JSON.parse(opts.payload);
    calls.push(body.model);
    assert.ok(body.messages[0].content[0].text.includes('외식/배달'), '분류 목록을 넘김');
    const r = reply[body.model];
    if (!r) return { code: 429, body: { error: { message: 'rate limited' } } };
    const content = '```json\n' + JSON.stringify({ store: '피자집 (주)', date: r.date, total: r.total, total_text: `결제금액 ${r.total.toLocaleString()}`, items: [], pay_text: '국민카드', major: '생활비', minor: r.minor, method: '국민' }) + '\n```';
    return { code: 200, body: { choices: [{ message: { content } }] } };
  };
  const { post } = loadScript([sh], props, net);
  const p = (b) => post({ ...b, pin: '1234' });
  const { ss } = { ss: sh._ss };
  const before = JSON.stringify([sh.grid, sh.formulas, ss.sheets.length]);
  assert.equal(p({ action: 'ocr.receipt', image: 'abc', hints: {} }).code, 'OCR_NO_KEY');
  assert.equal(p({ action: 'ocr.setKey', key: 'sk-or-v1-bad00000000' }).code, 'OCR_BAD_KEY');
  assert.equal(p({ action: 'ocr.setKey', key: 'hello' }).code, 'OCR_BAD_KEY');
  let r = p({ action: 'ocr.setKey', key: 'sk-or-v1-good0000000' });
  assert.ok(r.ok, r.error);
  assert.equal(props.OPENROUTER_KEY, 'sk-or-v1-good0000000');
  assert.deepEqual(r.result.models, ['qwen/qwen-vl:free', 'google/gemma-x:free', 'google/gemma-y:free'], '무료 사진 모델만, 회사가 다른 것부터 (사진값 받는 모델 빠짐)');
  assert.ok(!JSON.stringify(p({ action: 'ocr.status' })).includes('sk-or'), '키는 돌려주지 않음');
  const hints = { today: '2026-12-03', categories: [{ major: '생활비', minors: ['식비', '외식/배달'] }], methods: ['국민', '경남'] };
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.ok(r.ok, r.error);
  const m = r.result.merged;
  assert.equal(m.total, 18000);
  assert.equal(m.date, '2026-12-02');
  assert.equal(m.store, '피자집');
  assert.deepEqual([m.major, m.minor, m.method], ['생활비', '외식/배달', '국민']);
  assert.deepEqual(m.check, { total: false, date: false, category: false, method: false });
  // 금액이 다르고 한 모델이 막히면: 다음 모델로 다시, 금액은 '확인 필요'
  reply['qwen/qwen-vl:free'] = { total: 1800, date: '2027-05-01', minor: '식비' };
  delete reply['google/gemma-x:free'];
  calls.length = 0;
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.deepEqual(calls, ['qwen/qwen-vl:free', 'google/gemma-x:free', 'google/gemma-y:free'], '첫 번째에 세 개를 동시에');
  const m2 = r.result.merged;
  assert.equal(m2.check.total, true);
  assert.equal(m2.check.date, true, '미래 날짜는 의심');
  assert.equal(m2.check.category, true);
  assert.equal(m2.candidates.length, 2);
  // 붐빈 gemma-x는 잠시 건너뛰고, 기록이 좋은 모델부터
  assert.ok(JSON.parse(props.OCR_STATS)['google/gemma-x:free'][1] >= 1, '실패 기록');
  calls.length = 0;
  p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.deepEqual(calls, ['qwen/qwen-vl:free', 'google/gemma-y:free']);
  assert.equal(JSON.stringify([sh.grid, sh.formulas, ss.sheets.length]), before, '시트는 한 칸도 안 바뀜');
});

test('영수증 인식: Claude 하나만 → 금액을 못 읽거나 크레딧 없으면 무료 모델로, 하루 횟수 제한', () => {
  const sh = makeSheet();
  const props = { PIN: '1234', OPENROUTER_KEY: 'sk-or-v1-good0000000', OCR_DAILY_LIMIT: '4' };
  const net = { up: true };
  const calls = [];
  const answer = (r) => JSON.stringify({ store: '피자집', date: r.date, total: r.total, total_text: `합계 ${r.total}`, items: [], pay_text: '', major: '생활비', minor: r.minor, method: '국민' });
  const claude = { 'claude-haiku-5-5': { total: 18000, date: '2026-12-02', minor: '외식/배달' }, 'claude-opus-5-5': { total: 18000, date: '2026-12-02', minor: '외식/배달' } };
  const free = { 'google/gemma-x:free': { total: 18000, date: '2026-12-02', minor: '외식/배달' }, 'qwen/qwen-vl:free': { total: 18000, date: '2026-12-02', minor: '외식/배달' } };
  let credit = true;
  net.anthropic = (url, opts) => {
    assert.equal(opts.headers['anthropic-version'], '2026-10-21');
    if (url.endsWith('/models')) return { code: opts.headers['x-api-key'] === 'sk-ant-api03-good000000' ? 200 : 401, body: {} };
    const body = JSON.parse(opts.payload);
    calls.push(body.model);
    assert.equal(opts.headers['x-api-key'], 'sk-ant-api03-good000000');
    assert.equal(body.output_config.format.type, 'json_schema');
    assert.ok(body.output_config.format.schema.properties.major.enum.includes('생활비'));
    assert.equal(body.messages[0].content[0].type, 'image');
    assert.equal(body.messages[0].content[0].source.media_type, 'image/jpeg');
    assert.ok(!('temperature' in body) && !('thinking' in body));
    if (!credit) return { code: 400, body: { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low to access the Anthropic API.' } } };
    return { code: 200, body: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: answer(claude[body.model]) }] } };
  };
  net.openrouter = (url, opts) => {
    if (url.endsWith('/models'))
      return { code: 200, body: { data: [{ id: 'google/gemma-x:free', architecture: { input_modalities: ['image'] } }, { id: 'qwen/qwen-vl:free', architecture: { input_modalities: ['image'] } }] } };
    const body = JSON.parse(opts.payload);
    calls.push(body.model);
    return { code: 200, body: { choices: [{ message: { content: answer(free[body.model]) } }] } };
  };
  const { post } = loadScript([sh], props, net);
  const p = (b) => post({ ...b, pin: '1234' });
  assert.equal(p({ action: 'ocr.setKey', provider: 'claude', key: 'sk-or-v1-good0000000' }).code, 'OCR_BAD_KEY', 'Claude 칸에 OpenRouter 키');
  assert.equal(p({ action: 'ocr.setKey', provider: 'claude', key: 'sk-ant-api03-bad0000000' }).code, 'OCR_BAD_KEY');
  let r = p({ action: 'ocr.setKey', provider: 'claude', key: 'sk-ant-api03-good000000' });
  assert.ok(r.ok, r.error);
  assert.ok(r.result.claude && r.result.openrouter);
  assert.ok(!JSON.stringify(r).includes('sk-ant'), '키는 돌려주지 않음');
  const hints = { today: '2026-12-03', categories: [{ major: '생활비', minors: ['식비', '외식/배달'] }], methods: ['국민', '경남'] };
  // 1) Claude 하나만 (무료 모델은 부르지 않음)
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.ok(r.ok, r.error);
  assert.deepEqual(calls.splice(0), ['claude-haiku-5-5']);
  assert.equal(r.result.engine, 'claude');
  assert.equal(r.result.merged.total, 18000);
  assert.deepEqual([r.result.merged.check.total, r.result.merged.check.date, r.result.merged.check.category], [false, false, false], 'Claude 결과는 믿음');
  // 2) Claude가 금액을 못 읽음 → 무료 모델 두 개로
  claude['claude-haiku-5-5'] = { total: null, date: '2026-12-02', minor: '외식/배달' };
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.deepEqual(calls.splice(0), ['claude-haiku-5-5', 'qwen/qwen-vl:free', 'google/gemma-x:free']);
  assert.equal(r.result.engine, 'free-fallback');
  assert.match(r.result.results[0].error, /금액/);
  assert.equal(r.result.merged.total, 18000);
  claude['claude-haiku-5-5'] = { total: 18000, date: '2026-12-02', minor: '외식/배달' };
  // 3) 크레딧 소진: 무료 모델 두 개로
  credit = false;
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.deepEqual(calls.splice(0), ['claude-haiku-5-5', 'qwen/qwen-vl:free', 'google/gemma-x:free']);
  assert.equal(r.result.engine, 'free-fallback');
  assert.match(r.result.results[0].error, /크레딧/);
  assert.equal(r.result.merged.total, 18000);
  assert.equal(r.result.merged.check.total, false);
  // 4) 하루 4번 제한
  assert.ok(p({ action: 'ocr.receipt', image: 'abc', hints }).ok);
  assert.equal(p({ action: 'ocr.receipt', image: 'abc', hints }).code, 'OCR_LIMIT');
  assert.equal(p({ action: 'ocr.status' }).result.usedToday, 4);
});

test('무료 모델 실패 이유를 알기 쉽게 + 생각만 하고 답한 모델도 읽기 + 안 되는 모델은 건너뛰기', () => {
  const sh = makeSheet();
  const props = { PIN: '1234', OPENROUTER_KEY: 'sk-or-v1-good0000000' };
  const net = { up: true };
  const calls = [];
  net.openrouter = (url, opts) => {
    if (url.endsWith('/models'))
      return { code: 200, body: { data: ['google/gemma-a:free', 'qwen/qwen-b:free', 'nvidia/c:free', 'meta/d:free'].map((id) => ({ id, architecture: { input_modalities: ['image'] } })) } };
    const body = JSON.parse(opts.payload);
    calls.push(body.model);
    assert.equal(body.max_tokens, 6000);
    if (body.model === 'google/gemma-a:free') return { code: 404, body: { error: { code: 404, message: 'No endpoints found matching your data policy (Free model publication)' } } };
    if (body.model === 'qwen/qwen-b:free') return { code: 200, body: { choices: [{ finish_reason: 'stop', message: { content: '', reasoning: '생각... {"store":"빵집","date":"2026-12-01","total":5000,"total_text":"합계 5,000","items":[],"pay_text":"","major":"생활비","minor":"식비","method":""}' } }] } };
    if (body.model === 'nvidia/c:free') return { code: 200, body: { choices: [{ finish_reason: 'length', message: { content: '영수증을 보면' } }] } };
    return { code: 200, body: { choices: [{ message: { content: '{"store":"빵집","date":"2026-12-01","total":5000,"total_text":"","items":[],"pay_text":"","major":"생활비","minor":"식비","method":""}' } }] } };
  };
  const { post } = loadScript([sh], props, net);
  const p = (b) => post({ ...b, pin: '1234' });
  const hints = { today: '2026-12-03', categories: [{ major: '생활비', minors: ['식비'] }], methods: ['국민'] };
  let r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.deepEqual(calls.splice(0), ['qwen/qwen-b:free', 'google/gemma-a:free', 'nvidia/c:free', 'meta/d:free'], 'gemma는 뒤로, 첫 번째는 세 개 동시에');
  const res = Object.fromEntries(r.result.results.map((x) => [x.model, x]));
  assert.match(res['google/gemma-a:free'].error, /Privacy/);
  assert.ok(res['qwen/qwen-b:free'].ok, '생각 칸에 남긴 답도 읽음');
  assert.match(res['nvidia/c:free'].error, /length/);
  assert.equal(r.result.merged.total, 5000);
  assert.equal(r.result.merged.check.total, false);
  r = p({ action: 'ocr.receipt', image: 'abc', hints });
  assert.ok(!calls.includes('google/gemma-a:free'), '404 난 모델은 건너뜀');
  assert.equal(calls[0], 'qwen/qwen-b:free', '잘 된 모델부터');
});

test('카드 결제 알림: 결제자 이름, 해 바뀐 날짜, 지점명, 누적 금액 안내', () => {
  const core = require('../sheet/core.js');
  const h = { today: '2027-01-03', categories: [{ major: '생활비', minors: ['외식/배달'] }], methods: ['현대', '국민'], payers: ['민준', '서연'] };
  const p = core.ocrPrompt(h);
  assert.match(p, /누적/);
  assert.match(p, /민준, 서연/);
  assert.ok(core.ocrSchema(h).properties.payer.enum.includes('서연'));
  const v = (store, date, payer) => ({ ok: true, value: { store, date, total: 13500, totalText: '13,500원', items: [], payText: '현대 네이버', payer, major: '생활비', minor: '외식/배달', method: '현대' } });
  const m = core.ocrMerge([v('동대문떡볶이철산점', '2027-12-04', '서연'), v('동대문떡볶이', '2027-12-04', '서연')], h);
  assert.equal(m.date, '2026-12-04', '1월에 읽은 12월 알림은 작년');
  assert.equal(m.check.date, false);
  assert.equal(m.payer, '서연');
  assert.equal(m.store, '동대문떡볶이');
  assert.equal(m.total, 13500);
  // 목록에 없는 이름은 무시
  assert.equal(core.ocrMerge([v('a', '2026-12-04', '홍길동')], h).payer, '');
});

test('탭 제목 줄 위치 기억: 다시 훑지 않되, 제목 줄이 옮겨지거나 탭이 바뀌면 다시 찾기', () => {
  const sh = makeSheet();
  const env = loadScript([sh], { PIN: '1234' });
  const load = () => env.post({ action: 'data', pin: '1234' });
  load();
  load(); // 앱설정·자산기록 탭이 생긴 뒤 기억
  const before = load().data.months[0].rows.length;
  // 제목 줄과 내역을 한 줄 아래로 옮김
  sh.insertRowBefore ? sh.insertRowBefore(1) : null;
  const grid = [];
  for (let r = 1; r <= 12; r++) {
    grid.push([]);
    for (let c = K; c < K + 8; c++) grid[r - 1].push(sh.get(r, c));
  }
  grid.forEach((row, i) => row.forEach((v, j) => sh.set(i + 2, K + j, v)));
  for (let c = K; c < K + 8; c++) sh.set(1, c, '');
  const r = load();
  assert.ok(r.ok, r.error);
  assert.equal(r.data.months[0].rows.length, before, '옮긴 제목 줄도 찾음');
});

test('가격표 읽기: 두 무료 모델이 맞춘 숫자로 단가 계산, 시트는 그대로 / 품목기록은 새 탭에만 덧붙이기', () => {
  const core = require('../sheet/core.js');
  // 단가 계산: 2+1, 할인가, L 단위, 묶음
  assert.deepEqual(core.tagUnit({ price: 12900, promoPrice: null, promo: '2+1', size: 2600, unit: 'ml', pack: 1 }), { pay: 25800, get: 3, perPack: 8600, per: 330.8, perLabel: '100ml당' });
  const water = core.tagParse('{"size":"2","unit":"L","pack":6,"price":6480,"promo_price":5980,"promo":"없음"}');
  assert.equal(water.size, 2000);
  assert.equal(water.promo, '', '행사 글자가 아니면 비움');
  assert.equal(core.tagUnit(water).per, 49.8, '할인가 기준');
  assert.equal(core.tagParse('{"size":"1.8","unit":"L","price":4980}').size, 1800, '소수점 L');
  assert.equal(core.tagUnit(core.tagParse('{"unit":"개","pack":5,"price":4500,"promo":"1+1"}')).per, 450, '라면 5입 1+1 → 1개당');

  const sh = makeSheet();
  const props = { PIN: '1234', OPENROUTER_KEY: 'sk-or-v1-good0000000' };
  const net = { up: true };
  const tag = (price) => JSON.stringify({ name: '다우니 실내건조 2.6L', base_name: '다우니 섬유유연제', brand: '다우니', size: 2600, unit: 'ml', pack: 1, price, promo_price: 0, promo: '2+1', store: '' });
  net.openrouter = (url, opts) => {
    if (url.endsWith('/models')) return { code: 200, body: { data: ['nvidia/a-vl:free', 'qwen/b:free', 'meta/c:free'].map((id) => ({ id, architecture: { input_modalities: ['image'] } })) } };
    const body = JSON.parse(opts.payload);
    assert.match(body.messages[0].content[0].text, /가격표/);
    return { code: 200, body: { choices: [{ message: { content: tag(body.model === 'meta/c:free' ? 1290 : 12900) } }] } };
  };
  const env = loadScript([sh], props, net);
  const p = (b) => env.post({ pin: '1234', ...b });
  const before = JSON.stringify([sh.grid, sh.formulas, env.ss.sheets.length]);
  const r = p({ action: 'ocr.priceTag', image: 'abc', hints: {} });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.merged.price, 12900, '두 모델이 맞춘 숫자');
  assert.equal(r.result.merged.check, false);
  assert.equal(r.result.unit.perPack, 8600);
  assert.equal(JSON.stringify([sh.grid, sh.formulas, env.ss.sheets.length]), before, '가격표 읽기는 시트를 건드리지 않음');
  // 품목기록: 새 탭에만, 아래로 덧붙이기
  let w = p({ action: 'items.add', rows: [{ date: '2026-12-09', store: '이마트', name: '=다우니', baseName: '다우니 섬유유연제', size: 2600, unit: 'ml', pack: 1, amount: 12900, promo: '2+1', perPack: 8600, per: 330.8, perLabel: '100ml당', source: '가격표', who: '민준' }] });
  assert.ok(w.ok, w.error);
  w = p({ action: 'items.add', rows: [{ date: '2026-12-09', name: '우유', amount: 2980, source: '가격표' }] });
  const it = env.ss.getSheetByName('품목기록');
  assert.ok(it, '품목기록 탭');
  assert.equal(it.get(1, 1), '날짜');
  assert.equal(it.get(2, 3), "'=다우니", '수식으로 안 들어감');
  assert.equal(it.get(2, 13), '330.8원/100ml');
  assert.equal(it.get(3, 3), '우유', '아래에 덧붙임');
  assert.equal(JSON.stringify([sh.grid, sh.formulas]), JSON.stringify(JSON.parse(before).slice(0, 2)), '가계부 탭은 그대로');
});

test('품목 기록: 지출 줄에 안 보이는 꼬리표 → 줄이 밀리거나 내용이 바뀌어도 찾기, 가계부 칸 값은 그대로', () => {
  const core = require('../sheet/core.js');
  // 내용에서 나누기
  assert.deepEqual(
    core.memoToItems('로션150ml(20.4)+공청필터1개(15.3)', 35700).map((i) => [i.name, i.size, i.unit, i.qty, i.amount]),
    [['로션', 150, 'ml', 1, 20400], ['공청필터', null, '개', 1, 15300]],
  );
  assert.deepEqual(core.memoToItems('우유1L×2+계란30구(8.9)', 14000).map((i) => [i.name, i.size, i.qty, i.amount]), [['우유', 1000, 2, 5100], ['계란30구', 30, 1, 8900]], '빠진 금액은 나머지로');
  assert.deepEqual(core.memoToItems('쿠팡 휴지 30롤', 23900).map((i) => [i.name, i.qty, i.amount]), [['쿠팡 휴지 30롤', 1, 23900]]);

  const sh = makeSheet();
  const props = { PIN: '1234', ANTHROPIC_KEY: 'sk-ant-api03-good000000', OCR_DAILY_LIMIT: '1' };
  const net = { up: true };
  net.anthropic = (url, opts) => {
    const body = JSON.parse(opts.payload);
    assert.match(body.messages[0].content[1].text, /주문 내역/);
    const items = [
      { name: '다우니 2.6L', base_name: '다우니 섬유유연제', brand: '다우니', size: 2600, unit: 'ml', qty: 3, amount: 25800 },
      { name: '서울우유 1L', base_name: '서울우유 흰우유', brand: '서울우유', size: 1000, unit: 'ml', qty: 2, amount: 5960 },
    ];
    return { code: 200, body: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ items }) }] } };
  };
  const env = loadScript([sh], props, net);
  const p = (b) => env.post({ pin: '1234', ...b });
  const rowOf = (d, memo) => d.months.flatMap((m) => m.rows).find((r) => r.memo === memo);
  let data = p({ action: 'data' }).data;
  let chicken = rowOf(data, '자담치킨(22)');
  const ref = (r) => ({ sheet: r.sheet, row: r.row, expect: { major: r.major, minor: r.minor, memo: r.memo }, entry: { date: r.date, amount: r.amount, memo: r.memo } });

  // 사진에서 품목 읽기: 시트 안 건드림, 하루 횟수에 안 들어감
  let r = p({ action: 'ocr.items', image: 'abc' });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.items.length, 2);
  assert.equal(r.result.items[0].qty, 3);
  assert.ok(p({ action: 'ocr.items', image: 'abc' }).ok, '하루 1번 제한이어도 품목 읽기는 됨');

  const before = JSON.stringify([sh.grid, sh.formulas]);
  r = p({ action: 'items.attach', ...ref(chicken), rows: r.result.items.map((it) => ({ ...it, date: chicken.date, store: '자담치킨', source: '영수증', who: '민준' })) });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.items.length, 2);
  assert.equal(JSON.stringify([sh.grid, sh.formulas]), before, '가계부 칸 값은 그대로');
  assert.equal(sh.meta.length, 1, '꼬리표 하나');
  assert.equal(sh.meta[0].row, chicken.row);
  const it = env.ss.getSheetByName('품목기록');
  assert.equal(it.get(1, 17), '지출');
  assert.equal(it.get(2, 16), sh.meta[0].value);
  assert.equal(it.get(2, 17), `${chicken.date}|22000|자담치킨(22)`);

  // 앱이 위에 지출을 끼워 넣어 칸이 밀려도 꼬리표가 따라감
  p({ action: 'add', entry: { date: '2026-12-01', major: '생활비', minor: '식비', memo: '떡', amount: 3000, payer: '민준', method: '국민' } });
  data = p({ action: 'data' }).data;
  chicken = rowOf(data, '자담치킨(22)');
  assert.equal(sh.meta[0].row, chicken.row, '꼬리표가 밀린 줄을 따라감');
  r = p({ action: 'items.forRow', ...ref(chicken) });
  assert.equal(r.result.items.length, 2);
  assert.ok(r.result.tagged);
  // 앱이 한 번에 받아 두는 목록: 품목 전체 + 꼬리표 위치
  r = p({ action: 'items.index' }).result;
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.tags, [{ sheet: sh.name, row: chicken.row, id: sh.meta[0].value }]);
  assert.equal(r.main, sh.name);

  // 시트에서 내용을 바꿔도(날짜·금액은 그대로) 꼬리표로 찾음
  sh.set(chicken.row, K + 3, '자담치킨 반반');
  data = p({ action: 'data' }).data;
  chicken = rowOf(data, '자담치킨 반반');
  assert.equal(p({ action: 'items.forRow', ...ref(chicken) }).result.items.length, 2);

  // 꼬리표가 엉뚱한 줄로 가 있으면 믿지 않음 → 다른 지출에는 안 보이고, 원래 지출은 내용으로 다시 찾음
  const pizza = rowOf(data, '피자(25)');
  sh.meta[0].row = pizza.row;
  assert.equal(p({ action: 'items.forRow', ...ref(pizza) }).result.items.length, 0, '어긋난 꼬리표는 무시');
  sh.set(chicken.row, K + 3, '자담치킨(22)');
  data = p({ action: 'data' }).data;
  chicken = rowOf(data, '자담치킨(22)');
  assert.equal(p({ action: 'items.forRow', ...ref(chicken) }).result.items.length, 2, '꼬리표 없어도 날짜·금액·내용으로');

  // 품목 고치기·지우기 (그 사이 바뀌었으면 거절)
  const first = p({ action: 'items.forRow', ...ref(chicken) }).result.items[0];
  r = p({ action: 'items.update', ...ref(chicken), r: first.r, expect: { name: first.name, amount: first.amount }, fields: { ...first, qty: 4, amount: 34400 } });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.items[0].qty, 4);
  assert.ok(!p({ action: 'items.delete', ...ref(chicken), r: first.r, expect: { name: first.name, amount: first.amount } }).ok, '그 사이 바뀌었으면 거절');
  r = p({ action: 'items.delete', ...ref(chicken), r: first.r, expect: { name: first.name, amount: 34400 } });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.items.length, 1);

  // 앱에서 지출을 지우면 그 줄의 꼬리표도 지우고, 아래 줄 꼬리표는 한 칸 위로
  const tagged = rowOf(data, '피자(25)');
  assert.equal(sh.meta[0].row, tagged.row);
  const above = data.months.flatMap((m) => m.rows).find((x) => x.row === tagged.row - 1);
  p({ action: 'delete', sheet: above.sheet, row: above.row, expect: { major: above.major, minor: above.minor, memo: above.memo } });
  assert.equal(sh.meta[0].row, tagged.row - 1, '위 줄을 지우면 꼬리표도 한 칸 위로');
  const pz = rowOf(p({ action: 'data' }).data, '피자(25)');
  p({ action: 'delete', sheet: pz.sheet, row: pz.row, expect: { major: pz.major, minor: pz.minor, memo: pz.memo } });
  assert.equal(sh.meta.length, 0, '지운 줄의 꼬리표는 사라짐');
  assert.equal(it.getLastRow(), 2, '품목 기록은 남음');
});

test('품목 종류: 기본 목록 탭, 목록 이름으로 맞추기, 새 종류 덧붙이기, 이름만으로 종류 붙이기, 기준가', () => {
  const core = require('../sheet/core.js');
  const seed = core.kindSeed();
  assert.equal(seed.length, 83);
  const g = (n) => (core.kindGuess(n, seed) || {}).name;
  assert.equal(g('샴푸'), '샴푸');
  assert.equal(g('휴지'), '화장지', '비슷한 이름');
  assert.equal(g('다우니 섬유유연제 2.6L'), '섬유유연제', '이름 안에 든 종류');
  assert.equal(g('세탁세제 액체'), '세탁세제(액체)', '띄어쓰기·괄호 무시');
  assert.equal(g('비타민'), undefined);

  // 단위 가격 · 기준가 (3번 이상 샀을 때만 ✅)
  const buy = (date, amount, size, qty = 1) => ({ kind: '세탁세제(액체)', date, amount, size, unit: 'ml', qty, pack: 1, r: 1 });
  let st = core.kindStats([buy('2026-11-01', 8100, 2000), buy('2026-10-01', 12000, 2000)], '세탁세제(액체)', '100ml', '2026-12-09');
  assert.equal(st.n, 2);
  assert.equal(st.min.per, 405);
  assert.equal(st.good, null, '두 번으로는 기준가 없음');
  const items = [buy('2026-11-01', 8100, 2000), buy('2026-10-01', 12000, 2000), buy('2026-09-01', 11000, 2000), buy('2026-08-01', 13000, 2000), buy('2025-01-01', 1000, 2000)];
  st = core.kindStats(items, '세탁세제(액체)', '100ml', '2026-12-09');
  assert.equal(st.n, 4, '1년 지난 건 빼고');
  assert.equal(st.median, 575);
  assert.ok(core.kindJudge(500, st).good);
  assert.equal(core.kindJudge(725, st).pct, 26);
  assert.ok(!core.kindJudge(725, st).good);
  assert.equal(core.itemPer({ amount: 23900, unit: '개', size: 30, qty: 1 }, '롤'), 23900 / 30, '개수 단위는 한 포장 개수로');
  assert.equal(core.tagPer({ price: 31900, size: 2200, unit: 'ml', pack: 2 }, '100ml'), 725);

  // 시트 스크립트
  const sh = makeSheet();
  const props = { PIN: '1234', ANTHROPIC_KEY: 'sk-ant-api03-good000000' };
  const net = { up: true };
  const asked = [];
  net.anthropic = (url, opts) => {
    const body = JSON.parse(opts.payload);
    assert.equal(typeof body.messages[0].content, 'string', '종류 붙이기는 글자만');
    assert.match(body.messages[0].content, /\[종류 목록\]/);
    const names = body.messages[0].content.split('[물건 이름]\n')[1].split('\n');
    asked.push(...names);
    const kinds = names.map((n, i) => (/비타민/.test(n) ? { i, kind: '비타민', kind_new: true, kind_unit: '개' } : { i, kind: '액체세제', kind_new: false, kind_unit: '100ml' }));
    return { code: 200, body: { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ kinds }) }] } };
  };
  const env = loadScript([sh], props, net);
  const p = (b) => env.post({ pin: '1234', ...b });

  // 이름만으로: 목록에서 찾은 건 AI에 안 물음
  let r = p({ action: 'items.classify', names: ['샴푸', '비타민C 1000', '퍼실 파워젤'] });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.result.kinds.map((k) => k.kind), ['샴푸', '비타민', '세탁세제(액체)'], 'AI 답도 목록 이름으로 맞춤');
  assert.deepEqual(asked.splice(0), ['0. 비타민C 1000', '1. 퍼실 파워젤']);
  assert.ok(r.result.kinds[1].kindNew);

  // 읽기만 했을 때는 탭을 만들지 않음
  let data = p({ action: 'data' }).data;
  const tabs = () => p({ action: 'items.index' }).result;
  assert.equal(tabs().kinds.length, 83);
  assert.ok(!env.ss.getSheetByName('품목종류'), '읽기만 해서는 탭을 안 만듦');

  // 품목 기록: 종류를 목록 이름으로, 새 종류는 품목종류 탭 맨 아래에
  const row = data.months.flatMap((m) => m.rows).find((x) => x.memo === '자담치킨(22)');
  const ref = { sheet: row.sheet, row: row.row, expect: { major: row.major, minor: row.minor, memo: row.memo }, entry: { date: row.date, amount: row.amount, memo: row.memo } };
  r = p({
    action: 'items.attach',
    ...ref,
    rows: [
      { date: row.date, name: '리큐 2L', baseName: '리큐', size: 2000, unit: 'ml', qty: 1, pack: 1, amount: 8900, kind: '액체세제', source: '영수증' },
      { date: row.date, name: '비타민C', baseName: '비타민C', size: 60, unit: '개', qty: 1, pack: 1, amount: 13100, kind: '비타민', kindNew: true, kindUnit: '개', source: '영수증' },
      { date: row.date, name: '옛날 품목', baseName: '옛날 품목', size: null, unit: '개', qty: 1, pack: 1, amount: 0, source: '내용' },
    ],
  });
  assert.ok(r.ok, r.error);
  assert.deepEqual(r.result.items.map((x) => x.kind), ['세탁세제(액체)', '비타민', '']);
  const idx = tabs();
  assert.equal(idx.kinds.length, 84);
  assert.deepEqual(idx.kinds[83], { group: '새 종류', name: '비타민', unit: '개', alias: [] });
  assert.equal(idx.unkinded, 1);

  // 두 분이 탭에서 이름을 바꾸면 그대로 따름 (예전 이름은 비슷한 이름에)
  const ksh = env.ss.getSheetByName('품목종류');
  assert.ok(ksh, '처음 기록할 때 탭이 생김');
  ksh.set(85, 2, '영양제');
  ksh.set(85, 4, '비타민');
  assert.equal(core.kindResolve('비타민', tabs().kinds).name, '영양제');

  // 예전 품목에 한 번에 종류 붙이기 ('종류' 칸만)
  r = p({ action: 'items.backfill' });
  assert.ok(r.ok, r.error);
  assert.equal(r.result.filled, 1);
  assert.equal(tabs().unkinded, 0);
});

console.log(`\n${pass}개 통과`);
console.log('\n최종 시트 (위 8줄):');
for (let r = 3; r <= 10; r++) console.log(' ', r, row(sh, r));

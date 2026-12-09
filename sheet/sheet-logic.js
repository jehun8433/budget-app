// 가계부 시트 기능 코드 (자동 생성: scripts/build-gs.cjs)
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
function ledgerBlocks(rows, yearHint) {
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
  // 탭 이름에 연도가 있으면 (예: '2027 지출내역') 그 연도
  if (yearHint) {
    blocks.forEach(function (b) {
      b.year = yearHint;
    });
    return blocks;
  }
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
function ledgerData(rows, limit, settings) {
  return ledgerDataBlocks(ledgerBlocks(rows), limit, settings);
}

function ledgerDataBlocks(blocks, limit, settings) {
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
  if (settings) {
    return {
      months: blocks.slice(0, limit || 13),
      categories: settings.categories,
      payers: settings.payers,
      methods: settings.methods,
      deductions: settings.deductions || [],
      budgets: settings.budgets || [],
      managed: true, // 앱설정 탭에서 관리 중
    };
  }
  return {
    months: blocks.slice(0, limit || 13),
    categories: cats,
    payers: payers,
    methods: methods,
    managed: false,
  };
}

function ledgerCompare(a, b) {
  return String(a).localeCompare(String(b), 'ko');
}

function ledgerLast(list) {
  return list.length ? list[list.length - 1] : null;
}

/**
 * 새 달 묶음을 맨 위에 만들기: 바로 위(최신) 달의 항목 구성을 복사, 금액·날짜는 비움
 * - 빈 줄(미리 만들어 둔 칸)과 고정 항목(내용에 금액 표기 없음)은 그대로 복사
 * - 그때그때 쓴 줄(내용에 '(22)' 같은 금액 표기)은 최근 3달 중 2달 이상 나온 분류만 빈 줄로 복사
 *   (재산세·선물처럼 가끔 쓰는 건 빼고, 식비·외식처럼 매달 쓰는 건 남김)
 */
function ledgerCreateMonth(adapter, blocks, newMonth, at) {
  var top = blocks[0];
  var recent = blocks.slice(0, 3);
  var monthsWith = function (major, minor) {
    return recent.filter(function (b) {
      return b.rows.some(function (r) {
        return r.major === major && r.minor === minor;
      });
    }).length;
  };
  var fixed = {};
  top.rows.forEach(function (r) {
    if (r.amount === null || !ledgerHasTag(r.memo)) fixed[[r.major, r.minor, r.payer, r.method].join('|')] = true;
  });
  var seen = {};
  var template = [];
  top.rows.forEach(function (r) {
    var oneOff = r.amount !== null && ledgerHasTag(r.memo);
    var combo = [r.major, r.minor, r.payer, r.method].join('|');
    if (oneOff && (fixed[combo] || monthsWith(r.major, r.minor) < 2)) return;
    var memo = ledgerHasTag(r.memo) ? '' : r.memo;
    var key = oneOff ? combo : combo + '|' + memo + '|' + r.row;
    if (seen[key]) return;
    seen[key] = true;
    template.push({ src: r, memo: memo });
  });
  var first = at;
  var n = template.length;
  if (!n) throw new Error('지난달에 복사할 항목이 없어요');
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
function ledgerAdd(adapter, e, history) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error('날짜 형식이 올바르지 않아요');
  if (!(e.amount > 0)) throw new Error('금액을 입력해 주세요');
  if (!e.major || !e.minor) throw new Error('분류를 선택해 주세요');
  var y = Number(e.date.slice(0, 4));
  var m = Number(e.date.slice(5, 7));
  var key = y * 12 + m;
  var blocks = ledgerBlocks(ledgerParse(adapter.read()), adapter.year);
  var find = function () {
    return blocks.filter(function (b) {
      return b.year === y && b.month === m;
    })[0];
  };
  var blk = find();
  var newMonth = false;
  if (!blk) {
    var top = blocks[0];
    if (top && key <= top.year * 12 + top.month) throw new Error(m + '월 줄이 시트에 없어서 넣을 수 없어요');
    // 지난달 구성을 복사할 원본: 다른 연도 탭까지 합친 기록 중 이 달보다 앞선 달들 (최신순)
    var src = (history || blocks).filter(function (b) {
      return b.year * 12 + b.month < key;
    });
    if (!src.length) throw new Error('복사할 지난달 항목이 없어요');
    ledgerCreateMonth(adapter, src, m, top ? top.rows[0].row : adapter.firstRow());
    newMonth = true;
    blocks = ledgerBlocks(ledgerParse(adapter.read()), adapter.year);
    blk = find() || blocks[0];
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

  // ③ 새 줄: 같은 소분류 아래 → 같은 대분류 끝 → 가나다 순서상 앞 대분류 끝 → 그 달 맨 위
  var anchor =
    ledgerLast(same) ||
    ledgerLast(
      blk.rows.filter(function (r) {
        return r.major === e.major;
      }),
    ) ||
    ledgerLast(
      blk.rows.filter(function (r) {
        return ledgerCompare(r.major, e.major) < 0;
      }),
    );
  var at, formatFrom;
  if (anchor) {
    at = anchor.row + 1;
    adapter.insertRows(at, 1);
    formatFrom = anchor.row;
  } else {
    at = blk.rows[0].row;
    adapter.insertRows(at, 1);
    formatFrom = at + 1;
  }
  adapter.copyFormat(formatFrom, at, 1);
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


/* ===== 앱설정 (분류·결제자·결제수단 목록) ===== */

/** 시트 내역에서 목록 만들기 (앱설정 탭이 처음 생길 때) */
function ledgerSettingsFromRows(rows) {
  var cats = {};
  var payers = [];
  var methods = [];
  rows.forEach(function (r) {
    if (r.month === null) return;
    if (r.major) {
      cats[r.major] = cats[r.major] || [];
      if (r.minor && cats[r.major].indexOf(r.minor) < 0) cats[r.major].push(r.minor);
    }
    if (r.payer && r.payer !== '-' && payers.indexOf(r.payer) < 0) payers.push(r.payer);
    if (r.method && r.method !== '-' && methods.indexOf(r.method) < 0) methods.push(r.method);
  });
  var majors = Object.keys(cats).sort(ledgerCompare);
  return {
    categories: majors.map(function (m) {
      return { major: m, minors: cats[m].slice().sort(ledgerCompare) };
    }),
    payers: payers,
    methods: methods,
  };
}

/** 목록 바꾸기. op = {op:'add'|'remove', kind:'category'|'payer'|'method', major, minor, name} */
function ledgerSettingsApply(st, op) {
  var name = ledgerStr(op.name);
  var major = ledgerStr(op.major);
  var minor = ledgerStr(op.minor);
  var next = {
    categories: st.categories.map(function (c) {
      return { major: c.major, minors: c.minors.slice() };
    }),
    payers: st.payers.slice(),
    methods: st.methods.slice(),
    deductions: (st.deductions || []).slice(),
    budgets: (st.budgets || []).slice(),
  };
  var find = function (m) {
    return next.categories.filter(function (c) {
      return c.major === m;
    })[0];
  };
  if (op.kind === 'category') {
    if (!major) throw new Error('대분류 이름을 적어 주세요');
    var c = find(major);
    if (op.op === 'add') {
      if (!c) {
        c = { major: major, minors: [] };
        next.categories.push(c);
      } else if (!minor) throw new Error("'" + major + "'은(는) 이미 있어요");
      if (minor) {
        if (c.minors.indexOf(minor) >= 0) throw new Error("'" + minor + "'은(는) 이미 있어요");
        c.minors.push(minor);
        c.minors.sort(ledgerCompare);
      }
      next.categories.sort(function (a, b) {
        return ledgerCompare(a.major, b.major);
      });
    } else {
      if (!c) throw new Error("'" + major + "'이(가) 없어요");
      if (minor) c.minors = c.minors.filter(function (x) {
        return x !== minor;
      });
      else next.categories = next.categories.filter(function (x) {
        return x.major !== major;
      });
    }
    return next;
  }
  if (op.kind === 'budget') {
    var cur = (st.budgets || []).slice();
    var keyOf = function (b) {
      return b.major + '|' + (b.minor || '');
    };
    if (op.op === 'replace') {
      next.budgets = (op.items || [])
        .map(function (b) {
          return { major: ledgerStr(b.major), minor: ledgerStr(b.minor), amount: ledgerNum(b.amount) };
        })
        .filter(function (b) {
          return b.major && b.amount !== null && b.amount > 0;
        });
      return next;
    }
    if (!major) throw new Error('대분류를 골라 주세요');
    var k = major + '|' + minor;
    next.budgets = cur.filter(function (b) {
      return keyOf(b) !== k;
    });
    if (op.op === 'add') {
      var amt = ledgerNum(op.amount);
      if (amt === null || amt <= 0) throw new Error('예산 금액을 적어 주세요');
      var idx = cur.map(keyOf).indexOf(k);
      var item = { major: major, minor: minor, amount: amt };
      if (idx >= 0) next.budgets.splice(Math.min(idx, next.budgets.length), 0, item);
      else next.budgets.push(item);
    }
    return next;
  }
  if (op.kind === 'deduction') {
    var person = ledgerStr(op.person);
    if (!person || !name) throw new Error('사람과 항목 이름을 적어 주세요');
    next.deductions = (st.deductions || []).filter(function (d) {
      return !(d.person === person && d.item === name);
    });
    if (op.op === 'add') {
      var amount = ledgerNum(op.amount);
      if (amount === null) throw new Error('금액을 적어 주세요');
      next.deductions.push({ person: person, item: name, amount: amount });
    }
    return next;
  }
  var key = op.kind === 'payer' ? 'payers' : op.kind === 'method' ? 'methods' : null;
  if (!key) throw new Error('알 수 없는 목록이에요');
  if (!name) throw new Error('이름을 적어 주세요');
  if (op.op === 'add') {
    if (next[key].indexOf(name) >= 0) throw new Error("'" + name + "'은(는) 이미 있어요");
    next[key].push(name);
  } else {
    next[key] = next[key].filter(function (x) {
      return x !== name;
    });
  }
  return next;
}

/* ===== 다른 탭: 수입 · 토스 이체 · 자금현황 · 경조사 =====
 * wb(워크북 어댑터):
 *   grid(sheet)      → 값 2차원 배열 (날짜는 'YYYY-MM-DD' 문자열), 탭이 없으면 null
 *   formulas(sheet)  → 수식 2차원 배열 ('' = 수식 없음)
 *   write(sheet, r, c, v), deleteCells(sheet, r, c, nr, nc)   (r, c는 1부터)
 */
var LEDGER_GAP = 10; // 표 중간에 이만큼까지의 빈 줄은 건너뛰고 계속 읽음

var LEDGER_TABLES = {
  income: { sheet: 'asset', headers: ['월', '대분류', '소분류', '내용', '금액', '일자', '비고'], keys: ['month', 'major', 'person', 'memo', 'amount', 'date', 'note'] },
  transfer: { sheet: 'asset', headers: ['월', '이체자', '이체금액', '이체일자', '비고'], keys: ['month', 'who', 'amount', 'date', 'note'] },
  event: { sheet: 'event', headers: ['구분', '관계', '성함', '대분류', '소분류', '금액', '일자', 'Remark'], keys: ['kind', 'relation', 'name', 'major', 'minor', 'amount', 'date', 'remark'] },
  parent: { sheet: 'event', headers: ['구분', '성함', '대분류', '소분류', '금액', '일자', 'Remark'], keys: ['kind', 'name', 'major', 'minor', 'amount', 'date', 'remark'] },
  // 자산기록 탭: 달마다 총자금 기록 (추이 그래프용, 앱이 자동으로 씀)
  snapshot: { sheet: 'snap', headers: ['월', '총자금', '총대출', '기록일'], keys: ['ym', 'total', 'loan', 'date'] },
  // 지출내역 탭 A~H열: 상품권으로 산 것
  voucher: { sheet: 'ledger', headers: ['월', '대분류', '소분류', '내용', '금액', '결제일자', '사용자', '상품권명'], keys: ['month', 'major', 'minor', 'memo', 'amount', 'date', 'user', 'brand'] },
};

function ledgerCell(grid, r, c) {
  var row = grid[r - 1];
  return row ? row[c - 1] : '';
}

function ledgerFindText(grid, text, fromRow, col) {
  for (var r = fromRow || 1; r <= grid.length; r++) {
    var row = grid[r - 1] || [];
    for (var c = col || 1; c <= (col || row.length); c++) {
      if (ledgerStr(row[c - 1]) === text) return { r: r, c: c };
    }
  }
  return null;
}

function ledgerFindHeader(grid, headers) {
  for (var r = 1; r <= grid.length; r++) {
    var row = grid[r - 1] || [];
    for (var c = 1; c + headers.length - 1 <= row.length; c++) {
      var ok = true;
      for (var i = 0; i < headers.length && ok; i++) ok = ledgerStr(row[c - 1 + i]) === headers[i];
      if (ok) return { r: r, c: c };
    }
  }
  return null;
}

/** '2026-08', '2026-08-01', '2026. 8' → '2026-08' */
function ledgerYm(v) {
  var m = ledgerStr(v).match(/(\d{4})\D+(\d{1,2})/);
  return m ? m[1] + '-' + ('0' + m[2]).slice(-2) : '';
}

function ledgerDateStr(v) {
  var s = ledgerStr(v);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}

function ledgerTable(wb, key, names) {
  var spec = LEDGER_TABLES[key];
  var sheet = names[spec.sheet];
  if (!sheet) return null;
  var grid = wb.grid(sheet);
  if (!grid) return null;
  var h = ledgerFindHeader(grid, spec.headers);
  if (!h) return null;
  // 위에서부터 읽되, 중간의 빈 줄은 건너뜀 (빈 줄이 LEDGER_GAP줄 넘게 이어지면 표가 끝난 것으로 봄)
  var rows = [];
  var blank = 0;
  var last = h.r; // 마지막으로 내용이 있던 줄 → 새 기록은 그 바로 아래
  for (var r = h.r + 1; r <= grid.length; r++) {
    var cells = spec.headers.map(function (_, i) {
      return ledgerCell(grid, r, h.c + i);
    });
    if (cells.every(function (v) { return ledgerStr(v) === ''; })) {
      if (++blank > LEDGER_GAP) break;
      continue;
    }
    blank = 0;
    last = r;
    var rec = { row: r };
    spec.keys.forEach(function (k, i) {
      rec[k] =
        k === 'month' || k === 'amount' || k === 'total' || k === 'loan'
          ? ledgerNum(cells[i])
          : k === 'date'
            ? ledgerDateStr(cells[i])
            : k === 'ym'
              ? ledgerYm(cells[i])
              : ledgerStr(cells[i]);
    });
    rows.push(rec);
  }
  return { key: key, sheet: sheet, spec: spec, h: h, rows: rows, last: last };
}

function ledgerTableRecordValues(t, rec) {
  return t.spec.keys.map(function (k) {
    var v = rec[k];
    return v === null || v === undefined ? '' : v;
  });
}

function ledgerTableAdd(wb, names, key, rec) {
  var t = ledgerTable(wb, key, names);
  if (!t) throw new Error("'" + LEDGER_TABLES[key].headers.join(' | ') + "' 표를 찾지 못했어요");
  var row = t.last + 1; // 진짜 맨 아래 (중간 빈 줄은 그대로 둠)
  ledgerTableRecordValues(t, rec).forEach(function (v, i) {
    wb.write(t.sheet, row, t.h.c + i, v);
  });
  return { row: row, action: 'insert', newMonth: false };
}

function ledgerTableCheck(t, row, expect) {
  var cur = t && t.rows.filter(function (x) { return x.row === row; })[0];
  var same =
    cur &&
    Object.keys(expect || {}).every(function (k) {
      return String(cur[k] === null ? '' : cur[k]) === String(expect[k] === null ? '' : expect[k]);
    });
  if (!same) throw new Error('그 사이 시트 내용이 바뀌었어요. 새로고침 후 다시 해 주세요.');
  return cur;
}

function ledgerTableUpdate(wb, names, key, row, expect, rec) {
  var t = ledgerTable(wb, key, names);
  ledgerTableCheck(t, row, expect);
  t.spec.keys.forEach(function (k, i) {
    if (k in rec) wb.write(t.sheet, row, t.h.c + i, rec[k] === null || rec[k] === undefined ? '' : rec[k]);
  });
  return { row: row, action: 'update', newMonth: false };
}

function ledgerTableDelete(wb, names, key, row, expect) {
  var t = ledgerTable(wb, key, names);
  ledgerTableCheck(t, row, expect);
  wb.deleteCells(t.sheet, row, t.h.c, 1, t.spec.headers.length);
  return { row: row, action: 'delete', newMonth: false };
}

/** 수식이 없거나 숫자 계산식(=14000000+370000)이면 앱에서 고쳐도 되는 칸 */
function ledgerEditable(formula) {
  var f = ledgerStr(formula);
  return f === '' || /^=[\d+\-*/().,\s]+$/.test(f);
}

/** 자금현황 블록: [자금현황] → **총자금** 줄(현재·목표) → 사람 이름 줄 → 항목들 → **총대출** */
function ledgerAssets(wb, names) {
  var sheet = names.asset;
  var g = wb.grid(sheet);
  if (!g) return null;
  var f = wb.formulas(sheet) || [];
  var a = ledgerFindText(g, '[자금현황]');
  if (!a) return null;
  var c0 = a.c;
  var tot = ledgerFindText(g, '**총자금**', a.r, c0);
  if (!tot) return null;
  var curCol = 0;
  var tgtCol = 0;
  var tgtLabel = '';
  for (var c = c0 + 1; c <= c0 + 6; c++) {
    var label = ledgerStr(ledgerCell(g, tot.r, c));
    if (label === '현재') curCol = c;
    if (label.indexOf('목표') >= 0) {
      tgtCol = c;
      tgtLabel = label;
    }
  }
  var current = curCol ? ledgerNum(ledgerCell(g, tot.r + 1, curCol)) : null;
  // 그 밖의 칸 중 "('26.8월)"처럼 시점이 적힌 칸 → 과거 총자금 기록
  var history = [];
  for (var hc = c0 + 1; hc <= c0 + 6; hc++) {
    var hl = ledgerStr(ledgerCell(g, tot.r, hc));
    var hm = hl.match(/'?(\d{2})\.\s*(\d{1,2})\s*월/);
    var hv = ledgerNum(ledgerCell(g, tot.r + 1, hc));
    if (hc !== curCol && hc !== tgtCol && hm && hv !== null) history.push({ ym: '20' + hm[1] + '-' + ('0' + hm[2]).slice(-2), label: hl, total: hv });
  }
  var target = tgtCol ? ledgerNum(ledgerCell(g, tot.r + 1, tgtCol)) : null;
  // 사람 이름 줄
  var pr = tot.r + 2;
  while (pr <= tot.r + 6 && !(ledgerStr(ledgerCell(g, pr, c0)) === '' && ledgerStr(ledgerCell(g, pr, c0 + 1)) && ledgerStr(ledgerCell(g, pr, c0 + 2)))) pr++;
  if (pr > tot.r + 6) return null;
  var people = [ledgerStr(ledgerCell(g, pr, c0 + 1)), ledgerStr(ledgerCell(g, pr, c0 + 2))];
  var items = [];
  var r = pr + 1;
  for (; r <= g.length; r++) {
    var name = ledgerStr(ledgerCell(g, r, c0));
    if (!name || name.charAt(0) === '*') break;
    items.push({
      row: r,
      name: name,
      place: ledgerStr(ledgerCell(g, r, c0 + 3)),
      values: [1, 2].map(function (k) {
        var raw = ledgerCell(g, r, c0 + k);
        return { col: c0 + k, value: ledgerNum(raw), text: ledgerStr(raw), editable: ledgerEditable(ledgerCell(f, r, c0 + k)) };
      }),
    });
  }
  var loans = [];
  var loanTotal = null;
  var lt = ledgerFindText(g, '**총대출**', r, c0);
  if (lt) {
    for (var c2 = c0 + 1; c2 <= c0 + 4 && loanTotal === null; c2++) loanTotal = ledgerNum(ledgerCell(g, lt.r, c2));
    for (var lr = lt.r + 1; lr <= g.length; lr++) {
      var ln = ledgerStr(ledgerCell(g, lr, c0));
      if (!ln || ln.charAt(0) === '*') break;
      var desc = ledgerStr(ledgerCell(g, lr, c0 + 1));
      var rate = desc.match(/([\d.]+)\s*%/);
      loans.push({ row: lr, name: ln, desc: desc, amount: ledgerNum(ledgerCell(g, lr, c0 + 2)), rate: rate ? Number(rate[1]) : null });
    }
  }
  return { sheet: sheet, people: people, current: current, target: target, targetLabel: tgtLabel, items: items, loans: loans, loanTotal: loanTotal, history: history };
}

function ledgerAssetSet(wb, names, row, col, value, expectName) {
  var as = ledgerAssets(wb, names);
  var item = as && as.items.filter(function (x) { return x.row === row; })[0];
  if (!item || item.name !== expectName) throw new Error('그 사이 시트 내용이 바뀌었어요. 새로고침 후 다시 해 주세요.');
  var cell = item.values.filter(function (v) { return v.col === col; })[0];
  if (!cell) throw new Error('고칠 수 없는 칸이에요');
  if (!cell.editable) throw new Error('이 칸은 시트 수식으로 자동 계산돼요');
  wb.write(as.sheet, row, col, value === null ? '-' : value);
  return { row: row, action: 'update', newMonth: false };
}

/**
 * 잔액 칸에 금액 더하기/빼기. 지금 쓰시는 방식처럼 수식 뒤에 덧붙여 내역이 남게 함
 *   505000 → =505000-30000,  =505000+82820 → =505000+82820-30000,  '-' → =30000
 */
function ledgerAssetAdjust(wb, names, row, col, delta, expectName) {
  var as = ledgerAssets(wb, names);
  var item = as && as.items.filter(function (x) { return x.row === row; })[0];
  if (!item || item.name !== expectName) throw new Error('그 사이 시트 내용이 바뀌었어요. 새로고침 후 다시 해 주세요.');
  var cell = item.values.filter(function (v) { return v.col === col; })[0];
  if (!cell) throw new Error('바꿀 수 없는 칸이에요');
  if (!cell.editable) throw new Error('이 칸은 시트 수식으로 자동 계산돼서 바꿀 수 없어요');
  var d = Math.round(Number(delta));
  if (!d) throw new Error('금액을 적어 주세요');
  var f = ledgerStr((wb.formulas(as.sheet) || [])[row - 1] ? wb.formulas(as.sheet)[row - 1][col - 1] : '');
  var base = f ? f.slice(1) : cell.value !== null ? String(cell.value) : '';
  var part = (d < 0 ? '-' : '+') + Math.abs(d);
  var next = base ? '=' + base + part : '=' + (d < 0 ? '-' : '') + Math.abs(d);
  wb.writeFormula(as.sheet, row, col, next);
  return { row: row, action: 'update', newMonth: false };
}

/**
 * 자산기록: 이번 달 총자금이 기록과 다르면 이번 달 줄을 쓰거나 고침 + 자금현황의 과거 시점 칸도 처음 한 번 옮겨 둠
 * 반환: 기록 목록 (오래된 순)
 */
function ledgerSnapshotSync(wb, names, assets, todayStr) {
  if (!names.snap) return [];
  var t = ledgerTable(wb, 'snapshot', names);
  if (!t) return [];
  var ym = todayStr.slice(0, 7);
  var has = function (y) {
    return t.rows.filter(function (r) {
      return r.ym === y;
    })[0];
  };
  var changed = false;
  (assets && assets.history ? assets.history : []).forEach(function (h) {
    if (!has(h.ym)) {
      ledgerTableAdd(wb, names, 'snapshot', { ym: h.ym, total: h.total, loan: '', date: '' });
      changed = true;
      t = ledgerTable(wb, 'snapshot', names);
    }
  });
  if (assets && assets.current !== null) {
    var cur = has(ym);
    if (!cur) {
      ledgerTableAdd(wb, names, 'snapshot', { ym: ym, total: assets.current, loan: assets.loanTotal === null ? '' : assets.loanTotal, date: todayStr });
      changed = true;
    } else if (cur.total !== assets.current || (assets.loanTotal !== null && cur.loan !== assets.loanTotal)) {
      ledgerTableUpdate(wb, names, 'snapshot', cur.row, { ym: ym }, { total: assets.current, loan: assets.loanTotal === null ? '' : assets.loanTotal, date: todayStr });
      changed = true;
    }
  }
  if (changed) t = ledgerTable(wb, 'snapshot', names);
  return t.rows
    .filter(function (r) {
      return r.ym && r.total !== null;
    })
    .sort(function (a, b) {
      return a.ym < b.ym ? -1 : 1;
    })
    .map(function (r) {
      return { ym: r.ym, total: r.total, loan: r.loan };
    });
}

/** 경조사 탭의 [양가 부모님 용돈 기준] 표 */
function ledgerParentBudget(wb, names) {
  var g = wb.grid(names.event);
  if (!g) return null;
  var a = ledgerFindText(g, '[양가 부모님 용돈 기준]');
  if (!a) return null;
  var people = [ledgerStr(ledgerCell(g, a.r, a.c + 1)), ledgerStr(ledgerCell(g, a.r, a.c + 2))];
  var rows = [];
  for (var r = a.r + 1; r <= g.length; r++) {
    var label = ledgerStr(ledgerCell(g, r, a.c));
    if (!label) break;
    rows.push({ label: label, values: [ledgerNum(ledgerCell(g, r, a.c + 1)), ledgerNum(ledgerCell(g, r, a.c + 2))] });
    if (label === '총') break;
  }
  return { people: people, rows: rows };
}

/** 지출내역 탭 [예상지출] 표에서 사람별 고정 차감(용돈·저축) 뽑기 → 정산 기본값 */
function ledgerPlanDeductions(grid) {
  var out = [];
  if (!grid) return out;
  var a = ledgerFindText(grid, '[예상지출]');
  if (!a) return out;
  var c0 = a.c;
  var ff = { kind: '', payer: '', major: '' };
  for (var r = a.r + 2; r <= Math.min(grid.length, a.r + 60); r++) {
    var kind = ledgerStr(ledgerCell(grid, r, c0));
    if (/^(월지출|월저축|총)/.test(kind)) {
      ff = { kind: '', payer: '', major: '' };
      continue;
    }
    if (kind) {
      ff.kind = kind;
      ff.payer = '';
      ff.major = '';
    }
    var payer = ledgerStr(ledgerCell(grid, r, c0 + 1));
    var major = ledgerStr(ledgerCell(grid, r, c0 + 3));
    if (payer) ff.payer = payer;
    if (major) ff.major = major;
    var minor = ledgerStr(ledgerCell(grid, r, c0 + 4));
    var amount = ledgerNum(ledgerCell(grid, r, c0 + 5));
    if (amount === null) continue;
    if (ff.major.indexOf('용돈') >= 0 && minor) out.push({ person: minor, item: '용돈', amount: amount });
    else if (ff.kind === '저축' && ff.payer && ff.payer !== '공동')
      out.push({ person: ff.payer, item: ff.major + (minor && minor !== '-' ? '(' + minor + ')' : ''), amount: amount });
  }
  return out;
}

/** 다른 탭 정보 모아서 읽기 */
function ledgerExtras(wb, names) {
  var income = ledgerTable(wb, 'income', names);
  var transfer = ledgerTable(wb, 'transfer', names);
  var event = ledgerTable(wb, 'event', names);
  var parent = ledgerTable(wb, 'parent', names);
  var voucher = null;
  (names.ledgers || [names.ledger]).forEach(function (n) {
    var t = n ? ledgerTable(wb, 'voucher', { ledger: n }) : null;
    if (!t) return;
    t.rows.forEach(function (r) {
      r.sheet = n;
    });
    voucher = voucher ? { rows: voucher.rows.concat(t.rows) } : t;
  });
  var uniq = function (list, key) {
    var out = [];
    list.forEach(function (x) {
      if (x[key] && out.indexOf(x[key]) < 0) out.push(x[key]);
    });
    return out;
  };
  return {
    income: income ? { rows: income.rows, majors: uniq(income.rows, 'major') } : null,
    transfers: transfer ? transfer.rows : null,
    vouchers: voucher ? voucher.rows : null,
    assets: ledgerAssets(wb, names),
    events: event || parent
      ? {
          events: event ? event.rows : [],
          parents: parent ? parent.rows : [],
          relations: event ? uniq(event.rows, 'relation') : [],
          eventMajors: event ? uniq(event.rows, 'major') : [],
          parentMajors: parent ? uniq(parent.rows, 'major') : [],
          budget: ledgerParentBudget(wb, names),
        }
      : null,
  };
}

/* ===== 연도별 지출 탭 =====
 * tab = {name, year(탭 이름의 연도 또는 null), adapter}
 */
function ledgerTabBlocks(tab) {
  var bl = ledgerBlocks(ledgerParse(tab.adapter.read()), tab.year);
  bl.forEach(function (b) {
    b.sheet = tab.name;
    b.rows.forEach(function (r) {
      r.sheet = tab.name;
    });
  });
  return bl;
}

/** 모든 탭의 달 묶음을 합쳐 최신순으로 */
function ledgerMerged(tabs) {
  var all = [];
  tabs.forEach(function (t) {
    all = all.concat(ledgerTabBlocks(t));
  });
  return all.sort(function (a, b) {
    return b.year * 12 + b.month - (a.year * 12 + a.month);
  });
}

/** 탭 연도: 이름의 연도, 없으면 내역의 가장 최근 연도 */
function ledgerTabYear(tab) {
  if (tab.year) return tab.year;
  var bl = ledgerTabBlocks(tab);
  return bl.length ? bl[0].year : null;
}

/** 최신 연도 탭이 앞에 오게 */
function ledgerSortTabs(tabs) {
  return tabs
    .map(function (t, i) {
      return { t: t, y: ledgerTabYear(t) || 0, i: i };
    })
    .sort(function (a, b) {
      return b.y - a.y || a.i - b.i;
    })
    .map(function (x) {
      return x.t;
    });
}

/** y년 지출을 넣을 탭 */
function ledgerTabFor(tabs, y) {
  var named = tabs.filter(function (t) {
    return t.year === y;
  })[0];
  if (named) return named;
  return (
    tabs.filter(function (t) {
      return !t.year && ledgerTabBlocks(t).some(function (b) {
        return b.year === y;
      });
    })[0] || null
  );
}

function ledgerTabByName(tabs, name) {
  if (!name) return tabs[0];
  var t = tabs.filter(function (x) {
    return x.name === name;
  })[0];
  if (!t) throw new Error("'" + name + "' 탭을 찾지 못했어요. 새로고침 후 다시 해 주세요.");
  return t;
}

function ledgerAddTabs(tabs, e) {
  var y = Number(String(e.date).slice(0, 4));
  var tab = ledgerTabFor(tabs, y);
  // 탭이 하나뿐이고 이름에 연도가 없으면(예전 방식) 그 탭에 계속 씀
  if (!tab && tabs.length === 1 && !tabs[0].year) tab = tabs[0];
  if (!tab) {
    var err = new Error(y + '년 지출 탭이 없어요. 전체 → 설정 → 새 연도 지출 만들기를 눌러 주세요.');
    err.code = 'NO_YEAR_TAB';
    throw err;
  }
  var r = ledgerAdd(tab.adapter, e, ledgerMerged(tabs));
  r.sheet = tab.name;
  return r;
}

/** 새 연도 탭(내역이 빈 탭)에 1월 묶음 만들기: 작년 마지막 달 구성을 복사 */
function ledgerSeedYear(tab, tabs) {
  var history = ledgerMerged(tabs).filter(function (b) {
    return b.year < tab.year;
  });
  if (!history.length) throw new Error('복사할 지난해 항목이 없어요');
  ledgerCreateMonth(tab.adapter, history, 1, tab.adapter.firstRow());
  return { row: tab.adapter.firstRow(), action: 'insert', newMonth: true, sheet: tab.name };
}

/* ===== 영수증 인식 (OCR) =====
 * 무료 AI 모델 두 개가 같은 영수증을 따로 읽고, 결과를 맞춰 봐요.
 * 두 모델이 같은 값을 내면 '확인됨', 다르면 '확인 필요'로 표시해요.
 */
// 2026-12 실제 영수증으로 시험한 순서: nemotron VL(3/3 정확) → particle(빠르지만 자주 붐빔) → nemotron nano(3/3, 느림) → gemma(구글 쪽에서 늘 막힘)
var OCR_PREFER = [/nemotron.*vl/i, /particle/i, /nemotron/i, /qwen/i, /llama/i, /mistral|pixtral/i, /gemma/i];

/** OpenRouter 모델 목록에서 무료(:free)·사진 입력 가능 모델을 골라 선호 순서로 정렬 */
function ocrPickModels(list) {
  var ok = (list || []).filter(function (m) {
    var id = String(m.id || '');
    var mods = (m.architecture && m.architecture.input_modalities) || [];
    // ':free' 모델만. (가격 '-1'은 '그때그때 다름'이라 유료 라우터일 수 있음 → 크레딧 오류의 원인이었음)
    var free = /:free$/.test(id);
    return free && mods.indexOf('image') >= 0 && id !== 'openrouter/free';
  });
  var rank = function (id) {
    for (var i = 0; i < OCR_PREFER.length; i++) if (OCR_PREFER[i].test(id)) return i;
    return OCR_PREFER.length;
  };
  ok.sort(function (a, b) {
    return rank(a.id) - rank(b.id) || (Number(b.context_length) || 0) - (Number(a.context_length) || 0);
  });
  return ok.map(function (m) {
    return m.id;
  });
}

/** 실제로 잘 된 모델을 앞으로: stats = {모델: [성공, 실패]}. 안 써 본 모델은 반반으로 침 */
function ocrRankModels(ids, stats) {
  stats = stats || {};
  var score = function (id) {
    var s = stats[id] || [0, 0];
    return (s[0] + 1) / (s[0] + s[1] + 2);
  };
  var order = ids.map(function (id, i) {
    return { id: id, i: i, s: score(id) };
  });
  order.sort(function (a, b) {
    return b.s - a.s || a.i - b.i;
  });
  return order.map(function (o) {
    return o.id;
  });
}

/** 이번 결과를 성공/실패 횟수에 더함 (오래된 기록은 절반씩 줄여서 최근 상태를 따라가게) */
function ocrAddStats(stats, results) {
  stats = stats || {};
  results.forEach(function (r) {
    if (r.provider === 'claude') return;
    var s = stats[r.model] || [0, 0];
    s[r.ok ? 0 : 1]++;
    if (s[0] + s[1] > 12) s = [s[0] / 2, s[1] / 2];
    stats[r.model] = s;
  });
  return stats;
}

function ocrPrompt(h) {
  var cats = (h.categories || [])
    .map(function (c) {
      return '- ' + c.major + ': ' + c.minors.join(', ');
    })
    .join('\n');
  return [
    '한국 결제 사진입니다: 종이 영수증, 또는 카드 결제 알림(푸시·문자) 캡처, 또는 카드 앱 이용내역 캡처. 아래 JSON 하나만 답하세요. 설명이나 ``` 없이 JSON만.',
    '{"store":"가게 이름","date":"YYYY-MM-DD","total":결제금액 숫자,"total_text":"결제금액이 적힌 줄 하나를 사진 그대로","pay_text":"카드사·카드 이름이나 현금 등 결제수단 글자만 짧게","payer":"결제자","major":"대분류","minor":"소분류","method":"결제수단"}',
    '규칙:',
    '- 위 칸만 답하세요. 품목 목록·주소·사업자번호 등은 적지 마세요 (빨리 답하는 게 중요).',
    '- total은 실제로 결제한 금액 하나. 영수증이면 할인·포인트를 뺀 받을금액/결제금액/승인금액/합계. 부가세·과세물품가액·공급가액이 아님. 쉼표 없는 정수.',
    '- 카드 알림이면 "승인" 옆 금액이 total. 누적·누적금액·잔여한도·이용가능금액·포인트·캐시백 숫자는 total이 아님.',
    '- 알림이나 내역이 여러 개 보이면 맨 위(가장 최근) 결제 하나만 읽으세요.',
    '- store는 가맹점(가게) 이름만. 지점명은 빼세요 (예: "동대문엽기떡볶이 철산점" → "동대문엽기떡볶이", "스타벅스 목동점" → "스타벅스"). 카드 이름(예: "현대 네이버", "KB국민 노리")이나 카드사 이름은 가게가 아니라 결제수단이에요.',
    '- 승인취소·취소 알림이면 store 앞에 "[취소] "를 붙이세요.',
    '- 날짜는 "12/4 18:59"처럼 월/일만 있을 수 있어요. 연도가 없으면 ' + (h.today || '').slice(0, 4) + '년으로 하되, 그러면 오늘보다 미래가 될 때는 그 전 해로. 오늘은 ' + (h.today || '') + '.',
    '- 글자가 안 보이거나 모르면 지어내지 말고 글자는 "", 숫자는 0.',
    '- major/minor는 반드시 아래 목록에서 고르세요:\n' + cats,
    '- 분류 고르는 법: 무엇을 샀는지로 고르세요. 카페·커피·베이커리·음식점·배달·편의점 먹거리는 먹고 마신 것이라 외식(또는 식비)에 해당하는 분류예요. 영화·공연·전시·체험처럼 즐기러 간 곳만 문화·여가 분류예요.',
    (h.examples || []).length
      ? '- 이 집이 예전에 적은 기록이에요 (가게 → 분류). 같은 가게나 비슷한 종류의 가게면 이 습관을 따르세요:\n' + h.examples.join('\n')
      : '',
    '- method는 다음 중 하나, 모르면 "": ' + (h.methods || []).join(', '),
    '- payer: 알림에 "○○○ 님"처럼 이름이 있으면 다음 중 그 이름에 들어 있는 것, 없거나 모르면 "": ' + (h.payers || []).join(', '),
  ].join('\n');
}

/** Claude 구조화 출력용 JSON 스키마 (모르는 값은 "" / 0) */
function ocrSchema(h) {
  var str = { type: 'string' };
  var majors = (h.categories || []).map(function (c) {
    return c.major;
  });
  return {
    type: 'object',
    additionalProperties: false,
    required: ['store', 'date', 'total', 'total_text', 'pay_text', 'payer', 'major', 'minor', 'method'],
    properties: {
      store: str,
      date: str,
      total: { type: 'integer' },
      total_text: str,
      pay_text: str,
      major: majors.length ? { type: 'string', enum: majors.concat(['']) } : str,
      minor: str,
      method: (h.methods || []).length ? { type: 'string', enum: h.methods.concat(['']) } : str,
      payer: (h.payers || []).length ? { type: 'string', enum: h.payers.concat(['']) } : str,
    },
  };
}

function ocrNum(v) {
  if (v === null || v === undefined || v === '') return null;
  var n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
  return isFinite(n) && n > 0 ? Math.round(n) : null;
}

/** 모델 답에서 JSON을 꺼내 정리 */
function ocrParse(text) {
  var s = String(text || '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('결과에 JSON이 없어요');
  var j = JSON.parse(s.slice(a, b + 1));
  var date = null;
  var m = String(j.date || '').match(/(20\d{2})\D{0,3}(\d{1,2})\D{0,3}(\d{1,2})/);
  if (m) date = m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
  return {
    store: String(j.store || '').trim(),
    date: date,
    total: ocrNum(j.total),
    totalText: String(j.total_text || ''),
    items: (Array.isArray(j.items) ? j.items : [])
      .map(function (it) {
        return { name: String((it && it.name) || '').trim().replace(/[.,]+$/, ''), amount: ocrNum(it && it.amount) };
      })
      .filter(function (it) {
        return it.name;
      }),
    payText: String(j.pay_text || ''),
    major: String(j.major || '').trim(),
    minor: String(j.minor || '').trim(),
    method: String(j.method || '').trim(),
    payer: String(j.payer || '').trim(),
  };
}

/** 여러 모델 결과 맞춰 보기. results: [{model, ok, value?, error?}] */
function ocrMerge(results, h) {
  var good = results.filter(function (r) {
    return r.ok && r.value;
  });
  var vals = good.map(function (r) {
    return r.value;
  });
  var out = { store: '', date: null, total: null, major: '', minor: '', method: '', payer: '', check: {}, models: good.length, candidates: [] };
  if (!vals.length) return out;
  // Claude 하나만 읽었으면 그 결과를 믿음 (무료 모델은 두 개가 맞아야 확정)
  var trust = good.length === 1 && good[0].provider === 'claude';
  var today = String(h.today || '');
  var digits = function (s) {
    return String(s || '').replace(/[^\d]/g, '');
  };
  // 금액: 같으면 확정, 다르면 '합계 줄 글자'나 품목 합과 맞는 쪽
  var totals = vals.map(function (v) {
    return v.total;
  });
  var agreed = function (arr) {
    var x = arr.filter(function (t) {
      return t !== null && t !== '';
    });
    if (!x.length) return { value: null, ok: false };
    if (trust) return { value: x[0], ok: true };
    for (var i = 0; i < x.length; i++)
      for (var k = i + 1; k < x.length; k++) if (x[i] === x[k]) return { value: x[i], ok: true };
    return { value: x[0], ok: false };
  };
  var t = agreed(totals);
  if (!t.ok && t.value !== null) {
    // 다른 모델이 적은 '합계 줄'에 이 숫자가 있으면 그걸 고름
    for (var i = 0; i < vals.length && !t.ok; i++) {
      var cand = vals[i].total;
      if (cand === null) continue;
      var support = vals.some(function (v, k) {
        return k !== i && digits(v.totalText).indexOf(String(cand)) >= 0;
      });
      if (support) t = { value: cand, ok: false };
    }
  }
  out.total = t.value;
  // Claude 혼자일 때: 적어 준 '합계 줄 글자'에 그 금액이 없으면 확인 필요
  out.check.total = trust ? !(t.value !== null && digits(vals[0].totalText).indexOf(String(t.value)) >= 0) : !t.ok || good.length < 2;
  var d = agreed(
    vals.map(function (v) {
      return v.date;
    }),
  );
  out.date = d.value;
  // 연도 없는 날짜(12/31)를 해가 바뀐 뒤 읽어서 미래가 됐으면 작년으로 (1월에 12월 알림을 읽는 경우)
  if (out.date && today && out.date > today && out.date.slice(0, 4) === today.slice(0, 4) && out.date.slice(5) > today.slice(5)) {
    var lastYear = String(Number(out.date.slice(0, 4)) - 1) + out.date.slice(4);
    if (Number(today.slice(5, 7)) <= 2 && Number(out.date.slice(5, 7)) >= 11) out.date = lastYear;
  }
  // 미래 날짜거나 1년보다 오래된 날짜는 의심
  var suspicious = out.date && today && (out.date > today || Number(out.date.slice(0, 4)) < Number(today.slice(0, 4)) - 1);
  if (suspicious) out.date = null;
  out.check.date = !d.ok || (good.length < 2 && !trust) || !!suspicious;
  // 분류: 목록에 있는 것만. 여러 번 나온 것 먼저
  var valid = function (v) {
    return (h.categories || []).some(function (c) {
      return c.major === v.major && c.minors.indexOf(v.minor) >= 0;
    });
  };
  // 대분류를 이상하게 적어도(예: 한자) 소분류가 목록에 하나뿐이면 그 대분류로 바로잡기
  vals.forEach(function (v) {
    if (valid(v)) return;
    var owners = (h.categories || []).filter(function (c) {
      return c.minors.indexOf(v.minor) >= 0;
    });
    if (owners.length === 1) v.major = owners[0].major;
  });
  var counts = {};
  vals.forEach(function (v) {
    if (!valid(v)) return;
    var key = v.major + '\u0001' + v.minor;
    counts[key] = (counts[key] || 0) + 1;
  });
  var keys = Object.keys(counts).sort(function (a, b) {
    return counts[b] - counts[a];
  });
  out.candidates = keys.map(function (k) {
    var p = k.split('\u0001');
    return { major: p[0], minor: p[1] };
  });
  if (keys.length) {
    out.major = out.candidates[0].major;
    out.minor = out.candidates[0].minor;
  }
  out.check.category = keys.length !== 1 || (counts[keys[0]] < 2 && !trust);
  var methods = vals
    .map(function (v) {
      return v.method;
    })
    .filter(function (x) {
      return x && (h.methods || []).indexOf(x) >= 0;
    });
  var mm = agreed(methods);
  out.method = mm.value || '';
  out.check.method = !mm.ok;
  // 결제자: 알림의 이름 (목록에 있는 것만)
  out.payer =
    agreed(
      vals
        .map(function (v) {
          return v.payer;
        })
        .filter(function (x) {
          return x && (h.payers || []).indexOf(x) >= 0;
        }),
    ).value || '';
  // 가게 이름: 가장 짧은 것 (지점명 등 군더더기 적은 쪽)
  out.store = vals
    .map(function (v) {
      return v.store;
    })
    .filter(Boolean)
    .sort(function (a, b) {
      return a.length - b.length;
    })[0] || '';
  out.store = out.store.replace(/\s*\(주\)\s*|㈜/g, '').trim();
  // 지점 이름 빼기: '프레디버거(목동점)' → '프레디버거', '스타벅스 목동점' → '스타벅스'
  var base = out.store.replace(/\s*\([^()]*점\)\s*$/, '').replace(/\s+\S+점$/, '').trim();
  if (base) out.store = base;
  return out;
}

/* ===== 가격표 읽기 (마트에서 찍어서 단가 비교) ===== */

function tagPrompt(h, kinds) {
  return [
    '한국 마트·가게의 가격표(또는 상품 포장) 사진입니다. 아래 JSON 하나만 답하세요. 설명이나 ``` 없이 JSON만.',
    '{"name":"상품명 (가격표에 적힌 그대로)","base_name":"브랜드+종류만 (용량·개수·행사 빼고)","kind":"종류","kind_new":false,"kind_unit":"비교 단위","brand":"브랜드","size":한 개 용량 숫자,"unit":"ml 또는 g 또는 개","pack":한 묶음에 든 개수,"price":정가,"promo_price":할인 판매가,"promo":"행사","store":"가게 이름"}',
    '규칙:',
    '- 용량은 ml 또는 g로 바꾸세요 (1.8L → 1800 ml, 1kg → 1000 g). 용량이 없으면 unit "개", size 1.',
    '- "500ml×6", "6입"처럼 묶음이면 size는 한 개 용량(500), pack은 개수(6). 묶음이 아니면 pack 1.',
    '- price는 표시된 판매가(한 묶음 기준). 할인가·행사가가 따로 크게 있으면 promo_price에, 없으면 0. 가격표의 "100ml당 ○원" 같은 단위가격 숫자는 price가 아님.',
    '- promo: "1+1", "2+1" 같은 덤 행사면 그 글자 그대로. 없으면 "". (할인만 있으면 "")',
    '- base_name 예: "다우니 섬유유연제", "서울우유 흰우유", "신라면".',
    '- 가게 이름은 가격표에 있을 때만, 없으면 "". 모르는 글자는 지어내지 말고 "" 또는 0.',
    '- 개수 단위 상품(화장지 30롤, 계란 30구, 물티슈 100매×3)은 unit "개", size 1, pack에 든 개수 전부 (30롤 → 30, 100매×3 → 300).',
    kindBlock(kinds),
  ].join('\n');
}

function tagSchema() {
  var kp = kindSchemaProps();
  var str = { type: 'string' };
  var int = { type: 'integer' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['name', 'base_name', 'kind', 'kind_new', 'kind_unit', 'brand', 'size', 'unit', 'pack', 'price', 'promo_price', 'promo', 'store'],
    properties: { kind: kp.kind, kind_new: kp.kind_new, kind_unit: kp.kind_unit, name: str, base_name: str, brand: str, size: int, unit: { type: 'string', enum: ['ml', 'g', '개'] }, pack: int, price: int, promo_price: int, promo: str, store: str },
  };
}

function tagParse(text) {
  var s = String(text || '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('결과에 JSON이 없어요');
  var j = JSON.parse(s.slice(a, b + 1));
  var unit = String(j.unit || '').trim().toLowerCase();
  var raw = Number(String(j.size === undefined || j.size === null ? '' : j.size).replace(/[^\d.]/g, ''));
  var size = isFinite(raw) && raw > 0 ? raw : null;
  if (unit === 'l' || unit === 'kg') {
    unit = unit === 'l' ? 'ml' : 'g';
    size = size ? size * 1000 : size;
  }
  if (size) size = Math.round(size);
  if (unit !== 'ml' && unit !== 'g') unit = '개';
  var promo = String(j.promo || '').replace(/\s/g, '');
  if (!/^\d+\+\d+$/.test(promo)) promo = '';
  var k = kindFromJson(j);
  return {
    kind: k.kind,
    kindNew: k.kindNew,
    kindUnit: k.kindUnit,
    name: String(j.name || '').trim(),
    baseName: String(j.base_name || j.name || '').trim(),
    brand: String(j.brand || '').trim(),
    size: unit === '개' ? size || 1 : size,
    unit: unit,
    pack: ocrNum(j.pack) || 1,
    price: ocrNum(j.price),
    promoPrice: ocrNum(j.promo_price),
    promo: promo,
    store: String(j.store || '').trim(),
  };
}

/** 여러 모델 결과 → 숫자(가격·용량·묶음·행사)가 가장 많이 겹치는 답 */
function tagMerge(results) {
  var vals = results
    .filter(function (r) {
      return r.ok && r.value && r.value.price;
    })
    .map(function (r) {
      return r.value;
    });
  if (!vals.length) return null;
  var key = function (v) {
    return [v.price, v.promoPrice || 0, v.size, v.unit, v.pack, v.promo].join('|');
  };
  var count = {};
  vals.forEach(function (v) {
    count[key(v)] = (count[key(v)] || 0) + 1;
  });
  var best = vals.slice().sort(function (x, y) {
    return count[key(y)] - count[key(x)] || x.name.length - y.name.length;
  })[0];
  var out = JSON.parse(JSON.stringify(best));
  out.check = vals.length >= 2 && count[key(best)] < 2; // 두 AI가 읽은 숫자가 서로 다르면 확인 필요
  return out;
}

/** 실제로 내는 돈 기준 단가: 행사(N+M)·할인·묶음을 반영해 개당, 100ml/100g당(개는 1개당) */
function tagUnit(v) {
  if (!v || !v.price) return null;
  var base = v.promoPrice && v.promoPrice < v.price ? v.promoPrice : v.price;
  var m = String(v.promo || '').match(/^(\d+)\+(\d+)$/);
  var pay = m ? Number(m[1]) : 1;
  var get = m ? Number(m[1]) + Number(m[2]) : 1;
  var perPack = (base * pay) / get; // 한 묶음(한 상품)에 실제로 드는 돈
  var pack = v.pack || 1;
  var amount = v.unit === '개' ? pack : (v.size || 0) * pack;
  var per = amount ? (v.unit === '개' ? perPack / amount : (perPack / amount) * 100) : null;
  return {
    pay: base * pay, // 행사를 받으려면 내는 돈
    get: get, // 그때 받는 상품 수
    perPack: Math.round(perPack),
    per: per === null ? null : Math.round(per * 10) / 10,
    perLabel: v.unit === '개' ? '1개당' : '100' + v.unit + '당',
  };
}

/* ===== 품목 기록 (영수증·주문 내역 → 품목 목록) ===== */
function itemsPrompt(kinds) {
  return [
    '영수증 또는 온라인 쇼핑 주문 내역(쿠팡·네이버 등) 화면입니다. 산 물건 목록을 아래 JSON 하나로만 답하세요. 설명이나 ``` 없이.',
    '{"items":[{"name":"상품명 (적힌 그대로)","base_name":"브랜드+종류만 (용량·개수 빼고)","kind":"종류","kind_new":false,"kind_unit":"비교 단위","size":한 개 용량 숫자,"unit":"ml 또는 g 또는 개","qty":산 개수,"amount":그 줄 금액}]}',
    '규칙:',
    '- 물건 줄만. 합계·부가세·포인트·배송비·쿠폰·할인 줄은 넣지 마세요.',
    '- 용량은 ml·g로 바꾸세요 (1.8L → 1800 ml, 1kg → 1000 g).',
    '- 종류의 비교 단위가 개수(개·롤·매·구·m·송이)면 unit "개", size는 한 포장에 든 그 개수 (화장지 30롤 → 30, 계란 30구 → 30, 라면 5입 → 5, 없으면 1).',
    '- qty는 산 개수(수량 칸), amount는 그 줄에 적힌 금액(수량×단가). 모르면 0.',
    '- base_name 예: "다우니 섬유유연제", "서울우유 흰우유", "신라면".',
    '- 글자가 안 보이면 지어내지 말고 그 품목은 빼세요.',
    kindBlock(kinds),
  ].join('\n');
}
function itemsSchema() {
  var kp = kindSchemaProps();
  var str = { type: 'string' };
  var int = { type: 'integer' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['name', 'base_name', 'kind', 'kind_new', 'kind_unit', 'size', 'unit', 'qty', 'amount'],
          properties: { name: str, base_name: str, kind: kp.kind, kind_new: kp.kind_new, kind_unit: kp.kind_unit, size: int, unit: { type: 'string', enum: ['ml', 'g', '개'] }, qty: int, amount: int },
        },
      },
    },
  };
}
function itemsParse(text) {
  var s = String(text || '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('결과에 JSON이 없어요');
  var j = JSON.parse(s.slice(a, b + 1));
  var list = (j.items || [])
    .map(function (it) {
      var unit = String(it.unit || '').trim().toLowerCase();
      var size = Number(String(it.size === undefined || it.size === null ? '' : it.size).replace(/[^\d.]/g, '')) || null;
      if (unit === 'l' || unit === 'kg') {
        unit = unit === 'l' ? 'ml' : 'g';
        size = size ? size * 1000 : size;
      }
      if (unit !== 'ml' && unit !== 'g') unit = '개';
      var k = kindFromJson(it);
      return {
        kind: k.kind,
        kindNew: k.kindNew,
        kindUnit: k.kindUnit,
        name: String(it.name || '').trim(),
        baseName: String(it.base_name || it.name || '').trim(),
        brand: String(it.brand || String(it.base_name || it.name || '').trim().split(/\s+/)[0] || '').trim(), // 따로 묻지 않고 기준 이름 첫 낱말
        size: unit === '개' ? (size && size > 1 ? Math.round(size) : null) : size ? Math.round(size) : null, // 개: 한 포장에 든 개수 (1이면 비움)
        unit: unit,
        qty: ocrNum(it.qty) || 1,
        amount: ocrNum(it.amount),
      };
    })
    .filter(function (it) {
      return it.name;
    });
  return { items: list };
}

/**
 * 시트에 적어 둔 내용을 품목으로 나누기 (AI 없이).
 * '로션150ml(20.4)+공청필터1개(15.3)' → 로션 150ml ×1 20,400 / 공청필터 ×1 15,300
 * 괄호 숫자는 천 원 단위(20.4 → 20,400). 형식이 안 맞으면 내용 전체를 품목 하나로, 금액은 그 지출 금액.
 */
function memoToItems(memo, amount) {
  var parts = String(memo || '')
    .split(/\s*\+\s*/)
    .map(function (x) {
      return x.trim();
    })
    .filter(Boolean);
  if (!parts.length) return [];
  var items = parts.map(function (p) {
    var amt = null;
    var m = p.match(/\(\s*([\d.,]+)\s*\)\s*$/);
    if (m) {
      var n = Number(m[1].replace(/,/g, ''));
      if (isFinite(n) && n > 0) amt = n < 1000 ? Math.round(n * 1000) : Math.round(n); // 20.4 → 20,400 / 15000 → 15,000
      p = p.slice(0, m.index).trim();
    }
    var size = null, unit = '개', qty = 1;
    var sm = p.match(/(\d+(?:\.\d+)?)\s*(ml|mL|ML|l|L|g|kg|KG|Kg)(?![a-zA-Z가-힣])/);
    if (sm) {
      var v = Number(sm[1]);
      var u = sm[2].toLowerCase();
      size = Math.round(u === 'l' || u === 'kg' ? v * 1000 : v);
      unit = u === 'l' || u === 'ml' ? 'ml' : 'g';
      p = (p.slice(0, sm.index) + ' ' + p.slice(sm.index + sm[0].length)).trim();
    }
    // 산 개수: '2개', '×2' (30롤·30구처럼 한 묶음 안의 개수는 이름에 그대로 둠)
    var qm = p.match(/(?:[x×*]\s*(\d+)(?!\d)|(\d+)\s*(?:개|팩|병|봉|캔|EA|ea)(?![가-힣]))/);
    if (qm) {
      qty = Number(qm[1] || qm[2]) || 1;
      p = (p.slice(0, qm.index) + ' ' + p.slice(qm.index + qm[0].length)).trim();
    }
    // 한 포장에 든 개수: '30구', '30롤', '100매', '5입' → 개수 단위로 비교할 수 있게
    if (unit === '개') {
      var cm = p.match(/(\d+)\s*(?:구|롤|매|입)(?![가-힣])/);
      if (cm && Number(cm[1]) > 1) size = Number(cm[1]);
      else size = null;
    }
    var name = p.replace(/\s+/g, ' ').trim() || parts[0];
    return { name: name, baseName: name.replace(/\s*\d+\s*(?:구|롤|매|입)(?![가-힣])/, '').trim() || name, brand: '', size: size, unit: unit, qty: qty, amount: amt };
  });
  // 금액이 빠진 품목이 하나뿐이면 나머지 금액을 채움 (품목 하나면 지출 금액 그대로)
  var missing = items.filter(function (it) {
    return it.amount === null;
  });
  if (amount && missing.length === 1) {
    var rest = amount - items.reduce(function (s, it) {
      return s + (it.amount || 0);
    }, 0);
    if (rest > 0) missing[0].amount = rest;
  }
  return items;
}

/** 지출과 품목을 잇는 글자: '2026-12-07|87400|이마트' */
function itemsEntryKey(e) {
  return [e.date || '', e.amount === null || e.amount === undefined ? '' : Number(e.amount), String(e.memo || '').trim()].join('|');
}
/** 한 지출의 품목 고르기: 꼬리표로 → 꼬리표가 다른 지출로 밀려났거나 없으면 '날짜|금액|내용'으로 (앱·시트 스크립트 같이 씀) */
function itemsPick(all, id, key) {
  var mine = id
    ? all.filter(function (it) {
        return it.link === id;
      })
    : [];
  if (mine.length && !itemsKeyClose(mine[0].entry, key)) mine = [];
  if (!mine.length)
    mine = all.filter(function (it) {
      return it.entry && it.entry === key;
    });
  return mine;
}
/** 꼬리표로 찾은 품목이 이 지출 것이 맞는지: 날짜·금액·내용 중 둘 이상 같아야 */
function itemsKeyClose(a, b) {
  var x = String(a || '').split('|'), y = String(b || '').split('|');
  if (x.length < 3 || y.length < 3) return false;
  var same = 0;
  for (var i = 0; i < 3; i++) if (x[i] === y[i]) same++;
  return same >= 2;
}

/* ===== 품목 종류 (비교 기준) =====
 * '품목종류' 탭: 묶음 | 종류 | 비교 단위 | 비슷한 이름
 * 처음엔 아래 기본 목록으로 채우고(한국소비자원 참가격 분류를 뼈대로), 쓰면서 AI가 새 종류를 덧붙여요.
 * 비교 단위: '100ml'·'100g'은 용량으로, 나머지(개·롤·매·구·m·송이)는 한 포장에 든 개수로 비교.
 */
var KIND_UNITS = ['100ml', '100g', '개', '롤', '매', '구', 'm', '송이'];
var KIND_SEED = [
  ['가사용품', '세탁세제(액체)', '100ml', '액체세제, 빨래세제'],
  ['가사용품', '세탁세제(가루)', '100g', '가루세제, 분말세제'],
  ['가사용품', '세탁세제(캡슐)', '개', '캡슐세제, 세탁캡슐'],
  ['가사용품', '섬유유연제', '100ml', '유연제'],
  ['가사용품', '주방세제', '100ml', '퐁퐁, 설거지세제'],
  ['가사용품', '표백제', '100ml', '락스, 산소표백제'],
  ['가사용품', '욕실세정제', '100ml', '욕실청소, 곰팡이제거제'],
  ['가사용품', '식기세척기세제', '100g', ''],
  ['가사용품', '식기세척기세제(캡슐)', '개', '식세기캡슐, 식세기 세제 캡슐'],
  ['가사용품', '키친타월', '매', '키친타올, 페이퍼타월'],
  ['가사용품', '물티슈', '매', ''],
  ['가사용품', '랩', 'm', '위생랩, 크린랩'],
  ['가사용품', '호일', 'm', '쿠킹호일, 알루미늄호일'],
  ['가사용품', '비닐봉투·지퍼백', '개', '위생백, 지퍼백, 비닐팩'],
  ['가사용품', '쓰레기봉투', '개', '종량제봉투'],
  ['가사용품', '고무장갑', '개', ''],
  ['위생용품', '화장지', '롤', '휴지, 두루마리, 두루마리휴지'],
  ['위생용품', '미용티슈', '매', '각티슈, 티슈'],
  ['위생용품', '치약', '100g', ''],
  ['위생용품', '샴푸', '100ml', ''],
  ['위생용품', '린스·컨디셔너', '100ml', '린스, 컨디셔너, 트리트먼트'],
  ['위생용품', '바디워시', '100ml', '바디샴푸, 샤워젤'],
  ['위생용품', '핸드워시', '100ml', '손세정제, 물비누'],
  ['위생용품', '구강청결제', '100ml', '가그린, 리스테린'],
  ['위생용품', '비누', '100g', ''],
  ['위생용품', '칫솔', '개', ''],
  ['위생용품', '면도기·면도날', '개', '면도기, 면도날'],
  ['위생용품', '생리대', '개', ''],
  ['화장품', '로션', '100ml', ''],
  ['화장품', '스킨', '100ml', '토너'],
  ['화장품', '선크림', '100ml', '썬크림, 자외선차단제'],
  ['화장품', '클렌징폼', '100g', '폼클렌징'],
  ['곡물가공품', '쌀', '100g', '백미, 현미'],
  ['곡물가공품', '밀가루', '100g', '중력분, 박력분, 강력분'],
  ['곡물가공품', '부침가루·튀김가루', '100g', '부침가루, 튀김가루'],
  ['곡물가공품', '시리얼', '100g', '콘푸레이크'],
  ['곡물가공품', '식빵', '100g', ''],
  ['곡물가공품', '라면(봉지)', '개', '라면, 봉지라면'],
  ['곡물가공품', '라면(컵)', '개', '컵라면'],
  ['곡물가공품', '즉석밥', '개', '햇반, 오뚜기밥'],
  ['곡물가공품', '국수·소면', '100g', '소면, 국수, 중면'],
  ['곡물가공품', '떡', '100g', '떡국떡, 떡볶이떡'],
  ['가공식품·조미료', '참치캔', '100g', '참치, 참치통조림'],
  ['가공식품·조미료', '햄·통조림햄', '100g', '스팸, 리챔, 햄'],
  ['가공식품·조미료', '소시지', '100g', '비엔나'],
  ['가공식품·조미료', '어묵', '100g', '오뎅'],
  ['가공식품·조미료', '두부', '100g', ''],
  ['가공식품·조미료', '만두', '100g', '냉동만두'],
  ['가공식품·조미료', '김(조미김)', '매', '김, 조미김, 도시락김'],
  ['가공식품·조미료', '간장', '100ml', '진간장, 양조간장'],
  ['가공식품·조미료', '식용유', '100ml', '카놀라유, 포도씨유, 콩기름'],
  ['가공식품·조미료', '참기름', '100ml', '들기름'],
  ['가공식품·조미료', '고추장', '100g', ''],
  ['가공식품·조미료', '된장', '100g', '쌈장'],
  ['가공식품·조미료', '설탕', '100g', ''],
  ['가공식품·조미료', '소금', '100g', '천일염'],
  ['유제품·달걀', '우유', '100ml', '흰우유'],
  ['유제품·달걀', '두유', '100ml', ''],
  ['유제품·달걀', '요구르트', '100ml', '요거트, 야쿠르트'],
  ['유제품·달걀', '치즈', '100g', '슬라이스치즈'],
  ['유제품·달걀', '계란', '구', '달걀, 유정란, 란'],
  ['차·음료·주류', '생수', '100ml', '물, 먹는샘물'],
  ['차·음료·주류', '탄산음료', '100ml', '콜라, 사이다, 탄산수'],
  ['차·음료·주류', '주스', '100ml', ''],
  ['차·음료·주류', '커피(캔·병)', '100ml', '캔커피'],
  ['차·음료·주류', '커피(믹스·캡슐)', '개', '커피믹스, 캡슐커피, 믹스커피'],
  ['차·음료·주류', '원두커피', '100g', '원두'],
  ['차·음료·주류', '맥주', '100ml', ''],
  ['차·음료·주류', '소주', '100ml', ''],
  ['과자·빙과류', '과자', '100g', '스낵'],
  ['과자·빙과류', '초콜릿', '100g', ''],
  ['과자·빙과류', '아이스크림', '개', ''],
  ['과자·빙과류', '견과류', '100g', '아몬드, 호두'],
  ['축산·수산', '돼지고기', '100g', '삼겹살, 목살, 앞다리'],
  ['축산·수산', '소고기', '100g', '한우, 등심, 불고기'],
  ['축산·수산', '닭고기', '100g', '닭, 닭가슴살, 닭다리'],
  ['축산·수산', '생선', '100g', '고등어, 갈치, 연어'],
  ['축산·수산', '냉동새우', '100g', '새우'],
  ['채소·과일', '채소', '100g', '야채'],
  ['채소·과일', '과일', '100g', ''],
  ['채소·과일', '바나나', '송이', ''],
  ['기타 생활', '건전지', '개', '배터리'],
  ['기타 생활', '공기청정기 필터', '개', '공청필터, 공기청정기필터'],
];

function kindSeed() {
  return KIND_SEED.map(function (k) {
    return { group: k[0], name: k[1], unit: k[2], alias: kindAliasList(k[3]) };
  });
}
function kindAliasList(s) {
  return String(s || '')
    .split(/[,，]/)
    .map(function (x) {
      return x.trim();
    })
    .filter(Boolean);
}
/** 띄어쓰기·괄호·가운뎃점 빼고 비교 ('세탁세제 액체' = '세탁세제(액체)') */
function kindNorm(s) {
  return String(s || '')
    .replace(/[\s()（）·ㆍ.\-_/]/g, '')
    .toLowerCase();
}
/** 이름이 종류 이름이나 비슷한 이름과 같으면 그 종류 */
function kindResolve(name, kinds) {
  var n = kindNorm(name);
  if (!n) return null;
  for (var i = 0; i < kinds.length; i++) {
    var k = kinds[i];
    if (kindNorm(k.name) === n) return k;
  }
  for (var j = 0; j < kinds.length; j++) {
    var a = kinds[j].alias || [];
    for (var x = 0; x < a.length; x++) if (kindNorm(a[x]) === n) return kinds[j];
  }
  return null;
}
/**
 * AI 없이 상품명으로 종류 찾기: 같은 이름 → 이름 안에 종류·비슷한 이름이 들어 있으면 가장 긴 것
 * '샴푸' → 샴푸, '다우니 섬유유연제 2.6L' → 섬유유연제. 두 글자 미만은 무시 ('물'·'란' 같은 오해 방지)
 */
function kindGuess(text, kinds) {
  var hit = kindResolve(text, kinds);
  if (hit) return hit;
  var n = kindNorm(text);
  var best = null, len = 0;
  kinds.forEach(function (k) {
    [k.name].concat(k.alias || []).forEach(function (w) {
      var m = kindNorm(w);
      if (m.length >= 2 && m.length > len && n.indexOf(m) >= 0) {
        best = k;
        len = m.length;
      }
    });
  });
  return best;
}
/** AI에 같이 보낼 종류 목록 (많이 산 순서로 최대 150개, 한 줄에 '이름|단위') */
function kindsForPrompt(kinds, items) {
  var used = {};
  (items || []).forEach(function (it) {
    if (it.kind) used[it.kind] = (used[it.kind] || 0) + 1;
  });
  return kinds
    .map(function (k, i) {
      return { k: k, i: i, n: used[k.name] || 0 };
    })
    .sort(function (a, b) {
      return b.n - a.n || a.i - b.i;
    })
    .slice(0, 150)
    .map(function (x) {
      return x.k.name + '|' + x.k.unit;
    })
    .join('\n');
}
var KIND_RULES = [
  '종류 규칙:',
  '- 아래 [종류 목록]에서 가장 맞는 것을 이름 그대로 골라 kind에 쓰고 kind_new는 false.',
  '- 맞는 게 없을 때만 새로 만드세요(kind_new true). "무엇에 쓰는 물건인가"로 짧게 (예: "고양이 모래", "비타민"). 브랜드·용량·맛·향은 빼세요.',
  '- 쓰임이나 가격 기준이 다르면 다른 종류예요: 액체세제 ≠ 캡슐세제 ≠ 섬유유연제, 우유 ≠ 두유, 생수 ≠ 탄산음료.',
  '- kind_unit은 그 종류의 비교 단위 (목록에 있으면 목록 것): 100ml, 100g, 개, 롤, 매, 구, m, 송이 중 하나.',
].join('\n');
function kindBlock(list) {
  return KIND_RULES + '\n[종류 목록] 이름|비교 단위\n' + (list || '(아직 없음)');
}
function kindSchemaProps() {
  return { kind: { type: 'string' }, kind_new: { type: 'boolean' }, kind_unit: { type: 'string', enum: KIND_UNITS } };
}
function kindFromJson(j) {
  var u = String(j.kind_unit || '');
  return { kind: String(j.kind || '').trim(), kindNew: !!j.kind_new, kindUnit: KIND_UNITS.indexOf(u) >= 0 ? u : '' };
}

/** 이름만으로 종류 붙이기 (사진 없이, '내용에서 가져오기'·직접 입력·예전 품목) */
function classifyPrompt(names, list) {
  return [
    '집에서 산 물건 이름 목록입니다. 각각의 종류를 아래 JSON 하나로만 답하세요. 설명 없이.',
    '{"kinds":[{"i":목록 번호,"kind":"종류","kind_new":새로 만든 종류면 true,"kind_unit":"비교 단위"}]}',
    kindBlock(list),
    '[물건 이름]',
    names
      .map(function (n, i) {
        return i + '. ' + n;
      })
      .join('\n'),
  ].join('\n');
}
function classifySchema() {
  var props = kindSchemaProps();
  props.i = { type: 'integer' };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['kinds'],
    properties: {
      kinds: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['i', 'kind', 'kind_new', 'kind_unit'], properties: props } },
    },
  };
}
function classifyParse(text) {
  var s = String(text || '');
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('결과에 JSON이 없어요');
  var j = JSON.parse(s.slice(a, b + 1));
  return {
    kinds: (j.kinds || []).map(function (k) {
      var v = kindFromJson(k);
      v.i = Number(k.i);
      return v;
    }),
  };
}

/** AI가 붙인 종류를 목록 이름으로 맞추기 (비슷한 이름 → 목록 이름, 없으면 새 종류로 표시) */
function kindApply(v, kinds) {
  var k = kindResolve(v.kind, kinds) || (v.kind ? null : kindGuess([v.baseName, v.name].filter(Boolean).join(' '), kinds));
  if (k) return { kind: k.name, kindNew: false, kindUnit: k.unit };
  return { kind: v.kind || '', kindNew: !!v.kind, kindUnit: v.kindUnit || '' };
}

/* ----- 종류별 단위 가격 · 우리 집 기준가 ----- */
function kindBase(unit) {
  return unit === '100ml' ? 'ml' : unit === '100g' ? 'g' : '개';
}
/** 산 품목 하나의 단위 가격: ml·g이면 100당, 개수 단위면 1개(롤·매·구)당. 비교할 수 없으면 null */
function itemPer(it, unit) {
  var base = kindBase(unit);
  if (!it || !it.amount || it.unit !== base) return null;
  var qty = (it.qty || 1) * (it.pack || 1);
  if (base === '개') return it.amount / (qty * (it.size || 1));
  if (!it.size) return null;
  return (it.amount / (qty * it.size)) * 100;
}
/** 가격표 카드의 단위 가격 (행사·할인 반영, tagUnit과 같은 기준) */
function tagPer(v, unit) {
  var u = tagUnit(v);
  if (!u || kindBase(unit) !== v.unit) return null;
  if (v.unit === '개') return u.perPack / ((v.pack || 1) * (v.size || 1));
  return u.per;
}
function kindPerLabel(unit) {
  return unit === '100ml' || unit === '100g' ? unit + '당' : '1' + unit + '당';
}
/**
 * 같은 종류를 최근 1년 동안 산 기록 → 가장 쌌을 때, 보통(중간값), 기준가(하위 25%)
 * 기준가는 3번 이상 산 기록이 있을 때만 (한두 번으로는 '싸다'를 말하기 어려워서)
 */
function kindStats(items, kind, unit, today) {
  var from = String(Number(String(today).slice(0, 4)) - 1) + String(today).slice(4);
  var list = (items || [])
    .filter(function (it) {
      return it.kind === kind && String(it.date) >= from;
    })
    .map(function (it) {
      return { it: it, per: itemPer(it, unit) };
    })
    .filter(function (x) {
      return x.per !== null && isFinite(x.per) && x.per > 0;
    });
  if (!list.length) return null;
  var pers = list
    .map(function (x) {
      return x.per;
    })
    .sort(function (a, b) {
      return a - b;
    });
  var q = function (p) {
    var i = (pers.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
    return pers[lo] + (pers[hi] - pers[lo]) * (i - lo);
  };
  var min = list.slice().sort(function (a, b) {
    return a.per - b.per;
  })[0];
  var last = list.slice().sort(function (a, b) {
    return String(b.it.date).localeCompare(String(a.it.date)) || b.it.r - a.it.r;
  })[0];
  var r1 = function (x) {
    return Math.round(x * 10) / 10;
  };
  return {
    n: list.length,
    min: { per: r1(min.per), item: min.it },
    last: { per: r1(last.per), item: last.it },
    median: r1(q(0.5)),
    good: list.length >= 3 ? r1(q(0.25)) : null,
  };
}
/** 이번 가격 판단: ✅ 기준가 이하 / 보통보다 몇 % 싸거나 비싼지 */
function kindJudge(per, st) {
  if (!st || per === null || per === undefined) return null;
  var pct = Math.round(((per - st.median) / st.median) * 100);
  return { pct: pct, good: st.good !== null && per <= st.good, cheapest: per <= st.min.per };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    LEDGER_FIELDS: LEDGER_FIELDS,
    ledgerParse: ledgerParse,
    ledgerBlocks: ledgerBlocks,
    ledgerData: ledgerData,
    ledgerAdd: ledgerAdd,
    ledgerAddTabs: ledgerAddTabs,
    ledgerMerged: ledgerMerged,
    ledgerDataBlocks: ledgerDataBlocks,
    ledgerSortTabs: ledgerSortTabs,
    ledgerTabFor: ledgerTabFor,
    ledgerTabByName: ledgerTabByName,
    ledgerTabYear: ledgerTabYear,
    ledgerSeedYear: ledgerSeedYear,
    ledgerUpdate: ledgerUpdate,
    ledgerDelete: ledgerDelete,
    ledgerTag: ledgerTag,
    ledgerSettingsFromRows: ledgerSettingsFromRows,
    ledgerSettingsApply: ledgerSettingsApply,
    ledgerExtras: ledgerExtras,
    ledgerTableAdd: ledgerTableAdd,
    ledgerTableUpdate: ledgerTableUpdate,
    ledgerTableDelete: ledgerTableDelete,
    ledgerAssetSet: ledgerAssetSet,
    ledgerAssetAdjust: ledgerAssetAdjust,
    ledgerSnapshotSync: ledgerSnapshotSync,
    ledgerPlanDeductions: ledgerPlanDeductions,
    ocrPickModels: ocrPickModels,
    ocrRankModels: ocrRankModels,
    ocrAddStats: ocrAddStats,
    ocrPrompt: ocrPrompt,
    ocrParse: ocrParse,
    ocrMerge: ocrMerge,
    ocrSchema: ocrSchema,
    tagPrompt: tagPrompt,
    tagSchema: tagSchema,
    tagParse: tagParse,
    tagMerge: tagMerge,
    tagUnit: tagUnit,
    itemsPrompt: itemsPrompt,
    itemsSchema: itemsSchema,
    itemsParse: itemsParse,
    memoToItems: memoToItems,
    itemsEntryKey: itemsEntryKey,
    itemsKeyClose: itemsKeyClose,
    itemsPick: itemsPick,
    KIND_UNITS: KIND_UNITS,
    kindSeed: kindSeed,
    kindAliasList: kindAliasList,
    kindNorm: kindNorm,
    kindResolve: kindResolve,
    kindGuess: kindGuess,
    kindsForPrompt: kindsForPrompt,
    kindApply: kindApply,
    classifyPrompt: classifyPrompt,
    classifySchema: classifySchema,
    classifyParse: classifyParse,
    kindBase: kindBase,
    itemPer: itemPer,
    tagPer: tagPer,
    kindPerLabel: kindPerLabel,
    kindStats: kindStats,
    kindJudge: kindJudge,
  };
}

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

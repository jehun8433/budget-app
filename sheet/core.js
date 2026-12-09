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

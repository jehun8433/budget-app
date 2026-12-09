// 구글 Apps Script 환경 흉내 (테스트용): SpreadsheetApp, PropertiesService 등
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const pad = (n) => String(n).padStart(2, '0');
const display = (v) => (v instanceof Date ? `${v.getFullYear()}. ${v.getMonth() + 1}. ${v.getDate()}` : v === null || v === undefined ? '' : String(v));

class Sheet {
  constructor(name, grid = []) {
    this.name = name;
    this.grid = grid; // grid[r-1][c-1]
    this.maxRows = 1000;
    this.formulas = {}; // 'r,c' → '=...'
    this.meta = []; // 개발자 메타데이터 (줄에 붙은 꼬리표) {key, value, row}
  }
  mdObj(m) {
    const list = this.meta;
    return {
      getKey: () => m.key,
      getValue: () => m.value,
      getLocation: () => ({ getRow: () => ({ getRow: () => m.row, getSheet: () => this }) }),
      moveToRow: (range) => { m.row = range.r; },
      remove: () => { list.splice(list.indexOf(m), 1); },
    };
  }
  createDeveloperMetadataFinder() {
    return { withKey: (k) => ({ find: () => this.meta.filter((m) => m.key === k).map((m) => this.mdObj(m)) }) };
  }
  deleteRow(r) {
    this.grid.splice(r - 1, 1);
    this.meta = this.meta.filter((m) => m.row !== r);
    this.meta.forEach((m) => { if (m.row > r) m.row--; });
  }
  get(r, c) {
    return (this.grid[r - 1] || [])[c - 1] ?? '';
  }
  set(r, c, v) {
    while (this.grid.length < r) this.grid.push([]);
    this.grid[r - 1][c - 1] = v;
  }
  getName() { return this.name; }
  setName(n) { this.name = n; return this; }
  getIndex() { return this._ss.sheets.indexOf(this) + 1; }
  copyTo(ss) {
    const c = new Sheet('사본', this.grid.map((r) => r.slice()));
    c.formulas = { ...this.formulas };
    c._ss = ss;
    ss.sheets.push(c);
    return c;
  }
  getLastRow() {
    for (let r = this.grid.length; r > 0; r--) if ((this.grid[r - 1] || []).some((v) => v !== '' && v !== undefined && v !== null)) return r;
    return 0;
  }
  getLastColumn() { return Math.max(0, ...this.grid.map((row) => row.length)); }
  getMaxRows() { return this.maxRows; }
  insertRowsAfter(_after, n) { this.maxRows += n; }
  setFrozenRows() {}
  getRange(r, c, nr = 1, nc = 1) {
    if (typeof r === 'string') {
      const m = r.match(/^(\d+):(\d+)$/);
      if (!m || m[1] !== m[2]) throw new Error('mock: 한 줄 전체만 ' + r);
      const range = new Range(this, Number(m[1]), 1, 1, 26);
      range.wholeRow = true;
      return range;
    }
    return new Range(this, r, c, nr, nc);
  }
  column(c) { return Array.from({ length: this.getLastRow() }, (_, i) => this.get(i + 1, c)); }
}

class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, { sh, r, c, nr, nc }); }
  each(fn) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.r + i, this.c + j, i, j); }
  getValue() { return this.sh.get(this.r, this.c); }
  getFormulas() { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => this.sh.formulas[`${this.r + i},${this.c + j}`] || '')); }
  getValues() { return Array.from({ length: this.nr }, (_, i) => Array.from({ length: this.nc }, (_, j) => this.sh.get(this.r + i, this.c + j))); }
  getDisplayValues() { return this.getValues().map((row) => row.map(display)); }
  setValues(vals) { this.each((r, c, i, j) => this.sh.set(r, c, vals[i][j])); return this; }
  setValue(v) {
    // 사용자가 입력한 것처럼 해석
    if (typeof v === 'string') {
      if (v.startsWith("'")) v = v.slice(1);
      else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const [y, m, d] = v.split('-').map(Number); v = new Date(y, m - 1, d); }
      else if (/^-?\d+(\.\d+)?$/.test(v)) v = Number(v);
    }
    this.sh.set(this.r, this.c, v);
    delete this.sh.formulas[`${this.r},${this.c}`];
    return this;
  }
  setFormula(f) {
    // 숫자 계산식만 계산 (테스트용)
    if (!/^=[\d+\-*/().\s]+$/.test(f)) throw new Error('mock: 숫자 계산식만 지원 ' + f);
    this.sh.set(this.r, this.c, Function('return (' + f.slice(1) + ')')());
    this.sh.formulas[`${this.r},${this.c}`] = f;
    return this;
  }
  clearContent() { this.each((r, c) => this.sh.set(r, c, '')); return this; }
  insertCells() {
    const last = this.sh.getLastRow();
    for (let col = this.c; col < this.c + this.nc; col++) {
      for (let r = last; r >= this.r; r--) this.sh.set(r + this.nr, col, this.sh.get(r, col));
      for (let r = this.r; r < this.r + this.nr; r++) this.sh.set(r, col, '');
    }
    return this;
  }
  deleteCells() {
    const last = this.sh.getLastRow();
    for (let col = this.c; col < this.c + this.nc; col++) {
      for (let r = this.r; r <= last; r++) this.sh.set(r, col, this.sh.get(r + this.nr, col));
    }
    return this;
  }
  copyTo() { return this; }
  addDeveloperMetadata(key, value) {
    if (!this.wholeRow) throw new Error('mock: 줄 전체에만 꼬리표');
    this.sh.meta.push({ key, value, row: this.r });
    return this;
  }
  getDeveloperMetadata() {
    return this.wholeRow ? this.sh.meta.filter((m) => m.row === this.r).map((m) => this.sh.mdObj(m)) : [];
  }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
}

function loadScript(sheets, props = {}, net = { up: true }) {
  const logic = fs.readFileSync(path.join(__dirname, '../sheet/sheet-logic.js'), 'utf8');
  const cache = {};
  const lockState = { held: false };
  const ss = {
    sheets,
    getSheets: () => ss.sheets,
    getSheetByName: (n) => ss.sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); s._ss = ss; ss.sheets.push(s); return s; },
    setActiveSheet: (sh) => { ss.active = sh; },
    moveActiveSheet: (pos) => { const i = ss.sheets.indexOf(ss.active); ss.sheets.splice(i, 1); ss.sheets.splice(pos - 1, 0, ss.active); },
    getSpreadsheetTimeZone: () => 'Asia/Seoul',
    createDeveloperMetadataFinder: () => ({ withKey: (k) => ({ find: () => ss.sheets.flatMap((s) => s.createDeveloperMetadataFinder().withKey(k).find()) }) }),
  };
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, Dimension: { ROWS: 'ROWS' }, CopyPasteType: { PASTE_FORMAT: 'FORMAT' } },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, setProperties: (o) => Object.assign(props, o), deleteProperty: (k) => { delete props[k]; } }),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
    UrlFetchApp: {
      fetch: (url, opts) => {
        if (url.startsWith('https://openrouter.ai/') || url.startsWith('https://api.anthropic.com/')) {
          const r = (url.startsWith('https://api.anthropic.com/') ? net.anthropic : net.openrouter)(url, opts || {});
          return { getResponseCode: () => r.code, getContentText: () => JSON.stringify(r.body) };
        }
        net.calls = (net.calls || 0) + 1;
        if (!net.up) throw new Error('네트워크 없음');
        if (!url.startsWith('https://jehun8433.github.io/budget-app/sheet-logic.js')) throw new Error('unexpected url ' + url);
        return { getResponseCode: () => 200, getContentText: () => logic };
      },
      fetchAll: (reqs) => reqs.map((r) => ctx.UrlFetchApp.fetch(r.url, r)),
    },
    LockService: { getScriptLock: () => ({ waitLock() { if (lockState.held) throw new Error('잠금 안에서 다시 잠금'); lockState.held = true; }, releaseLock() { lockState.held = false; }, hasLock: () => lockState.held }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) },
    Utilities: { formatDate: (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, getUuid: () => Math.random().toString(16).slice(2) + '-0000-4000-8000-' + Date.now().toString(16) },
    module: undefined,
  };
  sheets.forEach((s) => (s._ss = ss));
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../sheet/Code.gs'), 'utf8'), ctx);
  const post = (body) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const clearCache = () => { for (const k of Object.keys(cache)) delete cache[k]; };
  return { ss, ctx, post, props, net, clearCache };
}

module.exports = { Sheet, loadScript };

import * as core from '../sheet/core';
import type { SheetAdapter } from '../sheet/core';
import { demoRows, demoSettings, demoWorkbook } from './demoSheet';
import type { Kind, BatchOp, LedgerData, NewEntry, OcrHints, OcrProvider, OcrResponse, OcrStatus, ItemDraft, ItemRecord, ItemRow, ItemsRef, PriceTagResponse, RowExpect, RowFields, SaveResult, SettingsChange, TableKey } from './types';

export interface SaveResponse {
  result: SaveResult;
  data: LedgerData;
}

/** 품목기록 전체 + 지출 줄 꼬리표 위치 (앱이 받아 두고 상세 화면에서 바로 보여 줌) */
export type ItemsIndex = { items: ItemRecord[]; tags: { sheet: string; row: number; id: string }[]; main: string; kinds: Kind[]; unkinded?: number };
export type KindPick = { kind: string; kindNew: boolean; kindUnit: string };
export type ItemsRead = { items: ItemDraft[]; results: { model: string; ok: boolean; error?: string; ms?: number; provider?: string }[] };

export interface Backend {
  kind: 'sheet' | 'demo';
  load(): Promise<LedgerData>;
  add(e: NewEntry): Promise<SaveResponse>;
  update(row: number, expect: RowExpect, fields: RowFields, sheet?: string): Promise<SaveResponse>;
  remove(row: number, expect: RowExpect, sheet?: string): Promise<SaveResponse>;
  settings(change: SettingsChange): Promise<SaveResponse>;
  tableAdd(table: TableKey, record: Record<string, unknown>): Promise<SaveResponse>;
  tableUpdate(table: TableKey, row: number, expect: Record<string, unknown>, record: Record<string, unknown>, sheet?: string): Promise<SaveResponse>;
  tableDelete(table: TableKey, row: number, expect: Record<string, unknown>, sheet?: string): Promise<SaveResponse>;
  assetSet(row: number, col: number, value: number | null, name: string): Promise<SaveResponse>;
  batch(ops: BatchOp[]): Promise<SaveResponse>; // 결과는 첫 작업 기준
  newYear(year: number): Promise<SaveResponse>; // 새 연도 지출 탭 만들기
  ocrStatus(): Promise<OcrStatus>;
  ocrSetKey(provider: OcrProvider, key: string): Promise<OcrStatus>; // 빈 문자열이면 키 지우기
  ocrReceipt(image: string, hints: OcrHints): Promise<OcrResponse>; // image: JPEG base64
  ocrPriceTag(image: string): Promise<PriceTagResponse>;
  itemsAdd(rows: ItemRow[]): Promise<{ added: number }>; // 앱 전용 '품목기록' 탭에 덧붙이기
  ocrItems(image: string): Promise<ItemsRead>;
  itemsForRow(ref: ItemsRef): Promise<{ items: ItemRecord[] }>;
  itemsIndex(): Promise<ItemsIndex>;
  itemsClassify(names: string[]): Promise<{ kinds: KindPick[] }>;
  itemsBackfill(): Promise<{ filled: number; left: number }>;
  itemsAttach(ref: ItemsRef, rows: Partial<ItemRow>[]): Promise<{ items: ItemRecord[] }>;
  itemsUpdate(ref: ItemsRef, r: number, expect: { name: string; amount: number | null }, fields: ItemDraft): Promise<{ items: ItemRecord[] }>;
  itemsDelete(ref: ItemsRef, r: number, expect: { name: string; amount: number | null }): Promise<{ items: ItemRecord[] }>;
}

export type ErrorCode = 'PIN_REQUIRED' | 'PIN_WRONG' | 'PIN_LOCKED' | 'PIN_NOT_SET' | 'OUTDATED' | 'NETWORK' | 'BAD_URL' | 'LOGIC_UNAVAILABLE' | 'NO_YEAR_TAB' | 'OCR_NO_KEY' | 'OCR_BAD_KEY' | 'OCR_BAD_IMAGE' | 'OCR_LIMIT' | '';

export class LedgerError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export const isPinError = (e: unknown) =>
  e instanceof LedgerError && (e.code === 'PIN_REQUIRED' || e.code === 'PIN_WRONG' || e.code === 'PIN_LOCKED');

/** 구글 Apps Script 웹 앱 주소로 연결. 모든 요청은 PIN과 함께 POST로 보냄 */
export function sheetBackend(url: string, pin: string): Backend {
  async function post(body: object) {
    let res: Response;
    const t0 = Date.now();
    let t1 = t0;
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...body, pin }),
      });
    } catch {
      throw new LedgerError(
        'NETWORK',
        "시트에 연결하지 못했어요. Apps Script [배포 관리]에서 액세스 권한이 '모든 사용자'인지 확인해 주세요. (그래도 안 되면 인터넷 연결과 주소를 확인해 주세요)",
      );
    }
    t1 = Date.now();
    const text = await res.text();
    const t2 = Date.now();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new LedgerError('BAD_URL', "시트 연결 주소가 올바르지 않거나, 배포 시 액세스 권한이 '모든 사용자'가 아니에요.");
    }
    if (!json.ok) {
      // PIN 기능 이전 버전의 시트 코드
      if (json.code === 'UNKNOWN_ACTION' || (!json.code && /알 수 없는 요청/.test(json.error || '')))
        throw new LedgerError('OUTDATED', '시트 쪽 코드가 예전 버전이에요. 새 코드로 업데이트해 주세요.');
      throw new LedgerError(json.code || '', json.error || '알 수 없는 오류가 났어요');
    }
    if (json.data?.timing) Object.assign(json.data.timing, { total: Date.now() - t0, wait: t1 - t0, download: t2 - t1, bytes: text.length, at: Date.now() });
    return json;
  }
  const save = async (body: object): Promise<SaveResponse> => {
    const json = await post(body);
    return { result: json.result, data: json.data };
  };
  return {
    kind: 'sheet',
    load: async () => (await post({ action: 'data' })).data,
    add: (entry) => save({ action: 'add', entry }),
    update: (row, expect, fields, sheet) => save({ action: 'update', row, expect, fields, sheet }),
    remove: (row, expect, sheet) => save({ action: 'delete', row, expect, sheet }),
    settings: (change) => save({ action: 'settings', change }),
    tableAdd: (table, record) => save({ action: 'table.add', table, record }),
    tableUpdate: (table, row, expect, record, sheet) => save({ action: 'table.update', table, row, expect, record, sheet }),
    tableDelete: (table, row, expect, sheet) => save({ action: 'table.delete', table, row, expect, sheet }),
    assetSet: (row, col, value, name) => save({ action: 'asset.set', row, col, value, name }),
    batch: (ops) => save({ action: 'batch', ops }),
    newYear: (year) => save({ action: 'ledger.newYear', year }),
    ocrStatus: async () => (await post({ action: 'ocr.status' })).result,
    ocrSetKey: async (provider, key) => (await post({ action: 'ocr.setKey', provider, key })).result,
    ocrReceipt: async (image, hints) => (await post({ action: 'ocr.receipt', image, hints })).result,
    ocrPriceTag: async (image) => (await post({ action: 'ocr.priceTag', image, hints: {} })).result,
    itemsAdd: async (rows) => (await post({ action: 'items.add', rows })).result,
    ocrItems: async (image) => (await post({ action: 'ocr.items', image })).result,
    itemsForRow: async (ref) => (await post({ action: 'items.forRow', ...ref })).result,
    itemsIndex: async () => (await post({ action: 'items.index' })).result,
    itemsClassify: async (names) => (await post({ action: 'items.classify', names })).result,
    itemsBackfill: async () => (await post({ action: 'items.backfill' })).result,
    itemsAttach: async (ref, rows) => (await post({ action: 'items.attach', ...ref, rows })).result,
    itemsUpdate: async (ref, r, expect, fields) => (await post({ action: 'items.update', ...ref, r, expect, fields })).result,
    itemsDelete: async (ref, r, expect) => (await post({ action: 'items.delete', ...ref, r, expect })).result,
  };
}

/** 메모리 속 워크북 (체험 모드) */
export function memoryWorkbook(sheets: Record<string, { values: unknown[][]; formulas: string[][] }>): core.Workbook {
  return {
    grid: (n) => sheets[n]?.values ?? null,
    formulas: (n) => sheets[n]?.formulas ?? null,
    write: (n, r, c, v) => {
      const sh = sheets[n];
      while (sh.values.length < r) {
        sh.values.push([]);
        sh.formulas.push([]);
      }
      sh.values[r - 1][c - 1] = v;
      sh.formulas[r - 1][c - 1] = '';
    },
    writeFormula: (n, r, c, f) => {
      const sh = sheets[n];
      if (!/^=[\d+\-\s]+$/.test(f)) throw new Error('체험 모드는 숫자 계산식만 지원해요');
      // 숫자 더하기·빼기만 계산
      const value = (f.slice(1).match(/[+-]?\s*\d+/g) ?? []).reduce((s2, t) => s2 + Number(t.replace(/\s/g, '')), 0);
      sh.values[r - 1][c - 1] = value;
      sh.formulas[r - 1][c - 1] = f;
    },
    deleteCells: (n, r, c, _nr, nc) => {
      const sh = sheets[n];
      for (let row = r; row <= sh.values.length; row++)
        for (let col = c; col < c + nc; col++) {
          sh.values[row - 1][col - 1] = sh.values[row]?.[col - 1] ?? '';
          sh.formulas[row - 1][col - 1] = sh.formulas[row]?.[col - 1] ?? '';
        }
    },
  };
}

/** 메모리 속 가짜 지출 탭 (체험 모드, 테스트용). 헤더는 2행, 데이터는 3행부터 */
export function memoryAdapter(rows: Record<string, unknown>[], year: number | null = null): SheetAdapter & { rows: Record<string, unknown>[] } {
  const FIRST = 3;
  const a = {
    rows,
    year,
    firstRow: () => FIRST,
    read: () => a.rows.map((values, i) => ({ r: FIRST + i, values })),
    insertRows: (before: number, count: number) => {
      a.rows.splice(before - FIRST, 0, ...Array.from({ length: count }, () => ({})));
    },
    deleteRow: (row: number) => {
      a.rows.splice(row - FIRST, 1);
    },
    copyFormat: () => {},
    writeRow: (row: number, fields: Record<string, unknown>) => {
      a.rows[row - FIRST] = { ...a.rows[row - FIRST], ...fields };
    },
  };
  return a;
}

export function demoBackend(): Backend {
  const tabs: core.LedgerTab[] = [{ name: '2026 지출내역', year: 2026, adapter: memoryAdapter(demoRows(), 2026) }];
  let settings: core.Settings = demoSettings();
  const sheets = demoWorkbook();
  const wb = memoryWorkbook(sheets);
  const names = () => ({ asset: '자금현황', event: '경조사', ledger: core.ledgerSortTabs(tabs)[0].name, ledgers: tabs.map((t) => t.name) });
  const tabOf = (name?: string) => core.ledgerTabByName(core.ledgerSortTabs(tabs), name);
  const voucherNames = (sheet?: string, date?: unknown) => {
    const t = sheet ? tabOf(sheet) : date ? core.ledgerTabFor(tabs, Number(String(date).slice(0, 4))) : null;
    return { ...names(), ledger: (t ?? core.ledgerSortTabs(tabs)[0]).name };
  };
  const data = (): LedgerData => {
    const sorted = core.ledgerSortTabs(tabs);
    const d = core.ledgerDataBlocks(core.ledgerMerged(sorted), 36, settings);
    const x = core.ledgerExtras(wb, names());
    // 체험 모드는 시트 수식 계산이 없으니 총자금을 직접 더함
    if (x.assets) {
      const ps = x.assets.items.filter((i) => !/상품권|지역화폐/.test(i.name));
      x.assets.current = ps.reduce((s, i) => s + i.values.reduce((t, v) => t + (v.value ?? 0), 0), 0);
      x.assets.items[0].values[0].value = (x.transfers ?? []).reduce((s, t) => s + (t.amount ?? 0), 0) + 8000000;
    }
    return {
      ...d,
      ...x,
      // 체험용 총자금 기록: 지금 총자금에서 거꾸로 지어낸 값
      snapshots: [10.5e6, 8.2e6, 6.6e6, 4.1e6, 2.3e6, 0].map((back, i) => ({
        ym: ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'][i],
        total: (x.assets?.current ?? 100e6) - back,
        loan: 350000000,
      })),
      plans: sorted.map((t) => ({ sheet: t.name, year: core.ledgerTabYear(t), deductions: core.ledgerPlanDeductions(sheets[t.name]?.values ?? null) })),
      autoUpdate: true,
      sheetName: sorted[0].name,
      ledgerTabs: sorted.map((t) => ({ name: t.name, year: core.ledgerTabYear(t) ?? 0, named: !!t.year })),
    };
  };
  const wrap = async (fn: () => SaveResult): Promise<SaveResponse> => {
    await new Promise((r) => setTimeout(r, 300));
    const result = fn();
    return { result, data: data() };
  };
  const run = (op: BatchOp): SaveResult => {
    switch (op.action) {
      case 'add':
        return core.ledgerAddTabs(core.ledgerSortTabs(tabs), op.entry);
      case 'update':
        return core.ledgerUpdate(tabOf(op.sheet).adapter, op.row, op.expect, op.fields);
      case 'table.add':
        return core.ledgerTableAdd(wb, op.table === 'voucher' ? voucherNames(undefined, op.record.date) : names(), op.table, op.record);
      case 'asset.adjust':
        return core.ledgerAssetAdjust(wb, names(), op.row, op.col, op.delta, op.name);
    }
  };
  // 체험 모드: 실제 AI 대신 지어낸 영수증 결과 (한 모델은 날짜를 못 읽은 것처럼)
  const demoOcr = async (hints: OcrHints): Promise<OcrResponse> => {
    await new Promise((r) => setTimeout(r, 1500));
    const v = (total: number, minor: string) => ({
      store: '동네김밥',
      date: hints.today,
      total,
      totalText: `받을금액 ${total.toLocaleString('ko-KR')}`,
      items: [
        { name: '참치김밥', amount: 4500 },
        { name: '라볶이', amount: 7000 },
      ],
      payText: '신용카드 ****1234',
      major: '생활비',
      minor,
      method: '국민',
    });
    const results = [
      { model: 'claude-haiku-5-5 (체험)', ok: true, value: v(11500, '외식/배달'), ms: 1500, provider: 'claude' as const },
      { model: 'google/gemma (체험)', ok: true, value: { ...v(11500, '외식/배달'), date: null }, ms: 1500 },
    ];
    return { results, merged: core.ocrMerge(results, hints), engine: 'claude' as const };
  };
  let demoTag = 0;
  const demoKinds = core.kindSeed();
  // 체험: 세탁세제를 몇 번 산 기록 (가격표 비교에서 '우리 집 기록'이 보이게)
  const demoBuy = (r: number, date: string, store: string, name: string, size: number, amount: number): ItemRecord => ({
    r, date, store, name, baseName: name, brand: name.split(' ')[0], size, unit: 'ml', qty: 1, amount, pack: 1, promo: '', source: '영수증', who: '서연', link: '', entry: '', kind: '세탁세제(액체)',
  });
  const demoItems: ItemRecord[] = [
    demoBuy(-1, '2026-11-14', '이마트', '리큐 세탁세제 2L', 2000, 8100),
    demoBuy(-2, '2026-09-20', '홈플러스', '퍼실 딥클린 2.2L', 2200, 12900),
    demoBuy(-3, '2026-07-02', '쿠팡', '다우니 세탁세제 3L', 3000, 16500),
    demoBuy(-4, '2026-04-11', '이마트', '리큐 세탁세제 2L', 2000, 9900),
  ];
  let demoItemNo = 2;
  const demoStatus = { hasKey: true, claude: true, openrouter: true, models: ['claude-haiku-5-5 (체험)', 'google/gemma (체험)'], usedToday: 0, dailyLimit: 30 };
  return {
    kind: 'demo',
    ocrStatus: async () => demoStatus,
    ocrSetKey: async () => demoStatus,
    ocrReceipt: (_image, hints) => demoOcr(hints),
    ocrPriceTag: async () => {
      await new Promise((r) => setTimeout(r, 1200));
      // 체험: 찍을 때마다 다른 세탁세제가 나오게 (우리 집 기록과 비교되게)
      const k = { kind: '세탁세제(액체)', kindNew: false, kindUnit: '100ml' };
      const pool = [
        { name: '퍼실 파워젤 딥클린 2.2L×2', baseName: '퍼실 파워젤', brand: '퍼실', size: 2200, unit: 'ml' as const, pack: 2, price: 31900, promoPrice: null, promo: '', store: '', ...k },
        { name: '리큐 호소딥클린 2L', baseName: '리큐 세탁세제', brand: '리큐', size: 2000, unit: 'ml' as const, pack: 1, price: 8900, promoPrice: 7900, promo: '', store: '', ...k },
        { name: '다우니 세탁세제 3L', baseName: '다우니 세탁세제', brand: '다우니', size: 3000, unit: 'ml' as const, pack: 1, price: 17900, promoPrice: null, promo: '1+1', store: '', ...k },
      ];
      const v = { ...pool[demoTag++ % pool.length], check: false };
      return { merged: v, unit: core.tagUnit(v), results: [{ model: 'claude-haiku-5-5 (체험)', ok: true, ms: 1200, provider: 'claude' as const }], engine: 'claude' as const };
    },
    itemsAdd: async (rows) => ({ added: rows.length }),
    // 체험: 품목은 이 기기 메모리에만 (지출의 '날짜|금액|내용'으로 묶음)
    ocrItems: async () => {
      await new Promise((r) => setTimeout(r, 1200));
      return {
        items: [
          { name: '다우니 섬유유연제 2.6L', baseName: '다우니 섬유유연제', brand: '다우니', size: 2600, unit: 'ml' as const, qty: 1, amount: 12900 },
          { name: '서울우유 1L', baseName: '서울우유 흰우유', brand: '서울우유', size: 1000, unit: 'ml' as const, qty: 2, amount: 5960 },
          { name: '신라면 5입', baseName: '신라면', brand: '농심', size: null, unit: '개' as const, qty: 1, amount: 4480 },
        ],
        results: [{ model: 'claude-haiku-5-5 (체험)', ok: true, ms: 1200, provider: 'claude' as const }],
      };
    },
    itemsForRow: async (ref) => ({ items: demoItems.filter((x) => x.entry === core.itemsEntryKey(ref.entry)) }),
    itemsIndex: async () => ({ items: [...demoItems], tags: [], main: '', kinds: demoKinds }),
    // 체험: 목록에서만 찾음 (AI 없이)
    itemsClassify: async (names) => ({
      kinds: names.map((n) => {
        const k = core.kindGuess(n, demoKinds);
        return k ? { kind: k.name, kindNew: false, kindUnit: k.unit } : { kind: '', kindNew: false, kindUnit: '' };
      }),
    }),
    itemsBackfill: async () => ({ filled: 0, left: 0 }),
    itemsAttach: async (ref, rows) => {
      const entry = core.itemsEntryKey(ref.entry);
      rows.forEach((x) => demoItems.push({ ...(x as ItemRecord), r: demoItemNo++, pack: 1, promo: '', link: 'demo', entry }));
      return { items: demoItems.filter((x) => x.entry === entry) };
    },
    itemsUpdate: async (ref, r, _expect, fields) => {
      const i = demoItems.findIndex((x) => x.r === r);
      if (i >= 0) demoItems[i] = { ...demoItems[i], ...fields };
      return { items: demoItems.filter((x) => x.entry === core.itemsEntryKey(ref.entry)) };
    },
    itemsDelete: async (ref, r) => {
      const i = demoItems.findIndex((x) => x.r === r);
      if (i >= 0) demoItems.splice(i, 1);
      return { items: demoItems.filter((x) => x.entry === core.itemsEntryKey(ref.entry)) };
    },
    load: async () => data(),
    add: (e) => wrap(() => run({ action: 'add', entry: e })),
    update: (row, expect, fields, sheet) => wrap(() => run({ action: 'update', row, expect, fields, sheet })),
    remove: (row, expect, sheet) => wrap(() => core.ledgerDelete(tabOf(sheet).adapter, row, expect)),
    settings: (change) =>
      wrap(() => {
        settings = core.ledgerSettingsApply(settings, change);
        return { row: 0, action: 'settings', newMonth: false };
      }),
    tableAdd: (table, record) => wrap(() => run({ action: 'table.add', table, record })),
    tableUpdate: (table, row, expect, record, sheet) =>
      wrap(() => core.ledgerTableUpdate(wb, table === 'voucher' ? voucherNames(sheet) : names(), table, row, expect, record)),
    tableDelete: (table, row, expect, sheet) => wrap(() => core.ledgerTableDelete(wb, table === 'voucher' ? voucherNames(sheet) : names(), table, row, expect)),
    assetSet: (row, col, value, name) => wrap(() => core.ledgerAssetSet(wb, names(), row, col, value, name)),
    batch: (ops) => wrap(() => ops.map(run)[0]),
    newYear: (year) =>
      wrap(() => {
        if (tabs.some((t) => core.ledgerTabYear(t) === year)) throw new Error(`${year}년 지출 탭이 이미 있어요`);
        const name = `${year} 지출내역`;
        const tab = { name, year, adapter: memoryAdapter([], year) };
        tabs.push(tab);
        // 최신 탭 통째로 복사 → 상품권 사용 내역(A~H, 3행부터)만 비움
        const src = sheets[core.ledgerSortTabs(tabs.filter((t) => t !== tab))[0].name];
        const values = src.values.map((r) => r.slice());
        for (let r = 2; r < values.length && values[r].slice(0, 8).some((x) => x !== ''); r++) for (let c = 0; c < 8; c++) values[r][c] = '';
        sheets[name] = { values, formulas: src.formulas.map((r) => r.slice()) };
        return core.ledgerSeedYear(tab, tabs);
      }),
  };
}

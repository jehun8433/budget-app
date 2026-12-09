import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { demoBackend, isPinError, LedgerError, sheetBackend, type Backend, type ItemsIndex, type ItemsRead, type SaveResponse } from '../api';
import { clearDataCache, loadConfig, loadDataCache, saveConfig, saveDataCache, takeConnectFromUrl, type Config } from '../config';
import type { BatchOp, LedgerData, MonthBlock, NewEntry, RowFields, SettingsChange, SheetRow, TableKey } from '../types';

interface Ledger {
  ready: boolean;
  config: Config;
  backend: Backend | null;
  data: LedgerData | null;
  loading: boolean;
  syncing: boolean; // 저장해 둔 내용을 보여 주는 중, 시트에서 최신 내용을 받는 중
  error: string;
  blocker: LedgerError | null; // PIN 필요 / 시트 코드 업데이트 필요
  monthIdx: number;
  month: MonthBlock | null;
  setMonthIdx: (i: number) => void;
  refresh: () => Promise<void>;
  add: (e: NewEntry) => Promise<void>;
  update: (r: SheetRow, f: RowFields) => Promise<void>;
  remove: (r: SheetRow) => Promise<void>;
  changeSettings: (c: SettingsChange) => Promise<void>;
  addRecord: (table: TableKey, record: Record<string, unknown>, toast: string) => Promise<void>;
  updateRecord: (table: TableKey, row: number, expect: Record<string, unknown>, record: Record<string, unknown>, toast: string, sheet?: string) => Promise<void>;
  deleteRecord: (table: TableKey, row: number, expect: Record<string, unknown>, toast: string, sheet?: string) => Promise<void>;
  newYear: (year: number) => Promise<void>;
  setAsset: (row: number, col: number, value: number | null, name: string) => Promise<void>;
  batch: (ops: BatchOp[], toast: string) => Promise<void>;
  connect: (url: string, pin: string) => Promise<void>;
  startDemo: () => Promise<void>;
  disconnect: () => Promise<void>;
  submitPin: (pin: string) => Promise<void>;
  forgetPin: () => Promise<void>;
  setMe: (me: string) => Promise<void>;
  toast: string;
  showToast: (msg: string) => void;
  /** 저장을 기다리지 않고 화면을 닫음: 뒤에서 시트에 쓰고, 실패하면 홈에 남겨 다시 시도 */
  outbox: Pending[];
  saveLater: (job: { label: string; entry?: NewEntry; ops?: BatchOp[]; msg?: string; ask?: ItemsAsk }) => void;
  /** 저장 뒤 '품목도 기록할까요?' (영수증 사진이 있으면 그 사진으로) */
  itemsIdx: ItemsIndex | null;
  reloadItems: () => void;
  itemsAsk: (ItemsAsk & { label: string }) | null;
  setItemsAsk: (v: (ItemsAsk & { label: string }) | null) => void;
  retryPending: (id: number) => void;
  dropPending: (id: number) => void;
}

const Ctx = createContext<Ledger | null>(null);

export function useLedger(): Ledger {
  const v = useContext(Ctx);
  if (!v) throw new Error('LedgerProvider가 필요해요');
  return v;
}

export interface ItemsAsk {
  entry: NewEntry;
  image?: string; // 영수증·주문 내역 사진 (JPEG base64)
  pre?: Promise<ItemsRead>; // 저장하는 동안 미리 읽어 둔 품목 (기록은 물어본 뒤에)
}

export interface Pending {
  id: number;
  label: string;
  ask?: ItemsAsk;
  entry?: NewEntry;
  ops?: BatchOp[];
  msg?: string;
  error?: string; // 있으면 실패, 없으면 저장 중
}

const EMPTY: Config = { mode: null, url: '', me: '', pin: '' };
const expectOf = (r: SheetRow) => ({ major: r.major, minor: r.minor, memo: r.memo });

function describe(res: SaveResponse, label: string): string {
  const r = res.result;
  const what =
    r.action === 'fill'
      ? '빈칸을 채웠어요'
      : r.action === 'merge'
        ? '기존 줄에 합쳤어요'
        : r.action === 'insert'
          ? '새 줄로 추가했어요'
          : r.action === 'delete'
            ? '줄을 삭제했어요'
            : '수정했어요';
  return `${r.newMonth ? '새 달 줄을 만들고 ' : ''}${label} ${what}`;
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [config, setConfig] = useState<Config>(EMPTY);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [data, setData] = useState<LedgerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  // 쓰기 결과가 먼저 오면, 그보다 먼저 출발한 '불러오기' 결과로 덮어쓰지 않게
  const gen = useRef(0);
  const put = useCallback((d: LedgerData) => {
    gen.current++;
    setData(d);
  }, []);
  const [error, setError] = useState('');
  const [blocker, setBlocker] = useState<LedgerError | null>(null);
  // 고른 달은 '몇 번째'가 아니라 연·월로 기억 (새 달·새 연도 탭이 위에 생겨도 그대로)
  const [monthKey, setMonthKey] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const updateConfig = useCallback(async (c: Config) => {
    setConfig(c);
    await saveConfig(c);
  }, []);

  // 시작: 저장된 설정 + 초대 링크(#connect=...)
  useEffect(() => {
    (async () => {
      let c = await loadConfig();
      const invited = takeConnectFromUrl();
      if (invited) c = { ...c, mode: 'sheet', url: invited };
      if (!c.mode && process.env.EXPO_PUBLIC_SEED === '1') c = { ...c, mode: 'demo', me: c.me || '민준' };
      await saveConfig(c);
      setConfig(c);
      if (c.mode === 'sheet' && c.url) {
        // 지난번 내용을 먼저 보여 주고, 최신 내용은 뒤에서 받아 바꿈
        const saved = c.pin ? await loadDataCache<LedgerData>(c.url) : null;
        if (saved) {
          setData(saved);
          setSyncing(true);
        }
        setBackend(sheetBackend(c.url, c.pin));
      }
      if (c.mode === 'demo') setBackend(demoBackend());
      setReady(true);
    })();
  }, []);

  const handleError = useCallback((e: unknown) => {
    if (e instanceof LedgerError && (isPinError(e) || e.code === 'PIN_NOT_SET' || e.code === 'OUTDATED')) {
      setBlocker(e);
      setData(null);
      setSyncing(false);
      if (isPinError(e)) clearDataCache();
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!backend) return;
    setLoading(true);
    setError('');
    const g = gen.current;
    try {
      const d = await backend.load();
      if (g === gen.current) setData(d);
      setBlocker(null);
    } catch (e: any) {
      handleError(e);
      setError(e?.message || '시트를 불러오지 못했어요');
    } finally {
      setLoading(false);
    }
  }, [backend, handleError]);

  // 연결(백엔드)이 바뀌면 불러오기 (불러오는 동안은 data가 비어 있어 로딩 화면이 보임)
  useEffect(() => {
    if (!backend) return;
    let cancelled = false;
    const g = gen.current;
    backend
      .load()
      .then((d) => {
        if (cancelled) return;
        if (g === gen.current) setData(d);
        setBlocker(null);
        setError('');
      })
      .catch((e: any) => {
        if (cancelled) return;
        handleError(e);
        setError(e?.message || '시트를 불러오지 못했어요');
      })
      .finally(() => {
        if (!cancelled) setSyncing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [backend, handleError]);

  // 시트에서 받은 내용은 이 휴대폰에 저장 (다음에 열 때 바로 보여 주기용). 저장본은 화면에 이미 있으니 다시 안 씀
  useEffect(() => {
    if (!data || syncing || backend?.kind !== 'sheet' || !config.url || !config.pin) return;
    const t = setTimeout(() => saveDataCache(config.url, data), 300);
    return () => clearTimeout(t);
  }, [data, syncing, backend, config.url, config.pin]);

  // 앱으로 돌아올 때 새로고침 (상대방이 입력한 내역 반영)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const run = useCallback(
    async (fn: () => Promise<SaveResponse>, label: string) => {
      try {
        const res = await fn();
        put(res.data);
        showToast(describe(res, label));
        return res;
      } catch (e) {
        if (isPinError(e)) handleError(e);
        throw e;
      }
    },
    [showToast, handleError, put],
  );

  const add = useCallback(
    async (e: NewEntry) => {
      await run(() => backend!.add(e), e.minor);
      const [y, m] = e.date.split('-').map(Number);
      setMonthKey(y * 12 + m);
    },
    [backend, run],
  );
  const update = useCallback(
    async (r: SheetRow, f: RowFields) => {
      await run(async () => {
        const res = await backend!.update(r.row, expectOf(r), f, r.sheet);
        if (r.amount === null && f.amount) res.result = { ...res.result, action: 'fill' };
        return res;
      }, r.minor);
    },
    [backend, run],
  );
  const changeSettings = useCallback(
    async (c: SettingsChange) => {
      try {
        const res = await backend!.settings(c);
        put(res.data);
        const label = c.kind === 'category' ? (c.minor ? `${c.major} › ${c.minor}` : c.major) : c.name;
        showToast(`'${label}'을(를) ${c.op === 'add' ? '추가했어요' : '목록에서 뺐어요'}`);
      } catch (e: any) {
        if (isPinError(e)) handleError(e);
        if (e instanceof LedgerError && e.code === 'OUTDATED') throw new LedgerError('OUTDATED', '시트 코드를 새 버전으로 업데이트하면 쓸 수 있어요.');
        throw e;
      }
    },
    [backend, showToast, handleError, put],
  );
  // 수입·이체·경조사·자금현황 (토스트 문구를 직접 받음)
  const plain = useCallback(
    async (fn: () => Promise<SaveResponse>, msg: string) => {
      try {
        const res = await fn();
        put(res.data);
        if (msg) showToast(msg);
      } catch (e) {
        if (isPinError(e)) handleError(e);
        throw e;
      }
    },
    [showToast, handleError, put],
  );
  const addRecord = useCallback((t: TableKey, rec: Record<string, unknown>, msg: string) => plain(() => backend!.tableAdd(t, rec), msg), [backend, plain]);
  const updateRecord = useCallback(
    (t: TableKey, row: number, ex: Record<string, unknown>, rec: Record<string, unknown>, msg: string, sheet?: string) =>
      plain(() => backend!.tableUpdate(t, row, ex, rec, sheet), msg),
    [backend, plain],
  );
  const deleteRecord = useCallback(
    (t: TableKey, row: number, ex: Record<string, unknown>, msg: string, sheet?: string) => plain(() => backend!.tableDelete(t, row, ex, sheet), msg),
    [backend, plain],
  );
  const newYear = useCallback(
    async (year: number) => {
      await plain(() => backend!.newYear(year), `${year} 지출내역 탭을 만들고 1월 고정 항목을 넣었어요`);
    },
    [backend, plain],
  );
  const batch = useCallback(
    async (ops: BatchOp[], msg: string) => {
      await plain(() => backend!.batch(ops), msg);
      const first = ops[0];
      if (first?.action === 'add') setMonthKey(Number(first.entry.date.slice(0, 4)) * 12 + Number(first.entry.date.slice(5, 7)));
    },
    [backend, plain],
  );
  // 뒤에서 저장하기
  const [outbox, setOutbox] = useState<Pending[]>([]);
  const [itemsAsk, setItemsAsk] = useState<(ItemsAsk & { label: string }) | null>(null);
  // 품목기록은 홈이 뜬 뒤 뒤에서 한 번 받아 둠 → 상세 화면을 열면 기다리지 않고 바로 보임
  const [itemsIdx, setItemsIdx] = useState<ItemsIndex | null>(null);
  const backfilled = useRef<unknown>(null);
  const reloadItems = useCallback(() => {
    backend
      ?.itemsIndex()
      .then((idx) => {
        setItemsIdx(idx);
        // 종류가 빈 예전 품목이 있으면 뒤에서 한 번 종류 붙이기 (연결마다 한 번, 품목기록 '종류' 칸만)
        if (idx.unkinded && backfilled.current !== backend) {
          backfilled.current = backend;
          backend
            .itemsBackfill()
            .then((r) => (r.filled ? backend.itemsIndex().then(setItemsIdx) : undefined))
            .catch(() => {});
        }
      })
      .catch(() => {}); // 못 받으면 상세 화면이 그 지출 것만 따로 불러옴
  }, [backend]);
  // 가계부를 새로 받을 때마다(저장 후 포함) 같이 새로 받음 → 줄이 밀려도 꼬리표 위치가 맞음
  useEffect(() => {
    if (!data) return;
    const t = setTimeout(reloadItems, 1500); // 첫 화면 불러오기와 겹치지 않게 조금 뒤에
    return () => clearTimeout(t);
  }, [data, reloadItems]);
  const [idxOwner, setIdxOwner] = useState(backend);
  if (idxOwner !== backend) {
    // 연결이 바뀌면(끊기·다른 시트·체험) 받아 둔 품목은 버림
    setIdxOwner(backend);
    setItemsIdx(null);
  }
  const nextId = useRef(1);
  const runPending = useCallback(
    async (p: Pending) => {
      setOutbox((o) => o.map((x) => (x.id === p.id ? { ...x, error: undefined } : x)));
      try {
        if (p.entry) await add(p.entry);
        else await batch(p.ops ?? [], p.msg ?? '');
        setOutbox((o) => o.filter((x) => x.id !== p.id));
        if (p.ask) setItemsAsk({ ...p.ask, label: p.label });
      } catch (e: any) {
        const msg = e?.message || '저장하지 못했어요';
        setOutbox((o) => o.map((x) => (x.id === p.id ? { ...x, error: msg } : x)));
        showToast(`'${p.label}' 저장하지 못했어요 · 홈에서 다시 시도할 수 있어요`);
      }
    },
    [add, batch, showToast],
  );
  const saveLater = useCallback(
    (job: { label: string; entry?: NewEntry; ops?: BatchOp[]; msg?: string; ask?: ItemsAsk }) => {
      // 영수증 사진이 있으면 저장과 동시에 품목을 미리 읽어 둠 → '기록하기'를 누르면 바로 나옴 (시트에는 안 씀)
      const ask = job.ask?.image && backend && !job.ask.pre ? { ...job.ask, pre: backend.ocrItems(job.ask.image) } : job.ask;
      ask?.pre?.catch(() => {});
      const p: Pending = { id: nextId.current++, ...job, ask };
      setOutbox((o) => [...o, p]);
      runPending(p);
    },
    [runPending, backend],
  );
  const retryPending = useCallback(
    (id: number) => {
      const p = outbox.find((x) => x.id === id);
      if (p) runPending(p);
    },
    [outbox, runPending],
  );
  const dropPending = useCallback((id: number) => setOutbox((o) => o.filter((x) => x.id !== id)), []);

  const setAsset = useCallback((row: number, col: number, v: number | null, name: string) => plain(() => backend!.assetSet(row, col, v, name), ''), [backend, plain]);

  const remove = useCallback(async (r: SheetRow) => void (await run(() => backend!.remove(r.row, expectOf(r), r.sheet), r.minor)), [backend, run]);

  const connect = useCallback(
    async (url: string, pin: string) => {
      const b = sheetBackend(url, pin);
      await b.load();
      await updateConfig({ ...config, mode: 'sheet', url, pin });
      setBlocker(null);
      setData(null);
      setMonthKey(null);
      setBackend(b);
    },
    [config, updateConfig],
  );
  const startDemo = useCallback(async () => {
    await updateConfig({ ...config, mode: 'demo' });
    setBlocker(null);
    setData(null);
    setMonthKey(null);
    setBackend(demoBackend());
  }, [config, updateConfig]);
  const disconnect = useCallback(async () => {
    await updateConfig({ ...EMPTY, me: config.me });
    await clearDataCache();
    setBlocker(null);
    setBackend(null);
    setData(null);
  }, [config, updateConfig]);
  const submitPin = useCallback(
    async (pin: string) => {
      const b = sheetBackend(config.url, pin);
      try {
        const d = await b.load();
        await updateConfig({ ...config, pin });
        setBackend(b);
        setData(d);
        setBlocker(null);
      } catch (e: any) {
        setBlocker(e instanceof LedgerError ? e : new LedgerError('', e?.message || '확인하지 못했어요'));
      }
    },
    [config, updateConfig],
  );
  const forgetPin = useCallback(async () => {
    await updateConfig({ ...config, pin: '' });
    await clearDataCache();
    setBackend(sheetBackend(config.url, ''));
  }, [config, updateConfig]);
  const setMe = useCallback(async (me: string) => updateConfig({ ...config, me }), [config, updateConfig]);

  // 고른 달 → 없으면 이번 달(달력) → 없으면 가장 최근 달
  const months = data?.months ?? [];
  const today = new Date();
  const keyOf = (b: MonthBlock) => b.year * 12 + b.month;
  let monthIdx = monthKey === null ? -1 : months.findIndex((b) => keyOf(b) === monthKey);
  if (monthIdx < 0) monthIdx = months.findIndex((b) => keyOf(b) === today.getFullYear() * 12 + today.getMonth() + 1);
  if (monthIdx < 0) monthIdx = 0;
  const month = months[monthIdx] ?? null;
  const setMonthIdx = useCallback(
    (i: number) => {
      const b = data?.months[i];
      if (b) setMonthKey(b.year * 12 + b.month);
    },
    [data],
  );

  const value = useMemo<Ledger>(
    () => ({
      ready, config, backend, data, loading, syncing, error, blocker, monthIdx, month, setMonthIdx, refresh, add, update, remove, changeSettings, addRecord, updateRecord, deleteRecord, setAsset, batch, newYear,
      connect, startDemo, disconnect, submitPin, forgetPin, setMe, toast, showToast, outbox, saveLater, retryPending, dropPending, itemsAsk, setItemsAsk, itemsIdx, reloadItems,
    }),
    [ready, config, backend, data, loading, syncing, error, blocker, monthIdx, month, setMonthIdx, refresh, add, update, remove, changeSettings, addRecord, updateRecord, deleteRecord, setAsset, batch, newYear, connect, startDemo, disconnect, submitPin, forgetPin, setMe, toast, showToast, outbox, saveLater, retryPending, dropPending, itemsAsk, itemsIdx, reloadItems],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 줄 주소: 연도별 탭이 있으니 '행번호@탭이름' */
export const rowId = (r: { row: number; sheet?: string }) => (r.sheet ? `${r.row}@${r.sheet}` : String(r.row));

const sameId = (r: { row: number; sheet?: string }, id: string) => {
  const [n, sheet] = id.split('@');
  return r.row === Number(n) && (!sheet || r.sheet === sheet);
};

/** 지출 줄 찾기 */
export function findRow(data: LedgerData | null, id: string): SheetRow | null {
  if (!data) return null;
  for (const m of data.months) for (const r of m.rows) if (sameId(r, id)) return r;
  return null;
}

/** 상품권 사용 줄 찾기 */
export function findVoucher(data: LedgerData | null, id: string) {
  return (data?.vouchers ?? []).find((v) => sameId(v, id)) ?? null;
}

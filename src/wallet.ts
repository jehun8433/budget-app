// 지갑: 자금현황의 상품권·지역화폐 줄 + 사용 기록(지출내역 K~R의 결제수단, A~H 상품권 표) + 충전(토스 이체)
import type { AssetItem, LedgerData, SheetRow, TransferRow, VoucherRow } from './types';

export const QUASI = /상품권|쿠폰|화폐|페이/;
const TOKENS = ['경기', '서울', '인천', '부산', '온누리', '신세계', '현대', '롯데', '갤러리아', 'CJ', '이마트', '컬쳐', '해피'];

export interface WalletBalance {
  person: string;
  col: number;
  value: number;
  editable: boolean;
}

export interface Wallet {
  item: AssetItem;
  kind: 'local' | 'voucher'; // 지역화폐·페이 / 상품권·쿠폰
  label: string; // 화면 이름
  tokens: string[]; // 결제수단·상품권명과 맞춰 볼 낱말
  balances: WalletBalance[];
  total: number;
}

export interface WalletActivity {
  key: string;
  date: string;
  title: string;
  sub: string;
  amount: number; // + 충전·받음, − 사용
}

const tokensOf = (s: string) => TOKENS.filter((t) => s.includes(t));

export function wallets(data: LedgerData | null): Wallet[] {
  const a = data?.assets;
  if (!a) return [];
  return a.items
    .filter((i) => QUASI.test(i.name))
    .map((item) => {
      const kind: Wallet['kind'] = /화폐|페이/.test(item.name) ? 'local' : 'voucher';
      const label = item.name === item.place || !item.place ? item.name : kind === 'voucher' ? `${item.place} ${item.name}` : item.name;
      const balances = item.values.map((v, k) => ({ person: a.people[k], col: v.col, value: v.value ?? 0, editable: v.editable }));
      return { item, kind, label, tokens: tokensOf(`${item.name} ${item.place}`), balances, total: balances.reduce((s, b) => s + b.value, 0) };
    });
}

const hits = (w: Wallet, text: string) => !!text && (w.tokens.length ? w.tokens.some((t) => text.includes(t)) : text.includes(w.item.place || w.item.name));

/** 지출 결제수단(예: 경기화폐)에 맞는 지역화폐 지갑 */
export function walletForMethod(data: LedgerData | null, method: string): Wallet | null {
  return wallets(data).find((w) => w.kind === 'local' && hits(w, method)) ?? null;
}

/** 상품권명(예: 신세계)에 맞는 상품권 지갑들 (잔액 많은 순) */
export function walletsForBrand(data: LedgerData | null, brand: string): Wallet[] {
  return wallets(data)
    .filter((w) => w.kind === 'voucher' && hits(w, brand))
    .sort((x, y) => y.total - x.total);
}

/** 상품권 사용 표에 쓰는 상품권명 후보 */
export function voucherBrands(data: LedgerData | null): string[] {
  const set = new Set<string>();
  wallets(data)
    .filter((w) => w.kind === 'voucher')
    .forEach((w) => w.item.place && set.add(w.item.place));
  (data?.vouchers ?? []).forEach((v) => v.brand && set.add(v.brand));
  return [...set];
}

/** 지갑의 최근 움직임: 사용(지출·상품권 표) + 충전(토스 이체 비고에 지갑 이름) */
export function walletActivity(data: LedgerData, w: Wallet): WalletActivity[] {
  const out: WalletActivity[] = [];
  if (w.kind === 'local') {
    data.months.forEach((m) =>
      m.rows
        .filter((r: SheetRow) => r.amount !== null && hits(w, r.method))
        .forEach((r) => out.push({ key: `l${r.row}`, date: r.date || `${m.year}-${String(m.month).padStart(2, '0')}-00`, title: r.memo || r.minor, sub: `${r.minor} · ${r.payer === '-' ? '공용' : r.payer}`, amount: -(r.amount ?? 0) })),
    );
    (data.transfers ?? [])
      .filter((t: TransferRow) => hits(w, t.note))
      .forEach((t) => out.push({ key: `t${t.row}`, date: t.date, title: '충전', sub: `${t.who} · 토스에서`, amount: Math.abs(t.amount ?? 0) }));
  } else {
    (data.vouchers ?? [])
      .filter((v: VoucherRow) => hits(w, v.brand))
      .forEach((v) => out.push({ key: `v${v.row}`, date: v.date, title: v.memo || v.minor, sub: `${v.brand} · ${v.user}`, amount: -(v.amount ?? 0) }));
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** 이번 달(달력 기준) 사용 합계 */
export function walletMonthUse(data: LedgerData, w: Wallet, today = new Date()): number {
  const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  return walletActivity(data, w)
    .filter((a) => a.amount < 0 && a.date.startsWith(ym))
    .reduce((s, a) => s - a.amount, 0);
}

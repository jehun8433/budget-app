// 자금 흐름 리포트: 월별 수입·지출, 총자금 추이·예측, 자산 구성, 대출 상환
import type { AssetInfo, LedgerData } from './types';

const ymKey = (y: number, m: number) => y * 12 + m;

export interface FlowMonth {
  year: number;
  month: number;
  income: number;
  expense: number;
  hasIncome: boolean;
}

/** 최근 n달 수입·지출 (오래된 순). 수입은 시트의 '월' 칸 기준 */
export function cashflow(data: LedgerData, n = 6, today = new Date()): FlowMonth[] {
  const now = ymKey(today.getFullYear(), today.getMonth() + 1);
  const blocks = data.months.filter((b) => ymKey(b.year, b.month) <= now).slice(0, n);
  return blocks
    .map((b) => {
      const inc = (data.income?.rows ?? []).filter((r) => r.month === b.month && r.amount !== null && (!r.date || r.date.slice(0, 4) === String(b.year)));
      return {
        year: b.year,
        month: b.month,
        income: inc.reduce((s, r) => s + (r.amount ?? 0), 0),
        expense: b.rows.reduce((s, r) => s + (r.amount ?? 0), 0),
        hasIncome: inc.length > 0,
      };
    })
    .reverse();
}

/** 대출: 올해 갚은 원금·낸 이자 (지출 분류 '대출' > 원금 / 이자) */
export function loanPaid(data: LedgerData, year: number) {
  const rows = data.months.filter((b) => b.year === year).flatMap((b) => b.rows.filter((r) => r.major === '대출' && r.amount !== null));
  const sum = (k: string) => rows.filter((r) => r.minor.includes(k)).reduce((s, r) => s + (r.amount ?? 0), 0);
  return { principal: sum('원금'), interest: sum('이자'), months: new Set(rows.map((r) => r.month)).size };
}

/** 자산 구성 묶음 (상품권·지역화폐 제외) */
const GROUPS: [string, RegExp][] = [
  ['주식·투자', /주식|ETF|펀드|투자|코인/],
  ['예금·적금', /예금|적금|저축|도약|비상금|고정필수금|CMA|파킹/],
  ['청약', /청약/],
];
export function composition(a: AssetInfo | null | undefined): { name: string; value: number }[] {
  if (!a) return [];
  const sums = new Map<string, number>();
  a.items
    .filter((i) => !/상품권|쿠폰|화폐|페이/.test(i.name))
    .forEach((i) => {
      const g = GROUPS.find(([, re]) => re.test(i.name))?.[0] ?? '기타';
      sums.set(g, (sums.get(g) ?? 0) + i.values.reduce((s, v) => s + (v.value ?? 0), 0));
    });
  return [...GROUPS.map(([n]) => n), '기타'].filter((n) => (sums.get(n) ?? 0) > 0).map((name) => ({ name, value: sums.get(name)! }));
}

/** 총자금 추이 기울기(최소제곱, 달마다 늘어나는 금액)와 목표 도달 예상 */
export function projection(snaps: { ym: string; total: number }[], target: number | null) {
  if (snaps.length < 3) return null;
  const pts = snaps.map((s) => ({ x: Number(s.ym.slice(0, 4)) * 12 + Number(s.ym.slice(5, 7)), y: s.total }));
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const den = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (!den) return null;
  const slope = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / den;
  const last = pts[n - 1];
  let reach: { year: number; month: number } | null = null;
  if (target !== null && slope > 0 && last.y < target) {
    const k = last.x + Math.ceil((target - last.y) / slope);
    reach = { year: Math.floor((k - 1) / 12), month: ((k - 1) % 12) + 1 };
  }
  return { slope, reach };
}

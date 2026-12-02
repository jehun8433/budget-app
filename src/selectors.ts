import type { IncomeRow, LedgerData, MonthBlock, SheetRow } from './types';

export const filledRows = (m: MonthBlock | null) => (m?.rows ?? []).filter((r) => r.amount !== null);
export const emptyRows = (m: MonthBlock | null) => (m?.rows ?? []).filter((r) => r.amount === null);
export const sum = (rows: SheetRow[]) => rows.reduce((s, r) => s + (r.amount ?? 0), 0);

/** 금액 있는 줄을 날짜 최신순으로 (날짜 없는 줄은 뒤로) */
export function byRecent(rows: SheetRow[]): SheetRow[] {
  return [...rows].sort((a, b) => (a.date === b.date ? b.row - a.row : a.date < b.date ? 1 : -1));
}

export function breakdown(rows: SheetRow[], keyOf: (r: SheetRow) => string): [string, number][] {
  const m = new Map<string, number>();
  rows.forEach((r) => {
    const k = keyOf(r) || '(없음)';
    m.set(k, (m.get(k) ?? 0) + (r.amount ?? 0));
  });
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** 지난달 같은 날짜까지 쓴 돈 (비교용). 지난달 날짜 정보가 없으면 null */
export function lastMonthSameDay(months: MonthBlock[], idx: number, today = new Date()): number | null {
  const cur = months[idx];
  const prev = months[idx + 1];
  if (!cur || !prev) return null;
  const isCurrent = cur.year === today.getFullYear() && cur.month === today.getMonth() + 1;
  const day = isCurrent ? today.getDate() : 31;
  const rows = filledRows(prev).filter((r) => r.date && Number(r.date.slice(8, 10)) <= day);
  if (!filledRows(prev).some((r) => r.date)) return null;
  return sum(rows);
}

/** 짧은 금액: 1,234,000 → "123만", 45,000 → "4.5만" */
export function shortWon(n: number): string {
  if (n >= 100000000) return `${Math.round(n / 10000000) / 10}억`;
  if (n >= 100000) return `${Math.round(n / 10000)}만`;
  if (n >= 10000) return `${Math.round(n / 1000) / 10}만`;
  return n.toLocaleString('ko-KR');
}

/** 그 달(시트의 '월' 칸 기준) 수입 */
export function monthIncome(data: LedgerData | null, m: MonthBlock | null): IncomeRow[] {
  if (!data?.income || !m) return [];
  return data.income.rows.filter((r) => r.month === m.month && r.amount !== null && (!r.date || r.date.slice(0, 4) === String(m.year)));
}

// 예산: 앱설정 탭의 월 예산과 그 달 지출 비교
import type { Budget, LedgerData, MonthBlock, SheetRow } from './types';

// 내용에 '(22)' 같은 금액 표기가 있으면 그때그때 쓴 지출 (변동비)
const TAG = /\(\d+(\.\d+)?\)/;

export interface BudgetLine {
  budget: Budget;
  used: number;
  rows: SheetRow[];
  ratio: number; // 사용률 (1 = 100%)
  over: boolean;
  fixed: boolean; // 대출·보험처럼 정해진 날 한 번에 나가는 지출
  pace: 'fast' | 'ok' | null; // 변동비만: 오늘까지 지나간 날짜 대비 많이 썼으면 fast
  children: BudgetLine[]; // 같은 대분류의 소분류 예산
}

export interface BudgetStatus {
  lines: BudgetLine[]; // 대분류 단위 (소분류 예산은 children)
  total: number; // 예산 합계
  used: number; // 예산이 있는 분류에서 쓴 돈
  unbudgeted: { major: string; used: number }[]; // 예산 없는 분류의 지출
  dayRatio: number | null; // 이번 달이면 지나간 날 비율, 아니면 null
  daysLeft: number | null;
}

/** 예산 제안에 쓰는 달 이름: '9~11월' */
export function suggestionLabel(data: LedgerData, today = new Date()): string {
  const ms = pastMonths(data, today);
  if (!ms.length) return '';
  const a = ms[ms.length - 1];
  const b = ms[0];
  return ms.length === 1 ? `${b.month}월` : `${a.month}~${b.month}월 (${ms.length}달)`;
}

/** 지난 3달(이번 달 제외) */
function pastMonths(data: LedgerData, today: Date): MonthBlock[] {
  const now = today.getFullYear() * 12 + today.getMonth() + 1;
  return data.months.filter((m) => m.year * 12 + m.month < now).slice(0, 3);
}

/** 고정비: 지난 3달 매달 나왔고, 내용이 모두 금액 표기 없는 고정 항목(대출 '8회차', 보험 'KB 보험')인 대분류 */
export function fixedMajors(data: LedgerData, today = new Date()): Set<string> {
  const past = pastMonths(data, today);
  if (!past.length) return new Set();
  const filled = (m: MonthBlock) => m.rows.filter((r) => r.amount !== null);
  const every = data.categories.map((c) => c.major).filter((major) => past.every((m) => filled(m).some((r) => r.major === major)));
  const variable = new Set(past.flatMap(filled).filter((r) => TAG.test(r.memo) || !r.memo || r.payer === '-').map((r) => r.major));
  return new Set(every.filter((m) => !variable.has(m)));
}

export function budgetStatus(data: LedgerData, block: MonthBlock | null, today = new Date()): BudgetStatus {
  const budgets = data.budgets ?? [];
  const rows = (block?.rows ?? []).filter((r) => r.amount !== null);
  const isCurrent = !!block && block.year === today.getFullYear() && block.month === today.getMonth() + 1;
  const daysIn = block ? new Date(block.year, block.month, 0).getDate() : 30;
  const dayRatio = isCurrent ? today.getDate() / daysIn : null;
  const fixed = fixedMajors(data, today);

  const make = (b: Budget): BudgetLine => {
    const rs = rows.filter((r) => r.major === b.major && (!b.minor || r.minor === b.minor));
    const used = rs.reduce((s, r) => s + (r.amount ?? 0), 0);
    const ratio = b.amount ? used / b.amount : 0;
    const isFixed = fixed.has(b.major);
    return {
      budget: b,
      used,
      rows: rs,
      ratio,
      over: used > b.amount,
      fixed: isFixed,
      pace: dayRatio === null || isFixed ? null : ratio > dayRatio + 0.15 ? 'fast' : 'ok',
      children: [],
    };
  };

  const majorLines = new Map<string, BudgetLine>();
  const orphans: BudgetLine[] = [];
  budgets.filter((b) => !b.minor).forEach((b) => majorLines.set(b.major, make(b)));
  budgets
    .filter((b) => b.minor)
    .forEach((b) => {
      const line = make(b);
      const parent = majorLines.get(b.major);
      if (parent) parent.children.push(line);
      else orphans.push(line);
    });
  const lines = [...majorLines.values(), ...orphans];

  const covered = (r: SheetRow) => budgets.some((b) => b.major === r.major && (!b.minor || b.minor === r.minor));
  const unMap = new Map<string, number>();
  rows.filter((r) => !covered(r)).forEach((r) => unMap.set(r.major, (unMap.get(r.major) ?? 0) + (r.amount ?? 0)));

  return {
    lines,
    total: lines.reduce((s, l) => s + l.budget.amount, 0),
    used: rows.filter(covered).reduce((s, r) => s + (r.amount ?? 0), 0),
    unbudgeted: [...unMap.entries()].map(([major, used]) => ({ major, used })).sort((a, b) => b.used - a.used),
    dayRatio,
    daysLeft: isCurrent ? daysIn - today.getDate() + 1 : null,
  };
}

/** 예산 제안: 지난 3달 중 2달 이상 쓴 대분류의 월평균을 만원 단위로 올림 (가끔 쓰는 건 제외) */
export function suggestBudgets(data: LedgerData, today = new Date()): Budget[] {
  const past = pastMonths(data, today);
  if (!past.length) return [];
  const sums = new Map<string, number>();
  const seen = new Map<string, number>();
  past.forEach((m) => {
    const majors = new Set<string>();
    m.rows.forEach((r) => {
      if (r.amount === null) return;
      sums.set(r.major, (sums.get(r.major) ?? 0) + r.amount);
      majors.add(r.major);
    });
    majors.forEach((x) => seen.set(x, (seen.get(x) ?? 0) + 1));
  });
  const need = Math.min(2, past.length);
  const order = data.categories.map((c) => c.major);
  return [...sums.entries()]
    .filter(([major]) => (seen.get(major) ?? 0) >= need)
    .map(([major, total]) => ({ major, minor: '', amount: Math.ceil(total / past.length / 10000) * 10000 }))
    .filter((b) => b.amount > 0)
    .sort((a, b) => b.amount - a.amount || order.indexOf(a.major) - order.indexOf(b.major));
}

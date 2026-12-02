// 월말 정산: 시트의 '토스 모임통장 이체' 수식을 앱에서 자동 계산
//   보낼 돈 = (정산 기간에 받은 급여) − (그 달 본인이 결제한 공동지출) − (본인 고정 차감: 용돈·저축)
//   정산 기간 = 지출한 달 (기준일+1)일 ~ 다음 달 기준일  (기본 기준일 15일)
//   예) 11월 지출 → 11/16 ~ 12/15 에 받은 급여로 정산
import type { Deduction, IncomeRow, LedgerData, SheetRow, TransferRow } from './types';

export const SETTLE_DAY = 15;

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (y: number, m: number, d: number) => {
  const x = new Date(y, m - 1, d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

export interface Settlement {
  person: string;
  year: number;
  month: number;
  from: string;
  to: string;
  incomes: IncomeRow[];
  incomeSum: number;
  spends: SheetRow[];
  spendSum: number;
  deductions: Deduction[];
  deductionSum: number;
  deductionSource: { kind: 'plan'; sheet: string } | { kind: 'settings' }; // 그 해 탭의 [예상지출] / 앱설정 탭
  amount: number; // + 이면 토스로 보낼 돈, − 이면 토스에서 받을 돈
  transfers: TransferRow[]; // 다음 달에 이 사람이 한 이체 기록 (지역화폐 충전 등 포함)
  settled: TransferRow[]; // 그중 이 달 정산으로 보이는 이체 (비고에 'N월' + 정산/급여/공용지출)
}

export const isSettleTransfer = (t: TransferRow, month: number) =>
  (t.note ?? '').includes(`${month}월`) && /정산|급여|공용지출|공동지출/.test(t.note ?? '');

export function settle(data: LedgerData, year: number, month: number, person: string, day = SETTLE_DAY): Settlement {
  const from = ymd(year, month, day + 1);
  const to = ymd(year, month + 1, day);
  const incomes = (data.income?.rows ?? []).filter((r) => r.person === person && r.major === '급여' && r.date >= from && r.date <= to && r.amount !== null);
  const block = data.months.find((b) => b.year === year && b.month === month);
  const spends = (block?.rows ?? []).filter((r) => r.payer === person && r.amount !== null);
  // 그 해 지출 탭의 [예상지출] 표가 있으면 그걸, 없으면 앱설정 탭의 차감 항목
  const plan = (data.plans ?? []).find((p) => p.year === year && p.deductions.length);
  const deductions = (plan ? plan.deductions : (data.deductions ?? [])).filter((d) => d.person === person);
  const deductionSource: Settlement['deductionSource'] = plan ? { kind: 'plan', sheet: plan.sheet } : { kind: 'settings' };
  const next = new Date(year, month, 1);
  const nextMonth = next.getMonth() + 1;
  const transfers = (data.transfers ?? []).filter(
    (t) => t.who === person && (t.month === nextMonth || (t.date && t.date.slice(0, 7) === `${next.getFullYear()}-${pad(nextMonth)}`)),
  );
  const incomeSum = incomes.reduce((s, r) => s + (r.amount ?? 0), 0);
  const spendSum = spends.reduce((s, r) => s + (r.amount ?? 0), 0);
  const deductionSum = deductions.reduce((s, d) => s + d.amount, 0);
  return {
    person,
    year,
    month,
    from,
    to,
    incomes,
    incomeSum,
    spends,
    spendSum,
    deductions,
    deductionSum,
    deductionSource,
    amount: incomeSum - spendSum - deductionSum,
    transfers,
    settled: transfers.filter((t) => isSettleTransfer(t, month)),
  };
}

/** 정산할 수 있는 달인지 (정산 기간이 끝났거나 진행 중) */
export function settleReady(year: number, month: number, today = new Date(), day = SETTLE_DAY): 'done' | 'open' | 'future' {
  const t = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  if (t > ymd(year, month + 1, day)) return 'done';
  if (t >= ymd(year, month, day + 1)) return 'open';
  return 'future';
}

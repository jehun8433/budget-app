import type { AssetInfo, Budget, Deduction, EventsInfo, IncomeRow, LedgerData, NewEntry, RowExpect, RowFields, SaveResult, SettingsChange, TableKey, TransferRow, VoucherRow } from '../src/types';

export interface RawRow {
  r: number;
  values: Record<string, unknown>;
}
export interface LedgerTab {
  name: string;
  year: number | null;
  adapter: SheetAdapter;
}
export interface SheetAdapter {
  year?: number | null;
  firstRow(): number;
  read(): RawRow[];
  insertRows(before: number, count: number): void;
  deleteRow(row: number): void;
  copyFormat(from: number, to: number, count: number): void;
  writeRow(row: number, fields: Record<string, unknown>): void;
}
export const LEDGER_FIELDS: string[];
export function ledgerParse(raw: RawRow[]): any[];
export interface Settings {
  categories: { major: string; minors: string[] }[];
  payers: string[];
  methods: string[];
  deductions?: Deduction[];
  budgets?: Budget[];
}
export interface Workbook {
  grid(sheet: string): any[][] | null;
  formulas(sheet: string): string[][] | null;
  write(sheet: string, r: number, c: number, v: unknown): void;
  writeFormula(sheet: string, r: number, c: number, f: string): void;
  deleteCells(sheet: string, r: number, c: number, nr: number, nc: number): void;
}
export interface TabNames {
  asset: string;
  event: string;
  ledger?: string;
  ledgers?: string[];
}
export function ledgerMerged(tabs: LedgerTab[]): import('../src/types').MonthBlock[];
export function ledgerDataBlocks(blocks: import('../src/types').MonthBlock[], limit?: number, settings?: Settings): LedgerData;
export function ledgerSortTabs(tabs: LedgerTab[]): LedgerTab[];
export function ledgerTabFor(tabs: LedgerTab[], year: number): LedgerTab | null;
export function ledgerTabByName(tabs: LedgerTab[], name?: string): LedgerTab;
export function ledgerTabYear(tab: LedgerTab): number | null;
export function ledgerAddTabs(tabs: LedgerTab[], e: NewEntry): SaveResult;
export function ledgerSeedYear(tab: LedgerTab, tabs: LedgerTab[]): SaveResult;
export function ledgerExtras(
  wb: Workbook,
  names: TabNames,
): {
  income: { rows: IncomeRow[]; majors: string[] } | null;
  transfers: TransferRow[] | null;
  vouchers: VoucherRow[] | null;
  assets: AssetInfo | null;
  events: EventsInfo | null;
};
export function ledgerAssetAdjust(wb: Workbook, names: TabNames, row: number, col: number, delta: number, name: string): SaveResult;
export function ledgerTableAdd(wb: Workbook, names: TabNames, key: TableKey, rec: Record<string, unknown>): SaveResult;
export function ledgerTableUpdate(wb: Workbook, names: TabNames, key: TableKey, row: number, expect: Record<string, unknown>, rec: Record<string, unknown>): SaveResult;
export function ledgerTableDelete(wb: Workbook, names: TabNames, key: TableKey, row: number, expect: Record<string, unknown>): SaveResult;
export function ledgerAssetSet(wb: Workbook, names: TabNames, row: number, col: number, value: number | null, name: string): SaveResult;
export function ledgerPlanDeductions(grid: any[][] | null): Deduction[];
export function ledgerData(rows: any[], limit?: number, settings?: Settings): LedgerData;
export function ledgerSettingsFromRows(rows: any[]): Settings;
export function ledgerSettingsApply(st: Settings, change: SettingsChange): Settings;
export function ledgerAdd(adapter: SheetAdapter, e: NewEntry): SaveResult;
export function ledgerUpdate(adapter: SheetAdapter, row: number, expect: RowExpect, fields: RowFields): SaveResult;
export function ledgerDelete(adapter: SheetAdapter, row: number, expect: RowExpect): SaveResult;
export function ledgerTag(amount: number): string;
export function ocrPickModels(list: any[]): string[];
export function ocrRankModels(ids: string[], stats?: Record<string, number[]>): string[];
export function ocrAddStats(stats: Record<string, number[]> | null, results: { model: string; ok: boolean; provider?: string }[]): Record<string, number[]>;
export function ocrPrompt(h: import('../src/types').OcrHints): string;
export function ocrParse(text: string): import('../src/types').OcrValue;
export function ocrMerge(results: import('../src/types').OcrModelResult[], h: import('../src/types').OcrHints): import('../src/types').OcrMerged;
export function tagUnit(v: import('../src/types').PriceTagValue | null): import('../src/types').PriceTagUnit | null;
export function ocrSchema(h: import('../src/types').OcrHints): object;
export function memoToItems(memo: string, amount: number | null): import('../src/types').ItemDraft[];
export const KIND_UNITS: string[];
export function kindSeed(): import('../src/types').Kind[];
export function kindNorm(s: string): string;
export function kindResolve(name: string, kinds: import('../src/types').Kind[]): import('../src/types').Kind | null;
export function kindGuess(text: string, kinds: import('../src/types').Kind[]): import('../src/types').Kind | null;
export function kindBase(unit: string): 'ml' | 'g' | '개';
export function itemPer(it: { amount: number | null; unit: string; size: number | null; qty?: number; pack?: number }, unit: string): number | null;
export function tagPer(v: import('../src/types').PriceTagValue, unit: string): number | null;
export function kindPerLabel(unit: string): string;
export interface KindStats {
  n: number;
  min: { per: number; item: import('../src/types').ItemRecord };
  last: { per: number; item: import('../src/types').ItemRecord };
  median: number;
  good: number | null;
}
export function kindStats(items: import('../src/types').ItemRecord[], kind: string, unit: string, today: string): KindStats | null;
export function kindJudge(per: number | null, st: KindStats | null): { pct: number; good: boolean; cheapest: boolean } | null;
export function itemsPick<T extends { link: string; entry: string }>(all: T[], id: string, key: string): T[];
export function itemsEntryKey(e: { date: string; amount: number | null; memo: string }): string;

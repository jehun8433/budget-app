import type { AssetInfo, Budget, Deduction, EventsInfo, IncomeRow, LedgerData, NewEntry, RowExpect, RowFields, SaveResult, SettingsChange, TableKey, TransferRow, VoucherRow } from '../src/types';

export interface RawRow {
  r: number;
  values: Record<string, unknown>;
}
export interface SheetAdapter {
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
}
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

import type { LedgerData, NewEntry, RowExpect, RowFields, SaveResult, SettingsChange } from '../src/types';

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
}
export function ledgerData(rows: any[], limit?: number, settings?: Settings): LedgerData;
export function ledgerSettingsFromRows(rows: any[]): Settings;
export function ledgerSettingsApply(st: Settings, change: SettingsChange): Settings;
export function ledgerAdd(adapter: SheetAdapter, e: NewEntry): SaveResult;
export function ledgerUpdate(adapter: SheetAdapter, row: number, expect: RowExpect, fields: RowFields): SaveResult;
export function ledgerDelete(adapter: SheetAdapter, row: number, expect: RowExpect): SaveResult;
export function ledgerTag(amount: number): string;

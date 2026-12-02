import type { LedgerData, NewEntry, RowExpect, RowFields, SaveResult } from '../src/types';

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
export function ledgerData(rows: any[], limit?: number): LedgerData;
export function ledgerAdd(adapter: SheetAdapter, e: NewEntry): SaveResult;
export function ledgerUpdate(adapter: SheetAdapter, row: number, expect: RowExpect, fields: RowFields): SaveResult;
export function ledgerDelete(adapter: SheetAdapter, row: number, expect: RowExpect): SaveResult;
export function ledgerTag(amount: number): string;

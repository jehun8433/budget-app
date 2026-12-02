export interface SheetRow {
  row: number; // 시트의 행 번호
  month: number | null;
  major: string; // 대분류
  minor: string; // 소분류
  memo: string; // 내용
  amount: number | null; // 금액 (비어 있으면 null)
  date: string; // 결제일자 YYYY-MM-DD 또는 ''
  payer: string; // 결제자
  method: string; // 결제수단
}

export interface MonthBlock {
  year: number;
  month: number;
  rows: SheetRow[];
}

export interface LedgerData {
  months: MonthBlock[]; // 최신 달이 앞
  categories: { major: string; minors: string[] }[];
  payers: string[];
  methods: string[];
  managed?: boolean; // 시트의 '앱설정' 탭에서 목록을 관리 중 (시트 코드 v3 이상)
  autoUpdate?: boolean; // 시트 코드가 자동 업데이트(불러오기)판인지
  logicVersion?: number;
  sheetName?: string; // 지출 표가 있는 탭 이름
}

export type ListKind = 'category' | 'payer' | 'method';

/** 앱설정 목록 바꾸기 */
export interface SettingsChange {
  op: 'add' | 'remove';
  kind: ListKind;
  major?: string;
  minor?: string;
  name?: string;
}

export interface NewEntry {
  date: string;
  major: string;
  minor: string;
  memo: string;
  amount: number;
  payer: string;
  method: string;
}

export interface RowExpect {
  major: string;
  minor: string;
  memo: string;
}

export interface RowFields {
  major?: string;
  minor?: string;
  memo?: string;
  amount?: number | null;
  date?: string;
  payer?: string;
  method?: string;
}

export interface SaveResult {
  row: number;
  action: 'fill' | 'merge' | 'insert' | 'update' | 'delete' | 'settings';
  newMonth: boolean;
}

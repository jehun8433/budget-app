export interface SheetRow {
  sheet?: string; // 어느 지출 탭인지 (연도별 탭)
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
  /** 불러오기 속도 측정 (시트 쪽 단계별 ms + 앱에서 잰 전체) */
  timing?: { steps: [string, number][]; server: number; total?: number; wait?: number; download?: number; bytes?: number; at?: number };
  sheetName?: string; // 지출 표가 있는 탭 이름
  deductions?: Deduction[]; // 월말 정산 때 사람별로 빼는 용돈·저축
  budgets?: Budget[]; // 월 예산 (앱설정 탭 L~N열)
  income?: { rows: IncomeRow[]; majors: string[] } | null; // 자금현황 탭 [수입]
  transfers?: TransferRow[] | null; // 자금현황 탭 [토스 모임통장 이체]
  assets?: AssetInfo | null; // 자금현황 탭 [자금현황]
  events?: EventsInfo | null; // 경조사 탭
  vouchers?: VoucherRow[] | null; // 지출내역 탭 A~H열: 상품권으로 산 것
  ledgerTabs?: { name: string; year: number; named: boolean }[]; // 연도별 지출 탭 (최신 먼저)
  plans?: { sheet: string; year: number | null; deductions: Deduction[] }[]; // 연도별 탭의 [예상지출] 용돈·저축
  snapshots?: { ym: string; total: number; loan: number | null }[]; // 자산기록 탭: 달마다 총자금 (오래된 순)
}

export interface VoucherRow {
  sheet?: string;
  row: number;
  month: number | null;
  major: string;
  minor: string;
  memo: string;
  amount: number | null;
  date: string;
  user: string; // 공동 / 사람 이름
  brand: string; // 상품권명 (신세계, 현대 …)
}

/** 한 번에 보내는 작업 (예: 지출 기록 + 잔액 빼기) */
export type BatchOp =
  | { action: 'add'; entry: NewEntry }
  | { action: 'update'; row: number; expect: RowExpect; fields: RowFields; sheet?: string }
  | { action: 'table.add'; table: TableKey; record: Record<string, unknown> }
  | { action: 'asset.adjust'; row: number; col: number; delta: number; name: string };

export interface Budget {
  major: string;
  minor: string; // 비어 있으면 대분류 전체
  amount: number;
}

export interface Deduction {
  person: string;
  item: string;
  amount: number;
}

export interface IncomeRow {
  row: number;
  month: number | null;
  major: string; // 급여, 상여금, 상품권 …
  person: string; // 받은 사람 (시트의 소분류)
  memo: string;
  amount: number | null;
  date: string;
  note: string;
}

export interface TransferRow {
  row: number;
  month: number | null;
  who: string;
  amount: number | null;
  date: string;
  note: string;
}

export interface AssetCell {
  col: number;
  value: number | null;
  text: string;
  editable: boolean; // 수식으로 계산되는 칸이면 false
}

export interface AssetItem {
  row: number;
  name: string;
  place: string;
  values: AssetCell[]; // 사람 순서대로 2칸
}

export interface AssetInfo {
  people: string[];
  current: number | null;
  target: number | null;
  targetLabel: string;
  items: AssetItem[];
  loans: { row: number; name: string; desc: string; amount: number | null; rate: number | null }[];
  loanTotal: number | null;
}

export interface EventRow {
  row: number;
  kind: string; // 수입 / 지출
  relation?: string;
  name: string;
  major: string;
  minor: string;
  amount: number | null; // 받으면 +, 내면 -
  date: string;
  remark: string;
}

export interface EventsInfo {
  events: EventRow[];
  parents: EventRow[];
  relations: string[];
  eventMajors: string[];
  parentMajors: string[];
  budget: { people: string[]; rows: { label: string; values: (number | null)[] }[] } | null;
}

export type TableKey = 'income' | 'transfer' | 'event' | 'parent' | 'voucher';

export type ListKind = 'category' | 'payer' | 'method' | 'deduction' | 'budget';

/** 앱설정 목록 바꾸기 */
export interface SettingsChange {
  op: 'add' | 'remove' | 'replace';
  items?: { major: string; minor?: string; amount: number }[]; // op 'replace' (예산 한 번에)
  kind: ListKind;
  major?: string;
  minor?: string;
  name?: string;
  person?: string; // 정산 차감 항목
  amount?: number;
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
  sheet?: string;
  row: number;
  action: 'fill' | 'merge' | 'insert' | 'update' | 'delete' | 'settings';
  newMonth: boolean;
}

/** 영수증 인식 */
export interface OcrHints {
  today: string;
  categories: { major: string; minors: string[] }[];
  methods: string[];
  payers?: string[];
  examples?: string[]; // 우리 집 예전 기록 '가게 → 대분류 › 소분류' (분류를 우리 습관대로 고르게)
}
export interface OcrValue {
  store: string;
  date: string | null;
  total: number | null;
  totalText: string;
  items: { name: string; amount: number | null }[];
  payText: string;
  payer?: string;
  major: string;
  minor: string;
  method: string;
}
export interface OcrMerged {
  store: string;
  date: string | null;
  total: number | null;
  major: string;
  minor: string;
  method: string;
  payer?: string;
  check: { total?: boolean; date?: boolean; category?: boolean; method?: boolean };
  models: number;
  candidates: { major: string; minor: string }[];
  fromHistory?: boolean; // 분류를 같은 가게 예전 기록대로 고름
}
export interface OcrModelResult {
  model: string;
  ok: boolean;
  value?: OcrValue;
  error?: string;
  ms?: number;
  provider?: 'claude';
}
export interface OcrResponse {
  merged: OcrMerged;
  results: OcrModelResult[];
  engine?: 'claude' | 'free' | 'free-fallback';
}
export interface OcrStatus {
  hasKey: boolean;
  claude?: boolean;
  openrouter?: boolean;
  models: string[];
  usedToday?: number;
  dailyLimit?: number;
  error?: string;
}
export type OcrProvider = 'claude' | 'openrouter';

/** 가격표 인식 */
export interface PriceTagValue {
  name: string;
  baseName: string;
  brand: string;
  size: number | null;
  unit: 'ml' | 'g' | '개';
  pack: number;
  price: number | null;
  promoPrice: number | null;
  promo: string; // '1+1', '2+1' 또는 ''
  store: string;
  check?: boolean; // 무료 AI 둘이 읽은 숫자가 달랐음 → 확인 필요
  kind?: string; // 품목 종류 (비교 기준)
  kindNew?: boolean;
  kindUnit?: string;
}
export interface PriceTagUnit {
  pay: number;
  get: number;
  perPack: number;
  per: number | null;
  perLabel: string;
}
export interface PriceTagResponse {
  merged: PriceTagValue | null;
  unit: PriceTagUnit | null;
  results: { model: string; ok: boolean; error?: string; ms?: number; provider?: 'claude' }[];
  engine?: 'claude' | 'free' | 'free-fallback';
}
/** 품목기록 탭 한 줄 */
export interface ItemRow {
  entry?: string; // 연결된 지출 '날짜|금액|내용'
  date: string;
  store: string;
  name: string;
  baseName: string;
  brand: string;
  size: number | null;
  unit: string;
  pack: number;
  qty: number;
  amount: number | null;
  promo: string;
  perPack: number | null;
  per: number | null;
  perLabel: string;
  source: '가격표' | '영수증' | '내용' | '직접';
  who: string;
  link: string;
  kind?: string;
  kindNew?: boolean;
  kindUnit?: string;
}

/** 품목 기록: 지출 하나에 딸린 산 물건 */
export interface ItemDraft {
  name: string;
  baseName: string;
  brand: string;
  size: number | null; // 한 개 용량 (ml·g) / 개수 단위면 한 포장에 든 개수 (30롤 → 30), 없으면 null
  unit: 'ml' | 'g' | '개';
  qty: number;
  amount: number | null;
  kind?: string; // 품목 종류 (품목종류 탭 이름)
  kindNew?: boolean; // 목록에 없던 새 종류
  kindUnit?: string; // 새 종류의 비교 단위
}
/** 품목종류 탭 한 줄 */
export interface Kind {
  group: string;
  name: string;
  unit: string; // '100ml' | '100g' | '개' | '롤' | '매' | '구' | 'm' | '송이'
  alias: string[];
}
export interface ItemRecord extends ItemDraft {
  r: number; // 품목기록 탭의 줄
  date: string;
  store: string;
  pack: number;
  promo: string;
  source: string;
  who: string;
  link: string;
  entry: string;
}
/** 지출 줄 가리키기 (꼬리표 + 내용 확인용) */
export interface ItemsRef {
  sheet?: string;
  row: number;
  expect: RowExpect;
  entry: { date: string; amount: number | null; memo: string };
}

// 웹 미리보기용 저장소: 브라우저 localStorage 사용 (폰 앱은 db.ts의 SQLite 사용)
import type { NewTransaction, Transaction } from './types';

const KEY = 'budget-transactions-v1';
let mem: Transaction[] = [];

function load(): Transaction[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) mem = JSON.parse(raw);
  } catch {}
  return mem;
}

function save(list: Transaction[]) {
  mem = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
}

// 미리보기를 처음 열면 예시 내역을 채워서 화면을 바로 확인할 수 있게 함
function seed() {
  if (process.env.EXPO_PUBLIC_SEED !== '1') return;
  try {
    if (localStorage.getItem(KEY + '-seeded')) return;
    localStorage.setItem(KEY + '-seeded', '1');
  } catch {}
  if (load().length) return;
  const now = new Date();
  const d = (day: number) => {
    const x = new Date(now.getFullYear(), now.getMonth(), Math.min(day, now.getDate()));
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  };
  const rows: [NewTransaction['type'], number, string, string, number][] = [
    ['income', 3200000, '급여', '월급', 1],
    ['expense', 650000, '주거', '월세', 1],
    ['expense', 9000, '식비', '점심 김치찌개', 2],
    ['expense', 4800, '카페', '아메리카노', 2],
    ['expense', 1450, '교통', '버스', 2],
    ['expense', 59000, '통신', '휴대폰 요금', 3],
    ['expense', 32000, '쇼핑', '생활용품', 3],
    ['expense', 15000, '문화', '영화', 4],
    ['expense', 23000, '식비', '저녁 장보기', 4],
  ];
  save(rows.map(([type, amount, category, memo, day], i) => ({
    id: i + 1, type, amount, category, memo, date: d(day), createdAt: Date.now() + i,
  })));
}

export function initDb(): void {
  load();
  seed();
}

export async function getTransactionsByMonth(month: string): Promise<Transaction[]> {
  return load()
    .filter((t) => t.date.slice(0, 7) === month)
    .sort((a, b) => (a.date === b.date ? b.createdAt - a.createdAt : a.date < b.date ? 1 : -1));
}

export async function addTransaction(tx: NewTransaction): Promise<void> {
  const list = load();
  const id = list.reduce((m, t) => Math.max(m, t.id), 0) + 1;
  save([...list, { ...tx, id, createdAt: Date.now() }]);
}

export async function updateTransaction(id: number, tx: NewTransaction): Promise<void> {
  save(load().map((t) => (t.id === id ? { ...t, ...tx } : t)));
}

export async function deleteTransaction(id: number): Promise<void> {
  save(load().filter((t) => t.id !== id));
}

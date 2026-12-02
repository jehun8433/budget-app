export type TxType = 'expense' | 'income';

export interface Transaction {
  id: number;
  type: TxType;
  amount: number; // 원 단위 정수
  category: string;
  memo: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
}

export type NewTransaction = Omit<Transaction, 'id' | 'createdAt'>;

export const CATEGORIES: Record<TxType, { name: string; emoji: string }[]> = {
  expense: [
    { name: '식비', emoji: '🍚' },
    { name: '카페', emoji: '☕' },
    { name: '교통', emoji: '🚌' },
    { name: '쇼핑', emoji: '🛍️' },
    { name: '주거', emoji: '🏠' },
    { name: '통신', emoji: '📱' },
    { name: '의료', emoji: '💊' },
    { name: '문화', emoji: '🎬' },
    { name: '교육', emoji: '📚' },
    { name: '기타', emoji: '📦' },
  ],
  income: [
    { name: '급여', emoji: '💼' },
    { name: '용돈', emoji: '🎁' },
    { name: '부수입', emoji: '💰' },
    { name: '이자', emoji: '🏦' },
    { name: '기타', emoji: '📦' },
  ],
};

export function emojiFor(type: TxType, category: string): string {
  return CATEGORIES[type].find((c) => c.name === category)?.emoji ?? '📦';
}

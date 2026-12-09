import type { ItemsRef, SheetRow } from './types';

/** 품목이 의미 없는 분류 (외식·공과금·이체 등): 저장 뒤 '품목도 기록할까요?'를 묻지 않음 */
const NO_ITEMS = /외식|배달|카페|커피|술|공과금|관리비|전기|수도|가스|통신|핸드폰|인터넷|보험|교통|주유|충전|주차|통행|이체|저축|적금|투자|용돈|경조|축의|부의|세금|이자|대출|월세|병원|미용|구독|회비|레슨|학원/;

export function itemsWorthy(major: string, minor: string): boolean {
  return !NO_ITEMS.test(`${major} ${minor}`);
}

export function itemsRef(r: SheetRow): ItemsRef {
  return {
    sheet: r.sheet,
    row: r.row,
    expect: { major: r.major, minor: r.minor, memo: r.memo },
    entry: { date: r.date, amount: r.amount, memo: r.memo },
  };
}

/** 2600 ml → 2.6L */
export function sizeLabel(size: number | null, unit: string): string {
  if (!size) return '';
  if (unit === '개') return size > 1 ? `${size}개입` : '';
  const big = size >= 1000;
  const n = big ? size / 1000 : size;
  return `${n.toLocaleString('ko-KR', { maximumFractionDigits: 2 })}${big ? (unit === 'ml' ? 'L' : 'kg') : unit}`;
}

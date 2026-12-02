import { Platform } from 'react-native';

// 디자인 토큰: 흰 바탕 + 옅은 회색 구분, 파란색 하나를 포인트로
export const colors = {
  bg: '#FFFFFF',
  bgGray: '#F3F4F6', // 홈처럼 카드가 떠 있는 화면 바탕
  fill: '#F3F4F6', // 입력칸·칩 바탕
  fillStrong: '#E8EBEF',
  border: '#EEF0F3',
  text: '#191C22',
  text2: '#4B5563',
  text3: '#8A94A3',
  text4: '#B5BDC8',
  primary: '#3B6EF5',
  primaryPressed: '#2F5DD8',
  primarySoft: '#EBF1FE',
  red: '#F04452',
  redSoft: '#FEECEE',
  green: '#16A36A',
  orange: '#F08A00',
  orangeSoft: '#FFF3E0',
  overlay: 'rgba(17,20,26,0.45)',
  // 기존 화면 호환용 별칭
  card: '#FFFFFF',
  sub: '#8A94A3',
  faint: '#B5BDC8',
  expense: '#F04452',
  ok: '#16A36A',
  warn: '#F08A00',
  warnSoft: '#FFF3E0',
};

export const radius = { sm: 10, md: 14, lg: 20, xl: 24 };

export const font = Platform.select({
  web: 'Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif',
  default: undefined,
});

// 대분류 아이콘 (모르는 분류는 첫 글자)
const ICONS: Record<string, string> = {
  공과금: '💡', 구독료: '📺', 대출: '🏦', 보험료: '🛡️', 생활비: '🛒', 생활품: '🧺', 여가비: '🎬',
  자동차: '🚗', 통신비: '📱', 교통비: '🚆', 기타: '📦', 부모님: '👪', 선물: '🎁', 의료: '💊', 의료비: '💊', 교육: '📚', 교육비: '📚', 경조사: '💐', 용돈: '🎁',
  식비: '🍚', 외식: '🍽️', 카페: '☕', 교통: '🚌', 쇼핑: '🛍️', 주거: '🏠', 여행: '✈️', 반려동물: '🐶', 저축: '💰', 세금: '🧾',
};
const TINTS = ['#EBF1FE', '#FFF3E0', '#E8F7EF', '#FEECEE', '#F1ECFE', '#E6F6FA', '#FDECF4', '#F3F4F6'];

export function categoryIcon(major: string): { emoji: string; tint: string } {
  let h = 0;
  for (const ch of major) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { emoji: ICONS[major] ?? major.slice(0, 1), tint: TINTS[h % TINTS.length] };
}

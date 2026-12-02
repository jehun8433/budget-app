import { type ReactNode } from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

// 아이폰 홈 화면 앱은 화면 맨 위에 흐림 효과가 있어서, 제목이 그 아래로 오도록 위 여백을 조금 더 줌
const EXTRA_TOP = 20;

function isIosHomeScreenApp() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && standalone;
}

export default function TopInsetBoost({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  if (!isIosHomeScreenApp()) return <>{children}</>;
  return <SafeAreaInsetsContext.Provider value={{ ...insets, top: insets.top + EXTRA_TOP }}>{children}</SafeAreaInsetsContext.Provider>;
}

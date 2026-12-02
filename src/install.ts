// 홈 화면 설치 상태와 방법 판단 (웹 전용)
import { Platform } from 'react-native';

export type InstallEnv =
  | 'native' // 진짜 앱으로 실행 중
  | 'installed' // 이미 홈 화면 앱으로 실행 중
  | 'android-prompt' // 크롬 설치 창을 바로 띄울 수 있음
  | 'ios-safari' // 아이폰 사파리: 공유 → 홈 화면에 추가
  | 'ios-other' // 아이폰 다른 브라우저(크롬 등): 공유 메뉴 또는 사파리
  | 'inapp' // 카카오톡 등 앱 안 브라우저: 바깥 브라우저로 열어야 함
  | 'other'; // 그 밖의 브라우저: 메뉴에서 '홈 화면에 추가'

type W = Window & { __installPrompt?: any; navigator: Navigator & { standalone?: boolean } };

export function installEnv(): InstallEnv {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return 'native';
  const w = window as unknown as W;
  const standalone = w.matchMedia?.('(display-mode: standalone)').matches || w.navigator.standalone === true;
  if (standalone) return 'installed';
  const ua = navigator.userAgent;
  if (/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.test(ua)) return 'inapp';
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|Whale/i.test(ua) ? 'ios-other' : 'ios-safari';
  if (w.__installPrompt) return 'android-prompt';
  return 'other';
}

/** 크롬/엣지 설치 창 띄우기. 설치했으면 true */
export async function promptInstall(): Promise<boolean> {
  const w = window as unknown as W;
  const e = w.__installPrompt;
  if (!e) return false;
  w.__installPrompt = undefined;
  await e.prompt();
  const choice = await e.userChoice;
  return choice?.outcome === 'accepted';
}

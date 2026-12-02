import AsyncStorage from '@react-native-async-storage/async-storage';

export interface Config {
  mode: 'sheet' | 'demo' | null;
  url: string;
  me: string; // 이 기기를 쓰는 결제자
  pin: string; // 시트 PIN (이 기기에만 저장)
}

const KEY = 'budget-config-v2';

export async function loadConfig(): Promise<Config> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) return { mode: null, url: '', me: '', pin: '', ...JSON.parse(raw) };
  } catch {}
  return { mode: null, url: '', me: '', pin: '' };
}

export async function saveConfig(c: Config): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(c));
  } catch {}
}

export const APP_URL = 'https://jehun8433.github.io/budget-app/';

/** 같이 쓰는 사람에게 보낼 연결 링크 */
export function inviteLink(url: string): string {
  let base = APP_URL;
  if (typeof window !== 'undefined' && window.location?.protocol === 'https:' && window.location.hostname.endsWith('github.io'))
    base = window.location.origin + window.location.pathname;
  return base + '#connect=' + encodeURIComponent(url);
}

/** 주소창의 #connect=... 를 읽고 지움 */
export function takeConnectFromUrl(): string | null {
  if (typeof window === 'undefined' || !window.location?.hash) return null;
  const m = window.location.hash.match(/connect=([^&]+)/);
  if (!m) return null;
  try {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  } catch {}
  return decodeURIComponent(m[1]);
}

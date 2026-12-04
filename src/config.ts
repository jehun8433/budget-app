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

/* ===== 마지막으로 불러온 가계부 (앱을 열자마자 바로 보여 주고, 뒤에서 새로 받아 바꿈) ===== */
const DATA_KEY = 'budget-data-v1';
const DATA_SHAPE = 1; // LedgerData 모양이 바뀌면 올려서 옛 저장본을 버림

export async function loadDataCache<T>(url: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(DATA_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw);
    return c && c.url === url && c.shape === DATA_SHAPE ? (c.data as T) : null;
  } catch {
    return null;
  }
}

export async function saveDataCache(url: string, data: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(DATA_KEY, JSON.stringify({ url, shape: DATA_SHAPE, at: Date.now(), data }));
  } catch {}
}

export async function clearDataCache(): Promise<void> {
  try {
    await AsyncStorage.removeItem(DATA_KEY);
  } catch {}
}

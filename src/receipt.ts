import { Platform } from 'react-native';
import type { LedgerData, OcrHints, SheetRow } from './types';
import { toDateString } from './utils';

/** 사진 고르기(카메라·앨범) → 긴 변 1600px JPEG base64. 웹 전용, 취소하면 null */
export function pickReceiptImage(max = 1600): Promise<string | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    document.body.appendChild(input);
    let done = false;
    const finish = (v: string | null) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(v);
    };
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return finish(null);
      try {
        finish(await shrink(file, max));
      } catch {
        finish(null);
      }
    });
    input.addEventListener('cancel', () => finish(null));
    input.click();
  });
}

async function shrink(file: File, max = 1600): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * k);
    canvas.height = Math.round(img.naturalHeight * k);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function ocrHints(data: LedgerData): OcrHints {
  return {
    today: toDateString(new Date()),
    categories: data.categories.map((c) => ({ major: c.major, minors: c.minors })),
    methods: data.methods,
    payers: data.payers,
    examples: ocrExamples(data),
  };
}

/** 가게 이름 비교용: 괄호 속 금액·지점명·띄어쓰기 빼기 ('스타벅스 목동점(5.6)' → '스타벅스') */
export function storeKey(s: string): string {
  return String(s || '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\s+\S+점$/, '') // 띄어 쓴 지점명만 ('편의점'·'붙여쓴지점점'은 그대로, 비교는 포함 관계로)
    .replace(/^\[취소\]\s*/, '')
    .replace(/[\s·.\-_/]/g, '')
    .toLowerCase();
}

type CatCount = { major: string; minor: string; n: number; last: string };
function countCats(rows: SheetRow[]): CatCount[] {
  const m = new Map<string, CatCount>();
  for (const r of rows) {
    if (!r.major || !r.minor) continue;
    const k = `${r.major}›${r.minor}`;
    const c = m.get(k) ?? { major: r.major, minor: r.minor, n: 0, last: '' };
    c.n++;
    if (r.date > c.last) c.last = r.date;
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
}

/** 같은 가게로 예전에 가장 많이 적은 분류 (없으면 null) — AI보다 우리 집 습관이 우선 */
export function storeCategory(data: LedgerData, store: string): { major: string; minor: string } | null {
  const key = storeKey(store);
  if (key.length < 2) return null;
  const rows = data.months
    .flatMap((m) => m.rows)
    .filter((r) => r.amount !== null && r.memo)
    .filter((r) => {
      const k = storeKey(r.memo);
      return k.length >= 2 && (k === key || (k.length >= 3 && key.includes(k)) || (key.length >= 3 && k.includes(key)));
    });
  const top = countCats(rows)[0];
  return top ? { major: top.major, minor: top.minor } : null;
}

/** AI에 보여 줄 예시: 최근 기록에서 가게마다 가장 많이 쓴 분류, 최대 50개 */
function ocrExamples(data: LedgerData): string[] {
  const by = new Map<string, SheetRow[]>();
  for (const r of data.months.flatMap((m) => m.rows)) {
    if (r.amount === null || !r.memo || !r.major || !r.minor) continue;
    const k = storeKey(r.memo);
    if (k.length < 2 || r.memo.length > 20) continue;
    const list = by.get(k) ?? [];
    list.push(r);
    by.set(k, list);
  }
  return [...by.values()]
    .map((rows) => {
      const top = countCats(rows)[0];
      const last = rows.reduce((a, r) => (r.date > a ? r.date : a), '');
      return { text: `${rows[0].memo.replace(/\([^)]*\)/g, '').trim()} → ${top.major} › ${top.minor}`, last };
    })
    .sort((a, b) => b.last.localeCompare(a.last))
    .slice(0, 50)
    .map((x) => x.text);
}

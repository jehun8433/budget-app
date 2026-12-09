import { Platform } from 'react-native';
import type { LedgerData, OcrHints } from './types';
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
  };
}

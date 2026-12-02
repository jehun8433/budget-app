import * as core from '../sheet/core';
import type { SheetAdapter } from '../sheet/core';
import { demoRows } from './demoSheet';
import type { LedgerData, NewEntry, RowExpect, RowFields, SaveResult } from './types';

export interface SaveResponse {
  result: SaveResult;
  data: LedgerData;
}

export interface Backend {
  kind: 'sheet' | 'demo';
  load(): Promise<LedgerData>;
  add(e: NewEntry): Promise<SaveResponse>;
  update(row: number, expect: RowExpect, fields: RowFields): Promise<SaveResponse>;
  remove(row: number, expect: RowExpect): Promise<SaveResponse>;
}

/** 구글 Apps Script 웹 앱 주소로 연결 */
export function sheetBackend(url: string): Backend {
  async function request(input: string, init?: RequestInit) {
    try {
      return await fetch(input, init);
    } catch {
      throw new Error(
        "시트에 연결하지 못했어요. Apps Script [배포 관리]에서 액세스 권한이 '모든 사용자'인지 확인해 주세요. (그래도 안 되면 인터넷 연결과 주소를 확인해 주세요)",
      );
    }
  }
  async function parse(res: Response) {
    const text = await res.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('시트 연결 주소가 올바르지 않거나, 배포 시 액세스 권한이 "모든 사용자"가 아니에요.');
    }
    if (!json.ok) throw new Error(json.error || '알 수 없는 오류가 났어요');
    return json;
  }
  async function post(body: object): Promise<SaveResponse> {
    const res = await request(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
    });
    const json = await parse(res);
    return { result: json.result, data: json.data };
  }
  return {
    kind: 'sheet',
    async load() {
      const res = await request(url + (url.includes('?') ? '&' : '?') + 'action=data&t=' + Date.now());
      return (await parse(res)).data;
    },
    add: (entry) => post({ action: 'add', entry }),
    update: (row, expect, fields) => post({ action: 'update', row, expect, fields }),
    remove: (row, expect) => post({ action: 'delete', row, expect }),
  };
}

/** 메모리 속 가짜 시트 (체험 모드, 테스트용). 헤더는 2행, 데이터는 3행부터 */
export function memoryAdapter(rows: Record<string, unknown>[]): SheetAdapter & { rows: Record<string, unknown>[] } {
  const FIRST = 3;
  const a = {
    rows,
    read: () => a.rows.map((values, i) => ({ r: FIRST + i, values })),
    insertRows: (before: number, count: number) => {
      a.rows.splice(before - FIRST, 0, ...Array.from({ length: count }, () => ({})));
    },
    deleteRow: (row: number) => {
      a.rows.splice(row - FIRST, 1);
    },
    copyFormat: () => {},
    writeRow: (row: number, fields: Record<string, unknown>) => {
      a.rows[row - FIRST] = { ...a.rows[row - FIRST], ...fields };
    },
  };
  return a;
}

export function demoBackend(): Backend {
  const adapter = memoryAdapter(demoRows());
  const data = () => core.ledgerData(core.ledgerParse(adapter.read()), 13);
  const wrap = async (fn: () => SaveResult): Promise<SaveResponse> => {
    await new Promise((r) => setTimeout(r, 300));
    const result = fn();
    return { result, data: data() };
  };
  return {
    kind: 'demo',
    load: async () => data(),
    add: (e) => wrap(() => core.ledgerAdd(adapter, e)),
    update: (row, expect, fields) => wrap(() => core.ledgerUpdate(adapter, row, expect, fields)),
    remove: (row, expect) => wrap(() => core.ledgerDelete(adapter, row, expect)),
  };
}

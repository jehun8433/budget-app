import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import * as core from '../../sheet/core';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Sheet, { revealOnFocus } from '../ui/Sheet';
import Segmented from '../ui/Segmented';
import ListRow from '../ui/ListRow';
import { useLedger } from '../state/ledger';
import { LedgerError, type ItemsRead } from '../api';
import { pickReceiptImage } from '../receipt';
import { itemsRef, sizeLabel } from '../items';
import type { ItemDraft, ItemRecord, Kind, SheetRow } from '../types';
import { formatWon } from '../utils';
import { colors, font, radius } from '../theme';

const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {};
const BLANK: ItemDraft = { name: '', baseName: '', brand: '', size: null, unit: '개', qty: 1, amount: null };
const errText = (e: any, fallback: string) =>
  e instanceof LedgerError && e.code === 'OUTDATED' ? '시트 코드가 아직 새 버전이 아니에요. 10분쯤 뒤에 다시 해 주세요.' : e?.message || fallback;
const sub = (it: ItemDraft) => [it.kind, sizeLabel(it.size, it.unit), it.qty > 1 ? `×${it.qty}` : ''].filter(Boolean).join(' · ');
const SEED = core.kindSeed();
const pickKind = (d?: ItemDraft) => (d ? { kind: d.kind, kindNew: d.kindNew, kindUnit: d.kindUnit } : {});
const unitFor = (u: ItemDraft['unit']) => (u === 'ml' ? '100ml' : u === 'g' ? '100g' : '개');

type Source = '영수증' | '내용' | '직접';

/** 상세 내역 아래 '🧺 품목': 이 지출에 딸린 산 물건 (품목기록 탭) */
export default function ItemsSection({ row, autoStart }: { row: SheetRow; autoStart?: boolean }) {
  const L = useLedger();
  const [error, setError] = useState('');
  const [choose, setChoose] = useState(false);
  const [draft, setDraft] = useState<ItemDraft[] | null>(null);
  const [source, setSource] = useState<Source>('직접');
  const [editIdx, setEditIdx] = useState<number | null>(null); // 미리보기에서 고치는 품목
  const [editRec, setEditRec] = useState<ItemRecord | null>(null); // 이미 기록한 품목 고치기
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [readInfo, setReadInfo] = useState(''); // 'Claude · 3.1초' 같은 읽은 AI·시간
  const [classifying, setClassifying] = useState(false);
  const started = useRef(false);

  const ref = itemsRef(row);
  const refKey = JSON.stringify(ref);

  // 받아 둔 품목기록에서 바로 고르기 (시트에 다시 묻지 않음). 아직 못 받았으면 이 지출 것만 따로 불러오기
  const idx = L.itemsIdx;
  const fromIdx = idx
    ? core.itemsPick(idx.items, idx.tags.find((t) => t.sheet === (ref.sheet || idx.main) && t.row === ref.row)?.id ?? '', core.itemsEntryKey(ref.entry))
    : null;
  const [fetched, setFetched] = useState<ItemRecord[] | null>(null);
  const [mine, setMine] = useState<ItemRecord[] | null>(null); // 방금 기록·수정한 결과 (받아 둔 목록이 새로 올 때까지)
  const items = mine ?? fromIdx ?? fetched;
  const needFetch = !idx;
  useEffect(() => {
    if (!L.backend || !needFetch) return;
    let live = true;
    L.backend
      .itemsForRow(JSON.parse(refKey))
      .then((r) => live && setFetched(r.items))
      .catch((e) => live && (setFetched([]), setError(errText(e, '품목을 불러오지 못했어요'))));
    return () => {
      live = false;
    };
  }, [L.backend, refKey, needFetch]);
  const kinds = idx?.kinds?.length ? idx.kinds : SEED;

  // 종류 붙이기: 목록에서 먼저 찾고, 못 찾은 것만 시트 스크립트에 (거기서 Claude에 이름만 보냄)
  const fillKinds = async (list: ItemDraft[]): Promise<ItemDraft[]> => {
    const local = list.map((d) => {
      if (d.kind || !d.name.trim()) return d;
      const k = core.kindGuess(`${d.baseName} ${d.name}`, kinds);
      return k ? { ...d, kind: k.name, kindNew: false, kindUnit: k.unit } : d;
    });
    const todo = local.map((d, i) => [d, i] as const).filter(([d]) => !d.kind && d.name.trim());
    if (!todo.length || !L.backend) return local;
    try {
      const r = await L.backend.itemsClassify(todo.map(([d]) => d.name));
      const out = [...local];
      todo.forEach(([d, i], j) => {
        const k = r.kinds[j];
        if (k?.kind) out[i] = { ...d, ...k };
      });
      return out;
    } catch {
      return local; // 종류는 나중에 고쳐도 됨
    }
  };
  const draftWithKinds = async (list: ItemDraft[]) => {
    setDraft(list);
    if (list.every((d) => d.kind)) return;
    setClassifying(true);
    const done = await fillKinds(list);
    setClassifying(false);
    // 그 사이 고친 게 없으면 종류를 채운 목록으로
    setDraft((cur) => (cur === list ? done : cur ? cur.map((d, i) => (d.kind || d.name !== list[i]?.name ? d : { ...d, ...pickKind(done[i]) })) : cur));
  };

  const setItems = (list: ItemRecord[]) => {
    setMine(list);
    L.reloadItems();
  };

  const readPhoto = async (image: string, pre?: Promise<ItemsRead>) => {
    if (!L.backend) return;
    setReading(true);
    setError('');
    const t0 = Date.now();
    try {
      const r = await (pre ?? L.backend.ocrItems(image));
      const ok = r.results.find((x) => x.ok);
      const who = ok ? (ok.provider === 'claude' ? 'Claude' : '무료 AI') : '';
      setReadInfo(pre && Date.now() - t0 < 300 ? `${who} · 저장하는 동안 미리 읽어 뒀어요` : who && ok?.ms ? `${who} · ${(ok.ms / 1000).toFixed(1)}초` : who);
      if (!r.items.length) {
        setError('사진에서 품목을 찾지 못했어요. 내용에서 가져오거나 직접 적어 주세요.');
        return;
      }
      setSource('영수증');
      draftWithKinds(r.items);
    } catch (e: any) {
      setError(errText(e, '사진을 읽지 못했어요'));
    } finally {
      setReading(false);
    }
  };
  const fromMemo = () => {
    setReadInfo('');
    setSource('내용');
    draftWithKinds(core.memoToItems(row.memo, row.amount));
  };
  const manual = () => {
    setSource('직접');
    setDraft([{ ...BLANK, name: row.memo, baseName: row.memo, amount: row.amount }]);
    setEditIdx(0);
  };

  // 저장 직후 '품목도 기록할까요?'에서 왔으면 바로 시작 (영수증 사진이 있으면 그 사진으로)
  const ask = L.itemsAsk;
  useEffect(() => {
    if (!autoStart || started.current || !ask || items === null) return;
    const e = ask.entry;
    if (e.date !== row.date || e.memo !== row.memo || e.amount !== row.amount) return;
    started.current = true;
    // 화면이 뜬 다음에 시작 (렌더 중 상태 바꾸기 피하기)
    Promise.resolve().then(() => {
      L.setItemsAsk(null);
      if (ask.image) readPhoto(ask.image, ask.pre);
      else fromMemo();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, ask, items]);

  const save = async () => {
    if (!draft || !L.backend) return;
    setSaving(true);
    const filled = await fillKinds(draft); // 직접 적은 것도 종류를 붙여서
    const rows = filled
      .filter((d) => d.name.trim())
      .map((d) => ({ ...d, name: d.name.trim(), baseName: (d.baseName || d.name).trim(), date: row.date, store: row.memo, pack: 1, source, who: L.config.me }));
    if (!rows.length) {
      setSaving(false);
      return setDraft(null);
    }
    try {
      const r = await L.backend.itemsAttach(ref, rows);
      setItems(r.items);
      setDraft(null);
      L.showToast(`품목 ${rows.length}개를 기록했어요`);
    } catch (e: any) {
      setError(errText(e, '기록하지 못했어요'));
      setDraft(null);
    } finally {
      setSaving(false);
    }
  };

  const total = (list: ItemDraft[]) => list.reduce((s, it) => s + (it.amount || 0), 0);

  return (
    <View style={{ marginTop: 20 }}>
      <View style={styles.head}>
        <Txt v="body" weight="700">
          🧺 품목{items?.length ? ` ${items.length}개` : ''}
        </Txt>
        <Pressy onPress={() => setChoose(true)} hitSlop={8} style={styles.addBtn} disabled={reading}>
          <Txt v="label" weight="700" color={colors.primary}>
            + 추가
          </Txt>
        </Pressy>
      </View>

      <View style={styles.card}>
        {items === null || reading ? (
          <View style={styles.empty}>
            <ActivityIndicator color={colors.primary} />
            <Txt v="caption" color={colors.text3}>
              {reading ? 'AI가 사진에서 품목을 읽고 있어요…' : '불러오는 중…'}
            </Txt>
          </View>
        ) : items.length ? (
          <>
            {items.map((it, i) => (
              <Pressy key={it.r} onPress={() => setEditRec(it)} style={[styles.item, i > 0 && styles.line]} scale={0.99}>
                <View style={{ flex: 1 }}>
                  <Txt v="label" weight="600" numberOfLines={1}>
                    {it.name}
                  </Txt>
                  {!!sub(it) && (
                    <Txt v="caption" color={colors.text3}>
                      {sub(it)}
                    </Txt>
                  )}
                </View>
                <Txt v="label" weight="600" num>
                  {it.amount !== null ? formatWon(it.amount) : '-'}
                </Txt>
              </Pressy>
            ))}
            {row.amount !== null && total(items) !== row.amount && (
              <Txt v="caption" color={colors.text3} style={{ paddingBottom: 10 }}>
                품목 합계 {formatWon(total(items))} · 지출 {formatWon(row.amount)}
              </Txt>
            )}
          </>
        ) : (
          <View style={styles.empty}>
            <Txt v="caption" color={colors.text3}>
              아직 기록한 품목이 없어요
            </Txt>
          </View>
        )}
      </View>
      {!!error && (
        <Txt v="caption" color={colors.red} style={{ marginTop: 6 }}>
          {error}
        </Txt>
      )}

      {/* 추가 방법 고르기 */}
      <Sheet visible={choose} onClose={() => setChoose(false)} title="품목 추가">
        <View style={{ gap: 4 }}>
          <ListRow
            left={<Txt style={{ fontSize: 22 }}>📷</Txt>}
            title="사진으로"
            sub="영수증, 쿠팡·네이버 주문 상세 캡처"
            chevron
            onPress={async () => {
              setChoose(false);
              const img = await pickReceiptImage();
              if (img) readPhoto(img);
            }}
          />
          <ListRow
            left={<Txt style={{ fontSize: 22 }}>📝</Txt>}
            title="내용에서 가져오기"
            sub={`'${row.memo}'을(를) 품목으로 나눠요`}
            chevron
            onPress={() => {
              setChoose(false);
              fromMemo();
            }}
          />
          <ListRow
            left={<Txt style={{ fontSize: 22 }}>✏️</Txt>}
            title="직접"
            sub="이름·용량·수량·금액을 적어요"
            chevron
            onPress={() => {
              setChoose(false);
              manual();
            }}
          />
        </View>
      </Sheet>

      {/* 미리보기: 고치고 나서 기록 */}
      <Sheet visible={!!draft} onClose={() => (editIdx === null ? setDraft(null) : setEditIdx(null))} title={editIdx === null ? `품목 ${draft?.length ?? 0}개 · 확인하고 기록` : undefined}>
        {draft && editIdx !== null ? (
          <ItemForm
            kinds={kinds}
            value={draft[editIdx] ?? BLANK}
            onCancel={() => {
              // 직접 입력을 바로 취소하면 미리보기도 닫기
              if (source === '직접' && draft.length === 1 && !draft[0].name) setDraft(null);
              setEditIdx(null);
            }}
            onRemove={() => {
              const next = draft.filter((_, i) => i !== editIdx);
              setEditIdx(null);
              setDraft(next.length ? next : null);
            }}
            onSave={(v) => {
              setDraft(draft.map((d, i) => (i === editIdx ? v : d)));
              setEditIdx(null);
            }}
          />
        ) : draft ? (
          <View style={{ gap: 12, flexShrink: 1 }}>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
              {draft.map((it, i) => (
                <Pressy key={i} onPress={() => setEditIdx(i)} style={[styles.item, i > 0 && styles.line]} scale={0.99}>
                  <View style={{ flex: 1 }}>
                    <Txt v="label" weight="600" numberOfLines={1}>
                      {it.name || '이름 없음'}
                    </Txt>
                    <Txt v="caption" color={colors.text3} numberOfLines={1}>
                      {it.kindNew ? '🆕 ' : ''}
                      {sub(it) || '종류·용량 없음'}
                      {!it.kind && classifying ? ' · 종류 붙이는 중…' : ''}
                    </Txt>
                  </View>
                  <Txt v="label" weight="600" num>
                    {it.amount !== null ? formatWon(it.amount) : '-'}
                  </Txt>
                </Pressy>
              ))}
              <Pressy
                onPress={() => {
                  setDraft([...draft, { ...BLANK }]);
                  setEditIdx(draft.length);
                }}
                style={[styles.item, styles.line]}
              >
                <Txt v="label" weight="700" color={colors.primary}>
                  + 품목 더하기
                </Txt>
              </Pressy>
            </ScrollView>
            {draft.some((d) => d.kindNew) && (
              <Txt v="caption" color={colors.text3}>
                🆕 표시는 새 종류예요. 기록하면 시트의 &apos;품목종류&apos; 탭에 추가돼요.
              </Txt>
            )}
            {source === '영수증' && !!readInfo && (
              <Txt v="caption" color={colors.text3}>
                {readInfo}
                {readInfo.startsWith('무료') ? ' (Claude를 못 써서 느렸어요)' : ''}
              </Txt>
            )}
            {row.amount !== null && (
              <Txt v="caption" color={total(draft) === row.amount ? colors.green : colors.text3}>
                품목 합계 {formatWon(total(draft))} · 지출 {formatWon(row.amount)}
                {total(draft) === row.amount ? ' ✓' : ''}
              </Txt>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="취소" kind="secondary" onPress={() => setDraft(null)} style={{ flex: 1 }} />
              <Button title={`${draft.filter((d) => d.name.trim()).length}개 기록`} onPress={save} loading={saving} style={{ flex: 2 }} />
            </View>
          </View>
        ) : null}
      </Sheet>

      {/* 이미 기록한 품목 고치기·지우기 */}
      <Sheet visible={!!editRec} onClose={() => setEditRec(null)} title="품목 고치기">
        {editRec && (
          <ItemForm
            kinds={kinds}
            value={editRec}
            removeLabel="지우기"
            onCancel={() => setEditRec(null)}
            onRemove={async () => {
              if (!L.backend) return;
              try {
                const r = await L.backend.itemsDelete(ref, editRec.r, { name: editRec.name, amount: editRec.amount });
                setItems(r.items);
                setEditRec(null);
                L.showToast('품목을 지웠어요');
              } catch (e: any) {
                throw new Error(errText(e, '지우지 못했어요'));
              }
            }}
            onSave={async (v) => {
              if (!L.backend) return;
              try {
                const r = await L.backend.itemsUpdate(ref, editRec.r, { name: editRec.name, amount: editRec.amount }, v);
                setItems(r.items);
                setEditRec(null);
                L.showToast('품목을 고쳤어요');
              } catch (e: any) {
                throw new Error(errText(e, '고치지 못했어요'));
              }
            }}
          />
        )}
      </Sheet>
    </View>
  );
}

const num = (s: string) => {
  const n = Number(String(s).replace(/[^\d.]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
};

/** 품목 하나 고치기: 숫자는 숫자 키패드, 단위는 눌러서 고르기 */
function ItemForm({
  value,
  kinds,
  onSave,
  onRemove,
  onCancel,
  removeLabel = '빼기',
}: {
  value: ItemDraft;
  kinds: Kind[];
  onSave: (v: ItemDraft) => void | Promise<void>;
  onRemove: () => void | Promise<void>;
  onCancel: () => void;
  removeLabel?: string;
}) {
  const [name, setName] = useState(value.name);
  const [amount, setAmount] = useState(value.amount ? String(value.amount) : '');
  const [unit, setUnit] = useState<ItemDraft['unit']>(value.unit);
  const [size, setSize] = useState(value.size ? String(value.size) : '');
  const [qty, setQty] = useState(String(value.qty || 1));
  const [kind, setKind] = useState(value.kind ?? '');
  const [busy, setBusy] = useState(false);
  // 종류 후보: 적은 글자가 들어간 종류 → 없으면 이름으로 찾은 종류
  const q = core.kindNorm(kind);
  const exact = core.kindResolve(kind, kinds);
  const sugg = (
    q
      ? kinds.filter((k) => [k.name, ...k.alias].some((w) => core.kindNorm(w).includes(q)))
      : [core.kindGuess(`${value.baseName} ${name}`, kinds)].filter((k): k is Kind => !!k)
  )
    .filter((k) => k.name !== exact?.name)
    .slice(0, 6);
  const [error, setError] = useState('');

  const run = async (fn: () => void | Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || '처리하지 못했어요');
    } finally {
      setBusy(false);
    }
  };

  const field = (label: string, v: string, set: (t: string) => void, opts: { numeric?: boolean; suffix?: string; placeholder?: string } = {}) => (
    <View style={{ gap: 6, flex: 1 }}>
      <Txt v="label" weight="600" color={colors.text2}>
        {label}
      </Txt>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, noOutline]}
          value={v}
          onChangeText={(t) => {
            set(t);
            setError('');
          }}
          onFocus={revealOnFocus}
          keyboardType={opts.numeric ? 'number-pad' : 'default'}
          placeholder={opts.placeholder}
          placeholderTextColor={colors.text4}
          maxLength={60}
        />
        {!!opts.suffix && (
          <Txt v="body" color={colors.text3}>
            {opts.suffix}
          </Txt>
        )}
      </View>
    </View>
  );

  return (
    <View style={{ gap: 12, flexShrink: 1 }}>
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
        {field('이름', name, setName, { placeholder: '예: 다우니 섬유유연제' })}
        <View style={{ gap: 6 }}>
          {field('종류 (가격 비교 기준)', kind, setKind, { placeholder: '예: 세탁세제(액체)' })}
          {!!kind.trim() && (
            <Txt v="caption" color={colors.text3}>
              {exact ? `✓ ${exact.name} · ${core.kindPerLabel(exact.unit)} 비교` : '🆕 새 종류로 추가돼요'}
            </Txt>
          )}
          {sugg.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {sugg.map((k) => (
                <Pressy key={k.name} onPress={() => setKind(k.name)} style={styles.chip}>
                  <Txt v="caption" weight="600" color={colors.primary}>
                    {k.name}
                  </Txt>
                </Pressy>
              ))}
            </View>
          )}
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {field('금액', amount, setAmount, { numeric: true, suffix: '원' })}
          {field('수량', qty, setQty, { numeric: true, suffix: '개' })}
        </View>
        <View style={{ gap: 6 }}>
          <Txt v="label" weight="600" color={colors.text2}>
            용량 단위
          </Txt>
          <Segmented
            items={[
              ['ml', 'ml'],
              ['g', 'g'],
              ['개', '없음'],
            ]}
            value={unit}
            onChange={setUnit}
          />
        </View>
        {unit !== '개'
          ? field('한 개 용량', size, setSize, { numeric: true, suffix: unit, placeholder: unit === 'ml' ? '1.8L → 1800' : '1kg → 1000' })
          : field('한 포장에 든 개수', size, setSize, { numeric: true, suffix: '개입', placeholder: '화장지 30롤 → 30 (없으면 비움)' })}
      </ScrollView>
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title={removeLabel} kind="secondary" onPress={() => run(onRemove)} disabled={busy} style={{ flex: 1 }} />
        <Button title="취소" kind="secondary" onPress={onCancel} disabled={busy} style={{ flex: 1 }} />
        <Button
          title="확인"
          loading={busy}
          style={{ flex: 1.4 }}
          onPress={() => {
            if (!name.trim()) return setError('이름을 적어 주세요');
            const s = num(size);
            run(() =>
              onSave({
                ...value,
                name: name.trim(),
                baseName: value.baseName && value.name !== name.trim() ? name.trim() : value.baseName || name.trim(),
                amount: num(amount) ? Math.round(num(amount)!) : null,
                unit,
                size: unit === '개' ? (s && s > 1 ? Math.round(s) : null) : s ? Math.round(s) : null,
                qty: Math.max(1, Math.round(num(qty) || 1)),
                kind: exact ? exact.name : kind.trim(),
                kindNew: !exact && !!kind.trim(),
                kindUnit: exact ? exact.unit : unitFor(unit),
              }),
            );
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  addBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.primarySoft },
  card: { backgroundColor: colors.bgGray, borderRadius: radius.md, paddingHorizontal: 16 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 20 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.primarySoft },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: 14, gap: 6 },
  input: { flex: 1, minWidth: 0, fontFamily: font, height: 50, fontSize: 16, color: colors.text },
});

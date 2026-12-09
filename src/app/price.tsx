import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as core from '../../sheet/core';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import Pressy from '../ui/Pressy';
import Sheet, { revealOnFocus } from '../ui/Sheet';
import Segmented from '../ui/Segmented';
import Chips from '../ui/Chips';
import { useLedger } from '../state/ledger';
import { LedgerError } from '../api';
import { pickReceiptImage } from '../receipt';
import { toDateString } from '../utils';
import type { PriceTagUnit, PriceTagValue } from '../types';
import { colors, font, radius } from '../theme';

const STORE_KEY = 'price-store-v1';
const CARDS_KEY = 'price-cards-v1';
const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {};
const won = (n: number | null | undefined) => (n === null || n === undefined ? '-' : Math.round(n).toLocaleString('ko-KR') + '원');
const dec = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 2 });
const SEED_KINDS = core.kindSeed();
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;

/** 2600 ml → 2.6L, 500 g → 500g, 개는 n개 */
function vol(n: number, unit: string) {
  if (unit === '개') return `${dec(n)}개`;
  if (n >= 1000) return `${dec(n / 1000)}${unit === 'ml' ? 'L' : 'kg'}`;
  return `${dec(n)}${unit}`;
}
/** 행사까지 받았을 때 손에 들어오는 총량 */
function totalOf(v: PriceTagValue, u: PriceTagUnit | null) {
  const get = u?.get ?? 1;
  const count = v.pack * get; // 손에 들어오는 낱개 수
  const n = v.unit === '개' ? count : (v.size || 0) * count;
  if (!n) return null;
  const detail = v.unit === '개' ? (v.pack > 1 && get > 1 ? `${v.pack}개 묶음 × ${get}` : '') : count > 1 ? `${vol(v.size || 0, v.unit)} × ${count}개` : '';
  return { text: vol(n, v.unit), detail };
}

interface Card {
  id: number;
  reading?: boolean; // AI가 읽는 중
  v: PriceTagValue;
  date: string;
}

const BLANK: PriceTagValue = { name: '', baseName: '', brand: '', size: null, unit: 'ml', pack: 1, price: null, promoPrice: null, promo: '', store: '' };

/** 가격표 찍기: 행사·묶음을 실제 단가로 바꾸고, 여러 개 찍으면 어느 쪽이 싼지 */
export default function PriceScreen() {
  const L = useLedger();
  const [store, setStore] = useState('');
  const [cards, setCards] = useState<Card[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Card | null>(null);
  const [failed, setFailed] = useState<string[] | null>(null);
  const [order, setOrder] = useState<'shot' | 'cheap'>('shot');
  const [loaded, setLoaded] = useState(false);
  const nextId = useRef(1);
  const cardsRef = useRef(cards);
  const storeRef = useRef(store);
  useEffect(() => {
    cardsRef.current = cards;
    storeRef.current = store;
  }, [cards, store]);

  // 앱이 새로 고쳐져도 오늘 찍은 건 그대로 (다른 날 것은 비움). 가격표는 비교만 하고 시트에는 적지 않음
  useEffect(() => {
    (async () => {
      try {
        const [s, raw] = await Promise.all([AsyncStorage.getItem(STORE_KEY), AsyncStorage.getItem(CARDS_KEY)]);
        if (s) setStore(s);
        const list: Card[] = raw ? JSON.parse(raw) : [];
        const today = toDateString(new Date());
        const keep = list.filter((c) => c.date === today && !c.reading);
        nextId.current = keep.reduce((m, c) => Math.max(m, c.id + 1), 1);
        setCards(keep);
      } catch {}
      setLoaded(true);
    })();
  }, []);
  useEffect(() => {
    if (!loaded) return;
    AsyncStorage.setItem(CARDS_KEY, JSON.stringify(cards.filter((c) => !c.reading))).catch(() => {});
  }, [cards, loaded]);

  const saveStore = (s: string) => {
    setStore(s);
    AsyncStorage.setItem(STORE_KEY, s).catch(() => {});
  };

  // 읽는 동안에도 다음 가격표를 바로 찍을 수 있게 (여러 장 동시에 읽기)
  const shoot = async () => {
    setError('');
    const image = await pickReceiptImage(1200); // 가격표는 글자가 커서 작게 보내도 충분 → 올리기·읽기 빨라짐
    if (!image || !L.backend) return;
    const id = nextId.current++;
    setCards((cs) => [...cs, { id, reading: true, v: BLANK, date: toDateString(new Date()) }]);
    try {
      const res = await L.backend.ocrPriceTag(image);
      if (!res.merged) {
        setCards((cs) => cs.filter((c) => c.id !== id));
        setFailed(res.results.filter((r) => !r.ok).map((r) => `${r.model.split('/').pop()} · ${r.error || '읽지 못함'}`));
        return;
      }
      const v = res.merged;
      if (!storeRef.current && v.store) saveStore(v.store);
      setCards((cs) => cs.map((c) => (c.id === id ? { ...c, reading: false, v } : c)));
    } catch (e: any) {
      setCards((cs) => cs.filter((c) => c.id !== id));
      if (e instanceof LedgerError && e.code === 'OCR_NO_KEY') router.push('/ocr');
      else if (e instanceof LedgerError && e.code === 'OUTDATED') setError('시트 코드가 아직 새 버전이 아니에요. 10분쯤 뒤에 다시 해 주세요.');
      else setError(e?.message || '가격표를 읽지 못했어요');
    }
  };

  const clearAll = () => {
    setCards((cs) => cs.filter((c) => c.reading));
  };

  // 같은 단위(ml/g/개)끼리 단가 비교
  const unitOf = new Map(cards.map((c) => [c.id, c.reading ? null : core.tagUnit(c.v)]));
  const cheapest: Record<string, number> = {};
  const kinds: Record<string, number> = {};
  cards.forEach((c) => {
    const per = unitOf.get(c.id)?.per;
    if (per === null || per === undefined) return;
    kinds[c.v.unit] = (kinds[c.v.unit] || 0) + 1;
    if (cheapest[c.v.unit] === undefined || per < cheapest[c.v.unit]) cheapest[c.v.unit] = per;
  });
  const comparable = Object.values(kinds).some((n) => n >= 2);
  const bestCards = cards.filter((c) => {
    const per = unitOf.get(c.id)?.per;
    return (kinds[c.v.unit] || 0) >= 2 && per !== null && per !== undefined && per === cheapest[c.v.unit];
  });
  const shown =
    order === 'cheap'
      ? [...cards].sort((a, b) => {
          const pa = unitOf.get(a.id)?.per ?? Infinity;
          const pb = unitOf.get(b.id)?.per ?? Infinity;
          return a.v.unit.localeCompare(b.v.unit) || pa - pb;
        })
      : cards;
  const reading = cards.some((c) => c.reading);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bgGray }} edges={['top']}>
      <TopBar
        title="가격표 비교"
        close
        bg={colors.bgGray}
        right={
          cards.some((c) => !c.reading) ? (
            <Pressy hitSlop={10} onPress={clearAll}>
              <Txt v="label" weight="600" color={colors.text3}>
                비우기
              </Txt>
            </Pressy>
          ) : undefined
        }
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 160, gap: 12 }} keyboardShouldPersistTaps="handled">
        <View style={styles.storeBox}>
          <Txt v="label" color={colors.text3} style={{ flexShrink: 0 }}>
            가게
          </Txt>
          <TextInput style={[styles.storeInput, noOutline]} value={store} onChangeText={saveStore} placeholder="예: 이마트 (선택)" placeholderTextColor={colors.text4} />
        </View>

        {!cards.length && (
          <View style={styles.empty}>
            <Txt style={{ fontSize: 40 }}>🏷️</Txt>
            <Txt v="body" weight="700" align="center">
              가격표를 찍어 보세요
            </Txt>
            <Txt v="label" color={colors.text3} align="center">
              1+1·2+1 같은 행사와 묶음을 계산해서{'\n'}실제 개당 가격과 100ml·100g당 가격을 보여 줘요.{'\n'}두 개 이상 찍으면 어느 쪽이 싼지 비교해요.{'\n'}읽는 동안 다음 가격표를 바로 찍어도 돼요.
            </Txt>
          </View>
        )}

        {comparable && (
          <View style={styles.summary}>
            {bestCards.map((c) => {
              const u = unitOf.get(c.id)!;
              return (
                <Txt key={c.id} v="label" color={colors.text}>
                  💡 가장 싼 건 <Txt v="label" weight="700">{c.v.baseName || c.v.name}</Txt> · {u.perLabel} <Txt v="label" weight="700" color={colors.primary}>{dec(u.per!)}원</Txt>
                </Txt>
              );
            })}
            <Segmented
              items={[
                ['shot', '찍은 순'],
                ['cheap', '싼 순'],
              ]}
              value={order}
              onChange={setOrder}
            />
          </View>
        )}

        {shown.map((c) => {
          if (c.reading)
            return (
              <View key={c.id} style={[styles.card, { alignItems: 'center', paddingVertical: 28 }]}>
                <Txt v="label" color={colors.text3}>
                  🔍 가격표 읽는 중… 다음 걸 찍어도 돼요
                </Txt>
              </View>
            );
          const v = c.v;
          const u = unitOf.get(c.id) ?? null;
          const best = cheapest[v.unit];
          const compare = (kinds[v.unit] || 0) >= 2 && u?.per !== null && u?.per !== undefined;
          const isBest = compare && u!.per === best;
          const pct = compare && !isBest && best ? Math.round(((u!.per! - best) / best) * 100) : 0;
          const sale = !!(v.promoPrice && v.price && v.promoPrice < v.price);
          const total = totalOf(v, u);
          return (
            <Pressy key={c.id} scale={0.99} onPress={() => setEditing(c)} style={[styles.card, isBest && styles.cardBest]}>
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt v="body" weight="700" numberOfLines={2}>
                    {v.baseName || v.name || '이름 모름'}
                  </Txt>
                  {!!v.name && v.name !== v.baseName && (
                    <Txt v="caption" color={colors.text3} numberOfLines={1}>
                      {v.name}
                    </Txt>
                  )}
                </View>
                {isBest && (
                  <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                    <Txt v="tiny" color="#fff">
                      가장 쌈
                    </Txt>
                  </View>
                )}
                {pct > 0 && (
                  <View style={[styles.badge, { backgroundColor: colors.redSoft }]}>
                    <Txt v="tiny" color={colors.red}>
                      {pct}% 비쌈
                    </Txt>
                  </View>
                )}
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                <Txt v="heading" num>
                  {won(sale ? v.promoPrice : v.price)}
                </Txt>
                {sale && (
                  <Txt v="label" color={colors.text4} style={{ textDecorationLine: 'line-through' }}>
                    {won(v.price)}
                  </Txt>
                )}
                {!!v.promo && (
                  <View style={[styles.badge, { backgroundColor: colors.orangeSoft }]}>
                    <Txt v="tiny" color={colors.orange}>
                      {v.promo}
                    </Txt>
                  </View>
                )}
              </View>

              {u && (
                <View style={styles.unitBox}>
                  {total ? (
                    <Txt v="label" color={colors.text2}>
                      총 용량 <Txt v="label" weight="700">{total.text}</Txt>
                      {total.detail ? `  (${total.detail})` : ''}
                    </Txt>
                  ) : (
                    <Txt v="caption" color={colors.orange}>
                      용량을 못 읽었어요 · 눌러서 적으면 비교돼요
                    </Txt>
                  )}
                  {u.get > 1 && (
                    <Txt v="label" color={colors.text2}>
                      {won(u.pay)} 내고 {u.get}개 → 실제 {v.pack > 1 ? '한 묶음' : '개'}당 <Txt v="label" weight="700">{won(u.perPack)}</Txt>
                    </Txt>
                  )}
                  {u.per !== null && (v.unit !== '개' || v.pack > 1 || u.get > 1) && (
                    <Txt v="label" weight="700" color={isBest ? colors.primary : colors.text}>
                      {u.perLabel} {dec(u.per)}원
                    </Txt>
                  )}
                </View>
              )}

              <History v={v} />

              {v.check && (
                <Txt v="caption" color={colors.orange}>
                  🟠 숫자가 확실하지 않아요 · 가격표와 맞는지 봐 주세요 (눌러서 고치기)
                </Txt>
              )}
            </Pressy>
          );
        })}

        {!!error && (
          <Txt v="label" color={colors.red}>
            {error}
          </Txt>
        )}
        {cards.length > 0 && (
          <Txt v="caption" color={colors.text4} align="center">
            카드를 누르면 고치거나 뺄 수 있어요 · 찍은 가격은 오늘 하루만 이 화면에 남아요
          </Txt>
        )}
      </ScrollView>

      <View style={styles.bottom}>
        <Button
          title="✏️ 직접"
          kind="secondary"
          style={{ flex: 1 }}
          onPress={() => setEditing({ id: 0, v: { ...BLANK, unit: cards.length ? cards[cards.length - 1].v.unit : 'ml' }, date: toDateString(new Date()) })}
        />
        <Button title={reading ? '📷 하나 더 (읽는 중…)' : cards.length ? '📷 하나 더 찍기' : '📷 가격표 찍기'} onPress={shoot} style={{ flex: 2.4 }} />
      </View>

      <Sheet visible={!!editing} onClose={() => setEditing(null)} title={editing?.id ? '가격표 고치기' : '직접 입력'}>
        {editing && (
          <EditBody
            card={editing}
            onClose={() => setEditing(null)}
            onRemove={() => {
              setCards((cs) => cs.filter((x) => x.id !== editing.id));
              setEditing(null);
            }}
            onSave={(v) => {
              if (editing.id) setCards((cs) => cs.map((c) => (c.id === editing.id ? { ...c, v } : c)));
              else setCards((cs) => [...cs, { id: nextId.current++, v, date: editing.date }]);
              setEditing(null);
            }}
          />
        )}
      </Sheet>

      <Sheet visible={!!failed} onClose={() => setFailed(null)} title="가격표를 읽지 못했어요">
        <View style={{ gap: 10 }}>
          <Txt v="label" color={colors.text3}>
            가격표가 크게, 숫자가 또렷하게 나오게 다시 찍어 주세요. 계속 안 되면 ✏️ 직접으로 넣어서 비교할 수 있어요.
          </Txt>
          {(failed ?? []).map((t, i) => (
            <Txt key={i} v="caption" color={colors.text4}>
              · {t}
            </Txt>
          ))}
          <Button title="확인" kind="secondary" onPress={() => setFailed(null)} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const PROMOS = ['없음', '1+1', '2+1', '3+1'];
const num = (s: string) => {
  const n = Number(String(s).replace(/[^\d.]/g, ''));
  return isFinite(n) && n > 0 ? n : null;
};

/** 고치기·직접 입력: 숫자는 숫자 키패드, 단위와 행사는 눌러서 고르기 (키보드 없이) */
/** 같은 종류를 우리 집이 실제로 산 기록과 비교 (품목기록 탭, 최근 1년) */
function History({ v }: { v: PriceTagValue }) {
  const L = useLedger();
  if (!v.kind) return null;
  const list = L.itemsIdx?.kinds?.length ? L.itemsIdx.kinds : SEED_KINDS;
  const k = core.kindResolve(v.kind, list);
  const unit = k?.unit ?? v.kindUnit ?? '';
  const name = k?.name ?? v.kind;
  const items = L.itemsIdx?.items;
  const st = items && unit ? core.kindStats(items, name, unit, toDateString(new Date())) : null;
  const per = unit ? core.tagPer(v, unit) : null;
  const j = core.kindJudge(per, st);
  const label = core.kindPerLabel(unit || '개');
  return (
    <View style={styles.history}>
      <Txt v="caption" weight="700" color={colors.text2}>
        🧺 {name}
        {st ? ` · 우리 집 기록 (최근 1년, ${st.n}번)` : ''}
      </Txt>
      {!items ? (
        <Txt v="caption" color={colors.text3}>
          우리 집 기록을 불러오는 중…
        </Txt>
      ) : !st ? (
        <Txt v="caption" color={colors.text3}>
          아직 산 기록이 없어요 · 지출에 품목을 기록하면 여기서 비교돼요
        </Txt>
      ) : (
        <>
          <Txt v="caption" color={colors.text2}>
            가장 쌌을 때 <Txt v="caption" weight="700">{dec(Math.round(st.min.per))}원</Txt> ({label}) · {st.min.item.baseName || st.min.item.name} · {md(st.min.item.date)}
            {st.min.item.store ? ` ${st.min.item.store}` : ''}
          </Txt>
          <Txt v="caption" color={colors.text2}>
            보통 <Txt v="caption" weight="700">{dec(Math.round(st.median))}원</Txt>
            {st.good !== null ? ` · 기준가 ${dec(Math.round(st.good))}원` : ' · 3번 이상 사면 기준가가 생겨요'}
          </Txt>
          {per === null ? (
            <Txt v="caption" color={colors.text3}>
              단위가 달라서 비교하지 못했어요 · 카드를 눌러 용량을 확인해 주세요
            </Txt>
          ) : j?.good ? (
            <Txt v="label" weight="700" color={colors.green}>
              ✅ 살 만해요 · {label} {dec(Math.round(per * 10) / 10)}원{j.cheapest ? ' (우리 집 기록 중 가장 쌈)' : ''}
            </Txt>
          ) : j && j.pct > 0 ? (
            <Txt v="label" weight="700" color={colors.orange}>
              🟠 보통보다 {j.pct}% 비싸요 · {label} {dec(Math.round(per * 10) / 10)}원
            </Txt>
          ) : j ? (
            <Txt v="label" weight="700" color={colors.text}>
              {j.pct < 0 ? `보통보다 ${-j.pct}% 싸요` : '보통 가격이에요'} · {label} {dec(Math.round(per * 10) / 10)}원
            </Txt>
          ) : null}
        </>
      )}
    </View>
  );
}

function EditBody({ card, onSave, onRemove, onClose }: { card: Card; onSave: (v: PriceTagValue) => void; onRemove: () => void; onClose: () => void }) {
  const v0 = card.v;
  const [name, setName] = useState(v0.baseName || v0.name);
  const [price, setPrice] = useState(v0.price ? String(v0.price) : '');
  const [promoPrice, setPromoPrice] = useState(v0.promoPrice ? String(v0.promoPrice) : '');
  const [unit, setUnit] = useState<PriceTagValue['unit']>(v0.unit);
  const [size, setSize] = useState(v0.unit !== '개' && v0.size ? String(v0.size) : '');
  const [pack, setPack] = useState(String(v0.pack || 1));
  const [promo, setPromo] = useState(v0.promo || '없음');
  const [kind, setKind] = useState(v0.kind ?? '');
  const [error, setError] = useState('');

  const save = () => {
    const p = num(price);
    if (!p) return setError('판매가를 적어 주세요');
    const s = num(size);
    const pp = num(promoPrice);
    onSave({
      ...v0,
      name: name.trim() || v0.name,
      baseName: name.trim() || v0.baseName,
      price: Math.round(p),
      promoPrice: pp ? Math.round(pp) : null,
      unit,
      size: unit === '개' ? 1 : s ? Math.round(s) : null,
      pack: Math.max(1, Math.round(num(pack) || 1)),
      promo: promo === '없음' ? '' : promo,
      kind: kind.trim(),
      check: false,
    });
  };

  const field = (label: string, value: string, set: (t: string) => void, opts: { numeric?: boolean; placeholder?: string; suffix?: string } = {}) => (
    <View style={{ gap: 6 }}>
      <Txt v="label" weight="600" color={colors.text2}>
        {label}
      </Txt>
      <View style={styles.inputRow}>
        <TextInput
          style={[styles.input, noOutline]}
          value={value}
          onChangeText={(t) => {
            set(t);
            setError('');
          }}
          onFocus={revealOnFocus}
          keyboardType={opts.numeric ? 'number-pad' : 'default'}
          placeholder={opts.placeholder}
          placeholderTextColor={colors.text4}
          maxLength={40}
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
        {field('종류 (우리 집 기록과 비교하는 기준)', kind, setKind, { placeholder: '예: 세탁세제(액체)' })}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>{field('판매가', price, setPrice, { numeric: true, suffix: '원' })}</View>
          <View style={{ flex: 1 }}>{field('할인가 (선택)', promoPrice, setPromoPrice, { numeric: true, suffix: '원' })}</View>
        </View>
        <View style={{ gap: 6 }}>
          <Txt v="label" weight="600" color={colors.text2}>
            단위
          </Txt>
          <Segmented
            items={[
              ['ml', 'ml (액체)'],
              ['g', 'g (무게)'],
              ['개', '개수만'],
            ]}
            value={unit}
            onChange={setUnit}
          />
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {unit !== '개' && <View style={{ flex: 1 }}>{field('한 개 용량', size, setSize, { numeric: true, suffix: unit, placeholder: unit === 'ml' ? '1.8L → 1800' : '1kg → 1000' })}</View>}
          <View style={{ flex: 1 }}>{field('묶음 개수', pack, setPack, { numeric: true, suffix: '개' })}</View>
        </View>
        <View style={{ gap: 6 }}>
          <Txt v="label" weight="600" color={colors.text2}>
            행사
          </Txt>
          <Chips items={PROMOS} value={promo} onChange={setPromo} />
        </View>
      </ScrollView>
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {card.id ? <Button title="빼기" kind="secondary" onPress={onRemove} style={{ flex: 1 }} /> : <Button title="취소" kind="secondary" onPress={onClose} style={{ flex: 1 }} />}
        <Button title={card.id ? '고치기' : '추가'} onPress={save} style={{ flex: 2 }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  history: { gap: 3, paddingTop: 10, marginTop: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  storeBox: { minHeight: 52, backgroundColor: colors.bg, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  storeInput: { flex: 1, fontFamily: font, fontSize: 16, color: colors.text, paddingVertical: 4 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 48 },
  summary: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 14, gap: 10 },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 16, gap: 8, borderWidth: 2, borderColor: 'transparent' },
  cardBest: { borderColor: colors.primary },
  badge: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  unitBox: { backgroundColor: colors.bgGray, borderRadius: radius.sm, padding: 10, gap: 2 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: 28, backgroundColor: colors.bgGray, flexDirection: 'row', gap: 10 },
  inputRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: 14, gap: 6 },
  input: { flex: 1, minWidth: 0, fontFamily: font, height: 50, fontSize: 16, color: colors.text },
});

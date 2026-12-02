import { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Txt from '../../ui/Txt';
import Pressy from '../../ui/Pressy';
import Sheet from '../../ui/Sheet';
import Field from '../../ui/Field';
import Button from '../../ui/Button';
import { useLedger } from '../../state/ledger';
import { shortWon } from '../../selectors';
import type { AssetItem } from '../../types';
import { formatWon } from '../../utils';
import { colors, radius } from '../../theme';

const QUASI = /상품권|쿠폰|지역화폐|페이/; // 총자금 합계에서 빠지는 상품권·지역화폐 류

function EditSheet({ item, people, onClose }: { item: AssetItem | null; people: string[]; onClose: () => void }) {
  return (
    <Sheet visible={!!item} onClose={onClose} title={item ? item.name : ''}>
      {item && <EditBody key={item.row} item={item} people={people} onClose={onClose} />}
    </Sheet>
  );
}

function EditBody({ item, people, onClose }: { item: AssetItem; people: string[]; onClose: () => void }) {
  const L = useLedger();
  const [vals, setVals] = useState(item.values.map((v) => (v.value === null ? '' : String(v.value))));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      for (let i = 0; i < item.values.length; i++) {
        const cell = item.values[i];
        if (!cell.editable) continue;
        const next = vals[i] === '' ? null : Number(vals[i]);
        if (next === cell.value) continue;
        await L.setAsset(item.row, cell.col, next, item.name);
      }
      L.showToast(`${item.name} 금액을 고쳤어요`);
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 14 }}>
      {!!item.place && (
        <Txt v="label" color={colors.text3}>
          {item.place}
        </Txt>
      )}
      {item.values.map((cell, i) =>
        cell.editable ? (
          <Field key={i} label={people[i] || `${i + 1}`} money value={vals[i]} onChangeText={(t) => setVals((v) => v.map((x, j) => (j === i ? t : x)))} placeholder="없으면 비워 두세요" />
        ) : (
          <View key={i} style={styles.locked}>
            <Txt v="label" weight="600" color={colors.text2}>
              {people[i]}
            </Txt>
            <Txt v="body" weight="700" num>
              {cell.value === null ? '-' : formatWon(cell.value)}
            </Txt>
            <Txt v="caption" color={colors.text3}>
              시트 수식으로 자동 계산돼요 (예: 공동저축 = 토스 이체 합계)
            </Txt>
          </View>
        ),
      )}
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <Button title="저장" onPress={save} loading={busy} disabled={!item.values.some((v) => v.editable)} />
    </View>
  );
}

const itemSum = (i: AssetItem) => i.values.reduce((s, v) => s + (v.value ?? 0), 0);

function AssetList({ items, people, onPick }: { items: AssetItem[]; people: string[]; onPick: (i: AssetItem) => void }) {
  return (
    <View style={{ marginHorizontal: -8 }}>
      {items.map((i) => (
        <Pressy key={i.row} onPress={() => onPick(i)} style={styles.item} pressedStyle={{ backgroundColor: colors.fill }} scale={0.985}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Txt v="body" weight="600" numberOfLines={1}>
              {i.name}
            </Txt>
            <Txt v="caption" color={colors.text3} numberOfLines={1}>
              {[i.place, ...i.values.map((v, k) => (v.value ? `${people[k]} ${shortWon(v.value)}` : '')).filter(Boolean)].filter(Boolean).join(' · ')}
            </Txt>
          </View>
          <Txt v="body" weight="700" num>
            {formatWon(itemSum(i))}
          </Txt>
        </Pressy>
      ))}
    </View>
  );
}

export default function Assets() {
  const L = useLedger();
  const a = L.data?.assets;
  const [edit, setEdit] = useState<AssetItem | null>(null);

  if (!a) {
    return (
      <SafeAreaView style={[styles.page, { alignItems: 'center', justifyContent: 'center', padding: 32 }]} edges={['top']}>
        <Txt style={{ fontSize: 40 }}>🏦</Txt>
        <Txt v="heading" style={{ marginTop: 12 }}>
          자금현황 표를 찾지 못했어요
        </Txt>
        <Txt v="label" color={colors.text3} align="center" style={{ marginTop: 8 }}>
          시트의 &apos;자금현황&apos; 탭에 [자금현황] · **총자금** 표가 있으면 여기에 보여요
        </Txt>
      </SafeAreaView>
    );
  }

  const main = a.items.filter((i) => !QUASI.test(i.name));
  const quasi = a.items.filter((i) => QUASI.test(i.name));
  const progress = a.current && a.target ? Math.min(1, a.current / a.target) : 0;
  const perPerson = a.people.map((_, k) => main.reduce((s, i) => s + (i.values[k]?.value ?? 0), 0));
  const monthlyInterest = a.loans.reduce((s, l) => s + (l.amount && l.rate ? (l.amount * l.rate) / 100 / 12 : 0), 0);

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={L.loading} onRefresh={L.refresh} />}>
        <Txt v="title" style={{ paddingHorizontal: 4, paddingTop: 6 }}>
          자산
        </Txt>

        <View style={styles.card}>
          <Txt v="label" color={colors.text2}>
            지금 총자금
          </Txt>
          <Txt v="display" num style={{ marginTop: 6 }}>
            {a.current === null ? '-' : formatWon(a.current)}
          </Txt>
          {a.target !== null && (
            <>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${progress * 100}%` }]} />
              </View>
              <View style={styles.between}>
                <Txt v="label" color={colors.text3}>
                  {a.targetLabel || '목표'} {shortWon(a.target)}
                </Txt>
                <Txt v="label" weight="700" color={colors.primary}>
                  {Math.round(progress * 1000) / 10}%
                </Txt>
              </View>
              {a.current !== null && a.current < a.target && (
                <Txt v="body" color={colors.text2} style={{ marginTop: 10 }}>
                  목표까지{' '}
                  <Txt v="body" weight="700" color={colors.text}>
                    {formatWon(a.target - a.current)}
                  </Txt>{' '}
                  남았어요
                </Txt>
              )}
            </>
          )}
          <View style={styles.people}>
            {a.people.map((p, k) => (
              <View key={p} style={styles.personBox}>
                <Txt v="caption" color={colors.text3}>
                  {p}
                </Txt>
                <Txt v="subhead" weight="700" num>
                  {shortWon(perPerson[k])}
                </Txt>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.between}>
            <Txt v="subhead" weight="700">
              계좌·투자
            </Txt>
            <Txt v="caption" color={colors.text3}>
              눌러서 금액 고치기
            </Txt>
          </View>
          <AssetList items={main} people={a.people} onPick={setEdit} />
        </View>

        {quasi.length > 0 && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              상품권 · 지역화폐
            </Txt>
            <Txt v="caption" color={colors.text3} style={{ marginTop: 2 }}>
              합계 {formatWon(quasi.reduce((s, i) => s + itemSum(i), 0))}
            </Txt>
            <AssetList items={quasi} people={a.people} onPick={setEdit} />
          </View>
        )}

        {a.loans.length > 0 && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              대출
            </Txt>
            <Txt v="title" num style={{ marginTop: 6 }}>
              {formatWon(a.loanTotal ?? a.loans.reduce((s, l) => s + (l.amount ?? 0), 0))}
            </Txt>
            {monthlyInterest > 0 && (
              <Txt v="label" color={colors.text3} style={{ marginTop: 2 }}>
                한 달 이자 약 {formatWon(Math.round(monthlyInterest))} (금리 기준 단순 계산)
              </Txt>
            )}
            <View style={{ marginTop: 12, gap: 12 }}>
              {a.loans.map((l) => (
                <View key={l.row} style={styles.between}>
                  <View>
                    <Txt v="body" weight="600">
                      {l.name}
                    </Txt>
                    <Txt v="caption" color={colors.text3}>
                      {l.rate !== null ? `연 ${l.rate}%` : l.desc}
                    </Txt>
                  </View>
                  <Txt v="body" weight="700" num>
                    {formatWon(l.amount ?? 0)}
                  </Txt>
                </View>
              ))}
            </View>
          </View>
        )}

        <Txt v="caption" color={colors.text4} align="center" style={{ marginTop: 4 }}>
          총자금은 시트 수식으로 계산돼요 · 분기마다 금액을 고쳐 주세요
        </Txt>
      </ScrollView>
      <EditSheet item={edit} people={a.people} onClose={() => setEdit(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.fill, overflow: 'hidden', marginTop: 18 },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.primary },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  people: { flexDirection: 'row', gap: 10, marginTop: 18 },
  personBox: { flex: 1, backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 12, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12 },
  locked: { backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 14, gap: 4 },
});

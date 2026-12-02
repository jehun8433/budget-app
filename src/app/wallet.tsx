import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Sheet from '../ui/Sheet';
import Chips from '../ui/Chips';
import Field from '../ui/Field';
import ListRow from '../ui/ListRow';
import AssetEditSheet from '../components/AssetEditSheet';
import { rowId, useLedger } from '../state/ledger';
import { walletActivity, walletMonthUse, wallets, type Wallet } from '../wallet';
import { shortWon } from '../selectors';
import type { BatchOp } from '../types';
import { formatWon, shortDate, toDateString } from '../utils';
import { colors, radius } from '../theme';

/** 충전(지역화폐) / 받음(상품권): 잔액 더하기 + 토스 이체 또는 수입 기록 */
function TopUpBody({ w, onClose }: { w: Wallet; onClose: () => void }) {
  const L = useLedger();
  const usable = w.balances.filter((b) => b.editable);
  const [person, setPerson] = useState(usable[0]?.person ?? '');
  const [amount, setAmount] = useState('');
  const [record, setRecord] = useState(w.kind === 'local');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = usable.find((b) => b.person === person);
  const month = new Date().getMonth() + 1;
  const note = `${w.item.place || w.item.name}(${month}월)`.replace('경기지역화폐', '경기화폐');

  const save = async () => {
    const n = Number(amount || 0);
    if (!n || !pick) return;
    setBusy(true);
    setError('');
    const ops: BatchOp[] = [{ action: 'asset.adjust', row: w.item.row, col: pick.col, delta: n, name: w.item.name }];
    const today = toDateString(new Date());
    if (record && w.kind === 'local') ops.push({ action: 'table.add', table: 'transfer', record: { month, who: person, amount: -n, date: today, note } });
    if (record && w.kind === 'voucher') ops.push({ action: 'table.add', table: 'income', record: { month, major: '상품권', person, memo: w.label, amount: n, date: today, note: '' } });
    try {
      await L.batch(ops, `${w.label} ${formatWon(n)} ${w.kind === 'local' ? '충전' : '받음'} 기록했어요`);
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 14 }}>
      {usable.length > 1 && (
        <View style={{ gap: 8 }}>
          <Txt v="label" weight="600" color={colors.text2}>
            누구 잔액에?
          </Txt>
          <Chips items={usable.map((b) => b.person)} value={person} onChange={setPerson} />
        </View>
      )}
      <Field label={w.kind === 'local' ? '충전 금액' : '받은 금액'} money value={amount} onChangeText={setAmount} placeholder="0" autoFocus />
      <Pressy onPress={() => setRecord((v) => !v)} style={styles.check} scale={0.99}>
        <View style={[styles.box, record && styles.boxOn]}>{record && <Txt v="caption" weight="700" color="#fff">✓</Txt>}</View>
        <Txt v="label" color={colors.text2} style={{ flex: 1 }}>
          {w.kind === 'local' ? `토스 이체 표에 '${note} -금액'으로도 기록 (토스에서 충전했을 때)` : `수입 표에 '상품권'으로도 기록 (회사 등에서 받았을 때)`}
        </Txt>
      </Pressy>
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <Button title="저장" onPress={save} loading={busy} disabled={!Number(amount) || !pick} />
    </View>
  );
}

function WalletCard({ w, onTopUp, onEdit }: { w: Wallet; onTopUp: () => void; onEdit: () => void }) {
  const L = useLedger();
  const data = L.data!;
  const acts = walletActivity(data, w).slice(0, 3);
  const used = walletMonthUse(data, w);
  return (
    <View style={styles.card}>
      <View style={styles.between}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt v="subhead" weight="700" numberOfLines={1}>
            {w.kind === 'local' ? '🪙' : '🎫'} {w.label}
          </Txt>
          <Txt v="caption" color={colors.text3}>
            {w.balances
              .filter((b) => b.value)
              .map((b) => `${b.person} ${shortWon(b.value)}`)
              .join(' · ') || '잔액 없음'}
            {used ? ` · 이번 달 ${shortWon(used)} 사용` : ''}
          </Txt>
        </View>
        <Txt v="heading" num>
          {formatWon(w.total)}
        </Txt>
      </View>
      {acts.length > 0 && (
        <View style={styles.acts}>
          {acts.map((a) => (
            <View key={a.key} style={styles.act}>
              <Txt v="caption" color={colors.text3} style={{ width: 38 }}>
                {a.date && !a.date.endsWith('-00') ? shortDate(a.date) : ''}
              </Txt>
              <Txt v="label" color={colors.text2} numberOfLines={1} style={{ flex: 1 }}>
                {a.title}
              </Txt>
              <Txt v="label" weight="600" num color={a.amount > 0 ? colors.green : colors.text}>
                {a.amount > 0 ? '+' : ''}
                {formatWon(a.amount)}
              </Txt>
            </View>
          ))}
        </View>
      )}
      <View style={styles.btns}>
        <Button
          title="사용 기록"
          size="sm"
          kind="secondary"
          onPress={() => (w.kind === 'local' ? router.push({ pathname: '/entry', params: { method: (w.item.place || w.item.name).replace('경기지역화폐', '경기화폐') } }) : router.push({ pathname: '/voucher/[id]', params: { id: 'new', brand: w.item.place } }))}
          style={{ flex: 1 }}
        />
        <Button title={w.kind === 'local' ? '충전' : '받음'} size="sm" kind="secondary" onPress={onTopUp} style={{ flex: 1 }} />
        <Button title="잔액 고치기" size="sm" kind="secondary" onPress={onEdit} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export default function WalletScreen() {
  const L = useLedger();
  const data = L.data;
  const [topUp, setTopUp] = useState<Wallet | null>(null);
  const [edit, setEdit] = useState<Wallet | null>(null);
  if (!data) return null;
  const ws = wallets(data);
  const total = ws.reduce((s, w) => s + w.total, 0);
  const vouchers = (data.vouchers ?? []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="지갑" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ paddingHorizontal: 4 }}>
          <Txt v="label" color={colors.text2}>
            상품권 · 지역화폐 잔액
          </Txt>
          <Txt v="display" num>
            {formatWon(total)}
          </Txt>
        </View>
        {ws.length === 0 && (
          <View style={styles.card}>
            <Txt v="body" color={colors.text2}>
              자금현황 탭에서 상품권·지역화폐·페이 줄을 찾지 못했어요.
            </Txt>
          </View>
        )}
        {ws.map((w) => (
          <WalletCard key={w.item.row} w={w} onTopUp={() => setTopUp(w)} onEdit={() => setEdit(w)} />
        ))}

        <View style={[styles.card, { paddingHorizontal: 0, paddingBottom: 8 }]}>
          <View style={[styles.between, { paddingHorizontal: 20, marginBottom: 4 }]}>
            <Txt v="subhead" weight="700">
              상품권으로 산 것
            </Txt>
            <Pressy onPress={() => router.push({ pathname: '/voucher/[id]', params: { id: 'new' } })} hitSlop={8}>
              <Txt v="label" weight="700" color={colors.primary}>
                + 기록
              </Txt>
            </Pressy>
          </View>
          {data.vouchers === null || data.vouchers === undefined ? (
            <Txt v="label" color={colors.text3} style={{ paddingHorizontal: 20 }}>
              지출내역 탭 A~H열의 상품권 표를 찾지 못했어요
            </Txt>
          ) : vouchers.length === 0 ? (
            <Txt v="label" color={colors.text3} style={{ paddingHorizontal: 20 }}>
              아직 기록이 없어요
            </Txt>
          ) : (
            vouchers.map((v) => (
              <ListRow
                key={rowId(v)}
                left={
                  <View style={styles.icon}>
                    <Txt style={{ fontSize: 18 }}>🎫</Txt>
                  </View>
                }
                title={v.memo || v.minor}
                sub={[v.brand, v.user, `${v.major} › ${v.minor}`, shortDate(v.date)].filter(Boolean).join(' · ')}
                rightText={formatWon(v.amount ?? 0)}
                onPress={() => router.push({ pathname: '/voucher/[id]', params: { id: rowId(v) } })}
              />
            ))
          )}
        </View>
        <Txt v="caption" color={colors.text4} align="center">
          잔액은 자금현황 탭 칸이에요 · 바꿀 때마다 수식 뒤에 +/− 금액이 덧붙어요
        </Txt>
      </ScrollView>

      <Sheet visible={!!topUp} onClose={() => setTopUp(null)} title={topUp ? `${topUp.label} ${topUp.kind === 'local' ? '충전' : '받음'}` : ''}>
        {topUp && <TopUpBody key={topUp.item.row} w={topUp} onClose={() => setTopUp(null)} />}
      </Sheet>
      <AssetEditSheet item={edit?.item ?? null} people={data.assets?.people ?? []} onClose={() => setEdit(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  acts: { marginTop: 12, gap: 6, backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 12 },
  act: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btns: { flexDirection: 'row', gap: 6, marginTop: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#FFF3E0', alignItems: 'center', justifyContent: 'center' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.text4, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});

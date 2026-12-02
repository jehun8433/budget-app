import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Redirect, useLocalSearchParams } from 'expo-router';
import TopBar, { goBack } from '../../ui/TopBar';
import Txt from '../../ui/Txt';
import Pressy from '../../ui/Pressy';
import Chips from '../../ui/Chips';
import Field from '../../ui/Field';
import Button from '../../ui/Button';
import CalendarSheet from '../../ui/CalendarSheet';
import ConfirmSheet from '../../components/ConfirmSheet';
import DeductSheet from '../../components/DeductSheet';
import { useLedger } from '../../state/ledger';
import { voucherBrands, walletsForBrand, type Wallet } from '../../wallet';
import type { VoucherRow } from '../../types';
import { formatDayLabel, formatWon, parseDate, toDateString } from '../../utils';
import { colors } from '../../theme';

const EXTRA_MAJORS = ['쇼핑', '선물'];

export default function VoucherForm() {
  const { id = 'new', brand: presetBrand } = useLocalSearchParams<{ id: string; brand?: string }>();
  const L = useLedger();
  const data = L.data;
  const row: VoucherRow | null = id !== 'new' ? (data?.vouchers ?? []).find((v) => v.row === Number(id)) ?? null : null;
  const brands = voucherBrands(data);
  const users = ['공동', ...(data?.payers ?? [])];

  const [amount, setAmount] = useState(row?.amount ? String(row.amount) : '');
  const [brand, setBrand] = useState(row?.brand ?? presetBrand ?? brands[0] ?? '');
  const [user, setUser] = useState(row?.user ?? '공동');
  const [major, setMajor] = useState(row?.major ?? '');
  const [minor, setMinor] = useState(row?.minor ?? '');
  const [memo, setMemo] = useState(row?.memo ?? '');
  const [date, setDate] = useState(row?.date || toDateString(new Date()));
  const [cal, setCal] = useState(false);
  const [del, setDel] = useState(false);
  const [ask, setAsk] = useState<Wallet | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!data || (id !== 'new' && !row)) return <Redirect href="/wallet" />;
  if (!data.vouchers) {
    return (
      <SafeAreaView style={styles.page} edges={['top']}>
        <TopBar close />
        <Txt v="body" color={colors.text2} style={{ padding: 24 }}>
          지출내역 탭 A~H열의 상품권 표(월 | 대분류 | 소분류 | 내용 | 금액 | 결제일자 | 사용자 | 상품권명)를 찾지 못했어요.
        </Txt>
      </SafeAreaView>
    );
  }

  const majors = [...new Set([...data.vouchers.map((v) => v.major), ...data.categories.map((c) => c.major), ...EXTRA_MAJORS].filter(Boolean))];
  const minors = [
    ...new Set([...(data.categories.find((c) => c.major === major)?.minors ?? []), ...data.vouchers.filter((v) => v.major === major).map((v) => v.minor)].filter(Boolean)),
  ];
  const n = Number(amount || 0);
  const record = { month: parseDate(date).getMonth() + 1, major, minor, memo: memo.trim(), amount: n, date, user, brand };

  const validate = () => {
    if (!n) return '금액을 적어 주세요';
    if (!brand) return '상품권을 골라 주세요';
    if (!major || !minor) return '분류를 골라 주세요';
    return '';
  };

  const save = async () => {
    const msg = validate();
    if (msg) return setError(msg);
    setError('');
    if (!row) {
      const w = walletsForBrand(data, brand)[0];
      if (w) return setAsk(w); // 잔액에서도 뺄지 먼저 물어봄
    }
    setSaving(true);
    try {
      if (row) await L.updateRecord('voucher', row.row, { amount: row.amount, memo: row.memo }, record, '수정했어요');
      else await L.addRecord('voucher', record, `${brand} 상품권 ${formatWon(n)} 사용 기록했어요`);
      goBack('/wallet');
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title={row ? '상품권 사용 수정' : '상품권 사용 기록'} close />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={{ gap: 16 }}>
            <Field label="금액" money value={amount} onChangeText={setAmount} placeholder="0" autoFocus={!row} />
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                상품권
              </Txt>
              <Chips items={brands.length ? brands : ['신세계', '현대']} value={brand} onChange={setBrand} />
            </View>
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                누가 썼나요
              </Txt>
              <Chips items={users} value={user} onChange={setUser} />
            </View>
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                분류
              </Txt>
              <Chips
                items={majors}
                value={major}
                onChange={(m) => {
                  setMajor(m);
                  setMinor('');
                }}
              />
            </View>
            {!!major && (
              <View style={{ gap: 8 }}>
                <Txt v="label" weight="600" color={colors.text2}>
                  소분류
                </Txt>
                {minors.length > 0 && <Chips items={minors} value={minor} onChange={setMinor} />}
                <Field label="" value={minor} onChangeText={setMinor} placeholder="직접 적기 (예: 신발)" />
              </View>
            )}
            <Field label="내용" value={memo} onChangeText={setMemo} placeholder="예: 운동화(뉴발란스)" />
            <Pressy onPress={() => setCal(true)} style={styles.dateRow} pressedStyle={{ backgroundColor: colors.fill }} scale={0.99}>
              <Txt v="body" color={colors.text2}>
                날짜
              </Txt>
              <Txt v="body" weight="600">
                {formatDayLabel(date)} ›
              </Txt>
            </Pressy>
            <Txt v="caption" color={colors.text3}>
              지출내역 탭 A~H열 상품권 표에 기록돼요. 예산·통계·월말 정산에는 들어가지 않아요.
            </Txt>
          </View>
          {row && <Button title="이 기록 삭제" kind="danger" size="md" onPress={() => setDel(true)} style={{ marginTop: 24 }} />}
        </ScrollView>
        <View style={styles.bottom}>
          {!!error && (
            <Txt v="label" color={colors.red} align="center" style={{ marginBottom: 10 }}>
              {error}
            </Txt>
          )}
          <Button title="저장" onPress={save} loading={saving} />
        </View>
      </KeyboardAvoidingView>
      <CalendarSheet visible={cal} value={date} onClose={() => setCal(false)} onPick={setDate} />
      <DeductSheet
        wallet={ask}
        amount={n}
        onClose={() => setAsk(null)}
        onDecide={async (col) => {
          if (col === null) await L.addRecord('voucher', record, `${brand} 상품권 ${formatWon(n)} 사용 기록했어요`);
          else
            await L.batch(
              [
                { action: 'table.add', table: 'voucher', record },
                { action: 'asset.adjust', row: ask!.item.row, col, delta: -n, name: ask!.item.name },
              ],
              `${brand} 상품권 사용 기록 · 잔액에서 ${formatWon(n)} 뺐어요`,
            );
          goBack('/wallet');
        }}
      />
      <ConfirmSheet
        visible={del}
        title="이 기록을 삭제할까요?"
        desc="상품권 표에서 이 줄이 지워져요. 잔액은 그대로이니, 필요하면 지갑에서 잔액을 고쳐 주세요."
        confirmLabel="삭제"
        danger
        onClose={() => setDel(false)}
        onConfirm={async () => {
          await L.deleteRecord('voucher', row!.row, { amount: row!.amount, memo: row!.memo }, '삭제했어요');
          goBack('/wallet');
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  body: { padding: 20, paddingBottom: 32, maxWidth: 560, width: '100%', alignSelf: 'center' },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderRadius: 10 },
  bottom: { paddingHorizontal: 20, paddingVertical: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
});

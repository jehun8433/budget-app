import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Sheet from '../ui/Sheet';
import CategoryIcon from '../ui/CategoryIcon';
import ItemsSection from './ItemsSection';
import { useLedger } from '../state/ledger';
import type { SheetRow } from '../types';
import { formatDayLabel, formatWon } from '../utils';
import { colors, radius } from '../theme';

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** 내역 상세: 보기만 하는 화면. '수정'을 눌러야 고치는 화면으로 */
export default function RowDetail({ row, onEdit, autoItems }: { row: SheetRow; onEdit: () => void; autoItems?: boolean }) {
  const L = useLedger();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    setConfirm(false);
    setBusy(true);
    setError('');
    try {
      await L.remove(row);
      close();
    } catch (e: any) {
      setError(e?.message || '삭제하지 못했어요');
      setBusy(false);
    }
  };

  const fields: [string, string][] = [
    ['내용', row.memo || '-'],
    ['날짜', row.date ? formatDayLabel(row.date) : '날짜 없음'],
    ['분류', `${row.major} › ${row.minor}`],
    ['결제자', row.payer && row.payer !== '-' ? row.payer : '-'],
    ['결제수단', row.method && row.method !== '-' ? row.method : '-'],
  ];
  const where = [row.sheet, row.month ? `${row.month}월` : '', `${row.row}번째 줄`].filter(Boolean).join(' · ');

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressy onPress={close} hitSlop={10} style={styles.topBtn}>
          <Ionicons name="close" size={26} color={colors.text} />
        </Pressy>
        <Txt v="subhead" weight="700">
          상세 내역
        </Txt>
        <View style={styles.topBtn} />
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.head}>
          <CategoryIcon major={row.major} size={52} />
          <Txt v="body" color={colors.text2} style={{ marginTop: 12 }}>
            {row.minor}
          </Txt>
          <Txt style={styles.amount}>{formatWon(row.amount ?? 0)}</Txt>
        </View>

        <View style={styles.card}>
          {fields.map(([k, v], i) => (
            <View key={k} style={[styles.field, i > 0 && styles.line]}>
              <Txt v="label" color={colors.text3} style={{ width: 72 }}>
                {k}
              </Txt>
              <Txt v="body" weight="600" style={{ flex: 1, textAlign: 'right' }}>
                {v}
              </Txt>
            </View>
          ))}
        </View>
        <Txt v="caption" color={colors.text3} align="center" style={{ marginTop: 12 }}>
          시트 위치: {where}
        </Txt>
        <ItemsSection row={row} autoStart={autoItems} />
      </ScrollView>

      <View style={styles.bottom}>
        {!!error && (
          <Txt v="label" color={colors.red} align="center" style={{ marginBottom: 10 }}>
            {error}
          </Txt>
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="삭제" kind="secondary" onPress={() => setConfirm(true)} disabled={busy} style={{ flex: 1 }} />
          <Button title="수정" onPress={onEdit} loading={busy} style={{ flex: 2 }} />
        </View>
      </View>

      <Sheet visible={confirm} onClose={() => setConfirm(false)} title="이 내역을 삭제할까요?">
        <Txt v="body" color={colors.text2} style={{ marginBottom: 20 }}>
          {"시트에서 이 줄이 지워지고 아래 줄이 위로 올라와요.\n금액만 지우려면 '수정' → '금액만 비우기'를 쓰세요."}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="취소" kind="secondary" onPress={() => setConfirm(false)} style={{ flex: 1 }} />
          <Button title="삭제" kind="danger" onPress={remove} style={{ flex: 1 }} />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  topBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  body: { paddingHorizontal: 20, paddingBottom: 32, maxWidth: 560, width: '100%', alignSelf: 'center' },
  head: { alignItems: 'center', paddingTop: 16, paddingBottom: 24 },
  amount: { fontSize: 34, lineHeight: 44, fontWeight: '800', letterSpacing: -1, marginTop: 4 },
  card: { backgroundColor: colors.bgGray, borderRadius: radius.md, paddingHorizontal: 16 },
  field: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, gap: 12 },
  line: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bottom: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
});

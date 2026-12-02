import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CATEGORIES, type NewTransaction, type Transaction, type TxType } from '../types';
import { addDays, formatDayLabel, toDateString } from '../utils';
import { colors } from '../theme';

interface Props {
  visible: boolean;
  editing: Transaction | null;
  onClose: () => void;
  onSubmit: (tx: NewTransaction) => void;
  onDelete: (id: number) => void;
}

export default function TransactionForm({ visible, editing, onClose, onSubmit, onDelete }: Props) {
  const [type, setType] = useState<TxType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES.expense[0].name);
  const [memo, setMemo] = useState('');
  const [date, setDate] = useState(toDateString(new Date()));
  const [error, setError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setError('');
    setConfirmingDelete(false);
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setMemo(editing.memo);
      setDate(editing.date);
    } else {
      setType('expense');
      setAmount('');
      setCategory(CATEGORIES.expense[0].name);
      setMemo('');
      setDate(toDateString(new Date()));
    }
  }, [visible, editing]);

  const changeType = (t: TxType) => {
    setType(t);
    setCategory(CATEGORIES[t][0].name);
  };

  const submit = () => {
    const value = parseInt(amount.replace(/[^0-9]/g, ''), 10);
    if (!value || value <= 0) {
      setError('금액을 입력해 주세요');
      return;
    }
    onSubmit({ type, amount: value, category, memo: memo.trim(), date });
  };

  const confirmDelete = () => {
    if (!editing) return;
    // 한 번 누르면 확인 상태, 한 번 더 누르면 삭제 (iOS/Android/웹 모두 동일하게 동작)
    if (confirmingDelete) onDelete(editing.id);
    else setConfirmingDelete(true);
  };

  const accent = type === 'expense' ? colors.expense : colors.income;
  const display = amount ? Number(amount).toLocaleString('ko-KR') : '';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={10}>
              <Text style={styles.headerBtn}>취소</Text>
            </Pressable>
            <Text style={styles.headerTitle}>{editing ? '내역 수정' : '새 내역'}</Text>
            <Pressable onPress={submit} hitSlop={10}>
              <Text style={[styles.headerBtn, { color: colors.primary, fontWeight: '700' }]}>저장</Text>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            <View style={styles.segment}>
              {(['expense', 'income'] as TxType[]).map((t) => {
                const active = t === type;
                const c = t === 'expense' ? colors.expense : colors.income;
                return (
                  <Pressable
                    key={t}
                    onPress={() => changeType(t)}
                    style={[styles.segmentItem, active && { backgroundColor: c }]}
                  >
                    <Text style={[styles.segmentText, active && { color: '#fff' }]}>
                      {t === 'expense' ? '지출' : '수입'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>금액</Text>
            <View style={styles.amountRow}>
              <TextInput
                style={[styles.amountInput, { color: accent }]}
                value={display}
                onChangeText={(t) => {
                  setAmount(t.replace(/[^0-9]/g, '').slice(0, 12));
                  setError('');
                }}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.border}
                autoFocus={!editing}
              />
              <Text style={[styles.won, { color: accent }]}>원</Text>
            </View>
            {!!error && <Text style={styles.error}>{error}</Text>}

            <Text style={styles.label}>카테고리</Text>
            <View style={styles.chips}>
              {CATEGORIES[type].map((c) => {
                const active = c.name === category;
                return (
                  <Pressable
                    key={c.name}
                    onPress={() => setCategory(c.name)}
                    style={[styles.chip, active && { borderColor: accent, backgroundColor: accent + '15' }]}
                  >
                    <Text style={[styles.chipText, active && { color: accent, fontWeight: '700' }]}>
                      {c.emoji} {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>날짜</Text>
            <View style={styles.dateRow}>
              <Pressable onPress={() => setDate(addDays(date, -1))} style={styles.dateBtn} hitSlop={8}>
                <Text style={styles.dateArrow}>‹</Text>
              </Pressable>
              <Pressable onPress={() => setDate(toDateString(new Date()))}>
                <Text style={styles.dateText}>{formatDayLabel(date)}</Text>
              </Pressable>
              <Pressable onPress={() => setDate(addDays(date, 1))} style={styles.dateBtn} hitSlop={8}>
                <Text style={styles.dateArrow}>›</Text>
              </Pressable>
            </View>

            <Text style={styles.label}>메모</Text>
            <TextInput
              style={styles.memo}
              value={memo}
              onChangeText={setMemo}
              placeholder="예: 점심 김치찌개"
              placeholderTextColor={colors.sub}
              maxLength={50}
            />

            {editing && (
              <Pressable
                onPress={confirmDelete}
                style={[styles.deleteBtn, confirmingDelete && { backgroundColor: colors.expense }]}
              >
                <Text style={[styles.deleteText, confirmingDelete && { color: '#fff' }]}>
                  {confirmingDelete ? '한 번 더 누르면 삭제돼요' : '이 내역 삭제'}
                </Text>
              </Pressable>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.card },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  headerBtn: { fontSize: 16, color: colors.sub },
  body: { padding: 20, paddingBottom: 40 },
  segment: { flexDirection: 'row', backgroundColor: colors.bg, borderRadius: 12, padding: 4 },
  segmentItem: { flex: 1, paddingVertical: 10, borderRadius: 9, alignItems: 'center' },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.sub },
  label: { marginTop: 24, marginBottom: 10, fontSize: 13, fontWeight: '600', color: colors.sub },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', borderBottomWidth: 2, borderBottomColor: colors.border },
  amountInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    fontSize: 34,
    fontWeight: '800',
    paddingVertical: 6,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}),
  },
  won: { fontSize: 22, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  chipText: { fontSize: 14, color: colors.text },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  dateBtn: { paddingHorizontal: 14, paddingVertical: 4 },
  dateArrow: { fontSize: 26, color: colors.primary },
  dateText: { fontSize: 16, fontWeight: '600', color: colors.text },
  memo: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  error: { marginTop: 8, color: colors.expense, fontSize: 13 },
  deleteBtn: { marginTop: 36, alignItems: 'center', paddingVertical: 14, borderRadius: 12 },
  deleteText: { color: colors.expense, fontSize: 15, fontWeight: '600' },
});

import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import Chips from './Chips';
import type { LedgerData, NewEntry, RowFields, SheetRow } from '../types';
import { addDays, formatDayLabel, formatWon, tag, toDateString } from '../utils';
import { colors } from '../theme';

export type FormTarget = { kind: 'new' } | { kind: 'row'; row: SheetRow } | null;

interface Props {
  target: FormTarget;
  data: LedgerData;
  me: string;
  onClose: () => void;
  onAdd: (e: NewEntry) => Promise<void>;
  onUpdate: (row: SheetRow, fields: RowFields) => Promise<void>;
  onDelete: (row: SheetRow) => Promise<void>;
}

/** 결제자·소분류로 최근에 쓴 결제수단 찾기 */
function guessMethod(data: LedgerData, payer: string, minor: string): string {
  const rows = data.months.flatMap((m) => m.rows);
  const pick = (f: (r: SheetRow) => boolean) => rows.find((r) => r.method && r.method !== '-' && f(r))?.method;
  return (
    pick((r) => r.amount !== null && r.payer === payer && r.minor === minor) ||
    pick((r) => r.payer === payer && r.minor === minor) ||
    pick((r) => r.amount !== null && r.payer === payer) ||
    pick((r) => r.payer === payer) ||
    data.methods[0] ||
    ''
  );
}

const isWeb = Platform.OS === 'web';
const noOutline = isWeb ? ({ outlineStyle: 'none' } as object) : {};

export default function EntryForm(props: Props) {
  const { target, onClose } = props;
  return (
    <Modal visible={!!target} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {target && <FormBody key={target.kind === 'row' ? `row-${target.row.row}-${target.row.memo}` : 'new'} {...props} target={target} />}
    </Modal>
  );
}

function initial(target: Exclude<FormTarget, null>, data: LedgerData, me: string) {
  const today = toDateString(new Date());
  if (target.kind === 'row') {
    const row = target.row;
    const p = row.payer && row.payer !== '-' ? row.payer : me || data.payers[0] || '';
    return {
      date: row.date || today,
      major: row.major,
      minor: row.minor,
      amount: row.amount === null ? '' : String(row.amount),
      memo: row.amount === null ? '' : row.memo,
      payer: row.payer === '-' ? '-' : p,
      method: row.method || guessMethod(data, p, row.minor),
    };
  }
  const c = data.categories[0];
  const p = me || data.payers[0] || '';
  return {
    date: today,
    major: c?.major ?? '',
    minor: c?.minors[0] ?? '',
    amount: '',
    memo: '',
    payer: p,
    method: guessMethod(data, p, c?.minors[0] ?? ''),
  };
}

function FormBody({ target, data, me, onClose, onAdd, onUpdate, onDelete }: Props & { target: Exclude<FormTarget, null> }) {
  const row = target.kind === 'row' ? target.row : null;
  const mode: 'new' | 'fill' | 'edit' = !row ? 'new' : row.amount === null ? 'fill' : 'edit';
  const [init] = useState(() => initial(target, data, me));

  const [date, setDate] = useState(init.date);
  const [major, setMajor] = useState(init.major);
  const [minor, setMinorState] = useState(init.minor);
  const [amount, setAmount] = useState(init.amount);
  const [memo, setMemo] = useState(init.memo);
  const [payer, setPayerState] = useState(init.payer);
  const [method, setMethod] = useState(init.method);
  const [methodTouched, setMethodTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // 새 입력: 결제자·소분류가 바뀌면 결제수단 자동 추천 (직접 고른 뒤에는 유지)
  const suggest = (p: string, m: string) => {
    if (mode === 'new' && !methodTouched) setMethod(guessMethod(data, p, m));
  };
  const setPayer = (p: string) => {
    setPayerState(p);
    suggest(p, minor);
  };
  const setMinor = (m: string) => {
    setMinorState(m);
    suggest(payer, m);
  };

  const minors = useMemo(() => data.categories.find((c) => c.major === major)?.minors ?? [], [data, major]);
  const value = parseInt(amount.replace(/[^0-9]/g, ''), 10) || 0;

  const changeMajor = (m: string) => {
    setMajor(m);
    setMinor(data.categories.find((c) => c.major === m)?.minors[0] ?? '');
  };

  // 시트에 들어갈 '내용' 미리보기
  const sheetMemo = useMemo(() => {
    if (mode === 'edit') return memo;
    const piece = `${memo.trim() || minor}(${value ? tag(value) : '…'})`;
    if (mode === 'fill') return memo.trim() ? piece : row?.memo || piece;
    return piece;
  }, [mode, memo, minor, value, row]);

  const sameMonthRows = useMemo(() => {
    if (mode !== 'new') return [];
    const [y, m] = date.split('-').map(Number);
    const blk = data.months.find((b) => b.year === y && b.month === m);
    return blk ? blk.rows.filter((r) => r.major === major && r.minor === minor) : null;
  }, [mode, date, data, major, minor]);

  const hint = useMemo(() => {
    if (mode !== 'new') return '';
    if (sameMonthRows === null) {
      const top = data.months[0];
      const [y, m] = date.split('-').map(Number);
      if (top && y * 12 + m > top.year * 12 + top.month) return `${m}월 줄이 아직 없어서, 지난달 항목을 복사해 새로 만들어요`;
      return `${m}월 줄이 시트에 없어요`;
    }
    const empty = sameMonthRows.find((r) => r.amount === null && (!r.payer || r.payer === '-' || r.payer === payer));
    if (empty) return `비어 있는 '${minor}' 줄을 채워요`;
    const merge = [...sameMonthRows].reverse().find((r) => r.amount !== null && r.payer === payer && r.method === method);
    if (merge) return `기존 '${merge.memo}' 줄에 합쳐요`;
    return `'${minor}' 아래에 새 줄을 추가해요`;
  }, [mode, sameMonthRows, data, date, minor, payer, method]);

  const save = async () => {
    setError('');
    if (mode !== 'edit' && !value) return setError('금액을 입력해 주세요');
    if (!major || !minor) return setError('분류를 선택해 주세요');
    setSaving(true);
    try {
      if (mode === 'new') {
        await onAdd({ date, major, minor, memo: memo.trim(), amount: value, payer, method });
      } else if (mode === 'fill') {
        await onUpdate(row!, { memo: sheetMemo, amount: value, date, payer, method });
      } else {
        await onUpdate(row!, { major, minor, memo: memo.trim(), amount: value || null, date: value ? date : '', payer, method });
      }
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setSaving(false);
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setError('');
    setSaving(true);
    try {
      await fn();
    } catch (e: any) {
      setError(e?.message || '처리하지 못했어요');
      setSaving(false);
    }
  };

  const title = mode === 'new' ? '지출 입력' : mode === 'fill' ? `${row!.minor} 채우기` : '줄 수정';
  const payerOptions = row?.payer === '-' ? ['-', ...data.payers] : data.payers;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.header}>
            <Pressable onPress={onClose} hitSlop={10} disabled={saving}>
              <Text style={styles.headerBtn}>취소</Text>
            </Pressable>
            <Text style={styles.headerTitle}>{title}</Text>
            <Pressable onPress={save} hitSlop={10} disabled={saving}>
              {saving ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <Text style={[styles.headerBtn, { color: colors.primary, fontWeight: '700' }]}>저장</Text>
              )}
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {mode === 'fill' && (
              <View style={styles.rowInfo}>
                <Text style={styles.rowInfoCat}>
                  {row!.major} › {row!.minor}
                </Text>
                {!!row!.memo && <Text style={styles.rowInfoMemo}>{row!.memo}</Text>}
              </View>
            )}

            <Text style={styles.label}>금액</Text>
            <View style={styles.amountRow}>
              <TextInput
                style={[styles.amountInput, noOutline]}
                value={value ? value.toLocaleString('ko-KR') : ''}
                onChangeText={(t) => {
                  setAmount(t.replace(/[^0-9]/g, '').slice(0, 11));
                  setError('');
                }}
                keyboardType="number-pad"
                placeholder="0"
                placeholderTextColor={colors.border}
                autoFocus={mode !== 'edit'}
              />
              <Text style={styles.won}>원</Text>
            </View>
            {!!error && <Text style={styles.error}>{error}</Text>}

            {mode !== 'fill' && (
              <>
                <Text style={styles.label}>대분류</Text>
                <Chips items={data.categories.map((c) => c.major)} value={major} onChange={changeMajor} />
                <Text style={styles.label}>소분류</Text>
                <Chips items={minors} value={minor} onChange={setMinor} />
              </>
            )}

            <Text style={styles.label}>{mode === 'edit' ? '내용 (시트에 그대로 들어가요)' : '메모'}</Text>
            <TextInput
              style={[styles.input, noOutline]}
              value={memo}
              onChangeText={setMemo}
              placeholder={mode === 'fill' && row!.memo ? `비워 두면 '${row!.memo}' 유지` : '예: 피자'}
              placeholderTextColor={colors.faint}
              maxLength={80}
            />
            {mode !== 'edit' && (
              <Text style={styles.preview}>
                시트 내용: <Text style={styles.previewStrong}>{sheetMemo}</Text>
              </Text>
            )}

            <Text style={styles.label}>결제일자</Text>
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

            <Text style={styles.label}>결제자</Text>
            <Chips items={payerOptions} value={payer} onChange={setPayer} />

            <Text style={styles.label}>결제수단</Text>
            <Chips
              items={data.methods}
              value={method}
              onChange={(m) => {
                setMethod(m);
                setMethodTouched(true);
              }}
            />

            {!!hint && (
              <View style={styles.hint}>
                <Text style={styles.hintText}>📝 {hint}</Text>
              </View>
            )}

            {mode === 'edit' && (
              <View style={{ marginTop: 32, gap: 10 }}>
                <Pressable
                  style={styles.secondaryBtn}
                  disabled={saving}
                  onPress={() => run(() => onUpdate(row!, { amount: null }))}
                >
                  <Text style={styles.secondaryText}>금액·날짜만 비우기 ({formatWon(row!.amount!)})</Text>
                </Pressable>
                <Pressable
                  style={[styles.secondaryBtn, confirmDelete && { backgroundColor: colors.expense }]}
                  disabled={saving}
                  onPress={() => (confirmDelete ? run(() => onDelete(row!)) : setConfirmDelete(true))}
                >
                  <Text style={[styles.secondaryText, { color: confirmDelete ? '#fff' : colors.expense }]}>
                    {confirmDelete ? '한 번 더 누르면 줄이 삭제돼요' : '이 줄 삭제'}
                  </Text>
                </Pressable>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
    </SafeAreaView>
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
  headerBtn: { fontSize: 16, color: colors.sub, minWidth: 32, textAlign: 'center' },
  body: { padding: 20, paddingBottom: 48 },
  rowInfo: { backgroundColor: colors.bg, borderRadius: 12, padding: 14, gap: 4 },
  rowInfoCat: { fontSize: 13, color: colors.sub, fontWeight: '600' },
  rowInfoMemo: { fontSize: 16, color: colors.text, fontWeight: '600' },
  label: { marginTop: 22, marginBottom: 10, fontSize: 13, fontWeight: '600', color: colors.sub },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', borderBottomWidth: 2, borderBottomColor: colors.border },
  amountInput: {
    flex: 1,
    minWidth: 0,
    width: '100%',
    fontSize: 34,
    fontWeight: '800',
    paddingVertical: 6,
    color: colors.text,
  },
  won: { fontSize: 22, fontWeight: '700', color: colors.text },
  error: { marginTop: 8, color: colors.expense, fontSize: 13 },
  input: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.text,
  },
  preview: { marginTop: 8, fontSize: 13, color: colors.sub },
  previewStrong: { color: colors.text, fontWeight: '600' },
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
  dateText: { fontSize: 15, fontWeight: '600', color: colors.text },
  hint: { marginTop: 24, backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12 },
  hintText: { fontSize: 13, color: colors.primary, fontWeight: '600' },
  secondaryBtn: { alignItems: 'center', paddingVertical: 14, borderRadius: 12, backgroundColor: colors.bg },
  secondaryText: { fontSize: 15, fontWeight: '600', color: colors.text },
});

import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import Field from '../ui/Field';
import Keypad, { QuickAdd } from '../ui/Keypad';
import CalendarSheet from '../ui/CalendarSheet';
import ConfirmSheet from './ConfirmSheet';
import TopBar, { goBack } from '../ui/TopBar';
import { useLedger } from '../state/ledger';
import type { IncomeRow } from '../types';
import { formatDayLabel, formatWon, parseDate, toDateString } from '../utils';
import { colors } from '../theme';

const BASE_MAJORS = ['급여', '상여금', '상품권', '기타'];

export default function IncomeEditor({ row, switcher }: { row: IncomeRow | null; switcher?: ReactNode }) {
  const L = useLedger();
  const data = L.data!;
  const people = data.payers;
  const majors = [...new Set([...(data.income?.majors ?? []), ...BASE_MAJORS])];
  const [step, setStep] = useState<'amount' | 'detail'>(row ? 'detail' : 'amount');
  const [amount, setAmount] = useState(row?.amount ?? 0);
  const [major, setMajor] = useState(row?.major ?? '급여');
  const [person, setPerson] = useState(row?.person ?? (L.config.me || people[0] || ''));
  const [memo, setMemo] = useState(row?.memo ?? '');
  const [date, setDate] = useState(row?.date || toDateString(new Date()));
  const [note, setNote] = useState(row?.note ?? '');
  const [cal, setCal] = useState(false);
  const [del, setDel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const prevMonth = ((parseDate(date).getMonth() + 11) % 12) + 1;
  const memoHint = major === '급여' ? `${prevMonth}월 급여` : major === '상여금' ? '명절 상여' : '';

  if (!data.income) {
    return (
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <TopBar close />
        <View style={{ padding: 24, gap: 12 }}>
          {switcher}
          <Txt v="title">수입 표를 찾지 못했어요</Txt>
          <Txt v="body" color={colors.text2}>
            시트의 자금현황 탭에 &apos;월 | 대분류 | 소분류 | 내용 | 금액 | 일자 | 비고&apos; 제목 줄이 있어야 수입을 기록할 수 있어요.
          </Txt>
        </View>
      </SafeAreaView>
    );
  }

  const save = async () => {
    if (!amount) return setError('금액을 입력해 주세요');
    if (!person) return setError('받은 사람을 골라 주세요');
    setSaving(true);
    setError('');
    const rec = { month: parseDate(date).getMonth() + 1, major, person, memo: memo.trim() || memoHint, amount, date, note: note.trim() };
    try {
      if (row) await L.updateRecord('income', row.row, { amount: row.amount, memo: row.memo }, rec, '수입을 수정했어요');
      else await L.addRecord('income', rec, `${person} ${rec.memo} ${formatWon(amount)}을 기록했어요`);
      goBack();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setSaving(false);
    }
  };

  if (step === 'amount') {
    return (
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <TopBar close={!row} onBack={row ? () => setStep('detail') : undefined} />
        <View style={styles.amountTop}>
          {switcher}
          <Txt v="title" color={colors.text2} style={{ marginTop: switcher ? 18 : 0 }}>
            얼마를 받았나요?
          </Txt>
          <Txt style={styles.big} color={amount ? colors.green : colors.text4} num numberOfLines={1} adjustsFontSizeToFit>
            {amount ? amount.toLocaleString('ko-KR') : '0'}원
          </Txt>
        </View>
        <View style={styles.pad}>
          <QuickAdd value={amount} onChange={setAmount} />
          <Keypad value={amount} onChange={setAmount} />
          <Button title={row ? '확인' : '다음'} onPress={() => setStep('detail')} disabled={!amount} style={{ marginTop: 8 }} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title={row ? '수입 수정' : undefined} onBack={row ? undefined : () => setStep('amount')} />
      <ScrollView contentContainerStyle={styles.detail} keyboardShouldPersistTaps="handled">
        <Pressy onPress={() => setStep('amount')} style={styles.amountRow} scale={0.98}>
          <Txt v="display" num color={colors.green}>
            +{formatWon(amount)}
          </Txt>
          <Txt v="label" weight="600" color={colors.primary}>
            금액 수정
          </Txt>
        </Pressy>
        <Txt v="heading" style={styles.h}>
          어떤 수입인가요?
        </Txt>
        <Chips items={majors} value={major} onChange={setMajor} />
        <Txt v="heading" style={styles.h}>
          누가 받았나요?
        </Txt>
        <Chips items={people} value={person} onChange={setPerson} />
        <View style={{ gap: 14, marginTop: 24 }}>
          <Field label="내용" value={memo} onChangeText={setMemo} placeholder={memoHint || '예: 중고거래'} />
          <Pressy onPress={() => setCal(true)} style={styles.dateRow} pressedStyle={{ backgroundColor: colors.fill }} scale={0.99}>
            <Txt v="body" color={colors.text2}>
              받은 날
            </Txt>
            <Txt v="body" weight="600">
              {formatDayLabel(date)} ›
            </Txt>
          </Pressy>
          <Field label="비고 (선택)" value={note} onChangeText={setNote} placeholder="예: 선거 추가수당 포함" />
        </View>
        {row && <Button title="이 수입 삭제" kind="danger" size="md" onPress={() => setDel(true)} style={{ marginTop: 24 }} />}
      </ScrollView>
      <View style={styles.bottom}>
        {!!error && (
          <Txt v="label" color={colors.red} align="center" style={{ marginBottom: 10 }}>
            {error}
          </Txt>
        )}
        <Button title="저장" onPress={save} loading={saving} />
      </View>
      <CalendarSheet visible={cal} value={date} onClose={() => setCal(false)} onPick={setDate} />
      <ConfirmSheet
        visible={del}
        title="이 수입을 삭제할까요?"
        desc="시트의 수입 표에서 이 줄이 지워져요."
        confirmLabel="삭제"
        danger
        onClose={() => setDel(false)}
        onConfirm={async () => {
          await L.deleteRecord('income', row!.row, { amount: row!.amount, memo: row!.memo }, '수입을 삭제했어요');
          goBack();
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  amountTop: { flex: 1, paddingHorizontal: 24, paddingTop: 8, gap: 6, maxWidth: 560, width: '100%', alignSelf: 'center' },
  big: { fontSize: 40, lineHeight: 52, fontWeight: '800', letterSpacing: -1 },
  pad: { paddingHorizontal: 16, paddingBottom: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  detail: { paddingHorizontal: 20, paddingBottom: 32, maxWidth: 560, width: '100%', alignSelf: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  h: { marginTop: 26, marginBottom: 12 },
  dateRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderRadius: 10 },
  bottom: { paddingHorizontal: 20, paddingVertical: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
});

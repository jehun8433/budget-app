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
import Segmented from '../../ui/Segmented';
import CalendarSheet from '../../ui/CalendarSheet';
import ConfirmSheet from '../../components/ConfirmSheet';
import { useLedger } from '../../state/ledger';
import type { EventRow } from '../../types';
import { formatDayLabel, toDateString } from '../../utils';
import { colors } from '../../theme';

type Kind = '수입' | '지출';
const EVENT_MAJORS = ['결혼식', '장례식', '돌잔치', '출산', '집들이', '생일', '선물'];
const PARENT_MAJORS = ['용돈', '선물', '축의금'];
const PARENT_MINORS = ['설', '추석', '어버이날', '생신', '기타'];
const REMARKS = ['현금', '계좌이체', '선물', '카드'];
const RELATIONS = ['친구', '형제', '친척', '직장'];

export default function EventForm() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const L = useLedger();
  const ev = L.data?.events;
  const [table, rowStr] = id.startsWith('new-') ? [id.slice(4), ''] : id.split('-');
  const isParent = table === 'parent';
  const row = ev && rowStr ? (isParent ? ev.parents : ev.events).find((r) => r.row === Number(rowStr)) ?? null : null;

  const [kind, setKind] = useState<Kind>(row ? (row.kind === '수입' ? '수입' : '지출') : '지출');
  const [relation, setRelation] = useState(row?.relation ?? '');
  const [name, setName] = useState(row?.name ?? '');
  const [major, setMajor] = useState(row?.major ?? (isParent ? '용돈' : ''));
  const [minor, setMinor] = useState(row?.minor ?? '');
  const [amount, setAmount] = useState(row?.amount ? String(Math.abs(row.amount)) : '');
  const [date, setDate] = useState(row?.date || toDateString(new Date()));
  const [remark, setRemark] = useState(row?.remark ?? '현금');
  const [cal, setCal] = useState(false);
  const [del, setDel] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  if (!ev || (rowStr && !row) || (table !== 'event' && table !== 'parent')) return <Redirect href="/events" />;

  const majors = [...new Set([...(isParent ? ev.parentMajors : ev.eventMajors), ...(isParent ? PARENT_MAJORS : EVENT_MAJORS)])];
  const relations = [...new Set([...ev.relations, ...RELATIONS])];
  const expect = (r: EventRow) => ({ name: r.name, amount: r.amount });

  const save = async () => {
    const n = Number(amount || 0);
    if (!name.trim()) return setError('성함을 적어 주세요');
    if (!major.trim()) return setError('분류를 골라 주세요');
    if (!n) return setError('금액을 적어 주세요');
    setSaving(true);
    setError('');
    const rec: Record<string, unknown> = { kind, name: name.trim(), major: major.trim(), minor: minor.trim(), amount: kind === '수입' ? n : -n, date, remark };
    if (!isParent) rec.relation = relation.trim();
    try {
      if (row) await L.updateRecord(isParent ? 'parent' : 'event', row.row, expect(row), rec, '수정했어요');
      else await L.addRecord(isParent ? 'parent' : 'event', rec, `${name.trim()} ${major.trim()} 기록했어요`);
      goBack('/events');
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title={`${isParent ? '부모님' : '경조사'} ${row ? '수정' : '기록'}`} close />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Segmented<Kind>
            items={[
              ['지출', isParent ? '드렸어요' : '냈어요'],
              ['수입', '받았어요'],
            ]}
            value={kind}
            onChange={setKind}
          />
          <View style={{ gap: 16, marginTop: 20 }}>
            <Field label="금액" money value={amount} onChangeText={setAmount} placeholder="0" />
            <Field label={isParent ? '누구에게 / 누가' : '성함'} value={name} onChangeText={setName} placeholder={isParent ? '예: 어머니' : '예: 홍길동, 김영희'} />
            {!isParent && (
              <View style={{ gap: 8 }}>
                <Txt v="label" weight="600" color={colors.text2}>
                  관계
                </Txt>
                <Chips items={relations} value={relation} onChange={setRelation} />
              </View>
            )}
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                분류
              </Txt>
              <Chips items={majors} value={major} onChange={setMajor} />
            </View>
            {isParent ? (
              <View style={{ gap: 8 }}>
                <Txt v="label" weight="600" color={colors.text2}>
                  때
                </Txt>
                <Chips items={PARENT_MINORS} value={minor} onChange={setMinor} />
              </View>
            ) : (
              <Field label="내용 (선택)" value={minor} onChangeText={setMinor} placeholder="예: 축의금, 다이슨 청소기" />
            )}
            <Pressy onPress={() => setCal(true)} style={styles.dateRow} pressedStyle={{ backgroundColor: colors.fill }} scale={0.99}>
              <Txt v="body" color={colors.text2}>
                날짜
              </Txt>
              <Txt v="body" weight="600">
                {formatDayLabel(date)} ›
              </Txt>
            </Pressy>
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                방법
              </Txt>
              <Chips items={[...new Set([...REMARKS, remark].filter(Boolean))]} value={remark} onChange={setRemark} />
            </View>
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
      <ConfirmSheet
        visible={del}
        title="이 기록을 삭제할까요?"
        desc="시트의 경조사 탭에서 이 줄이 지워져요."
        confirmLabel="삭제"
        danger
        onClose={() => setDel(false)}
        onConfirm={async () => {
          await L.deleteRecord(isParent ? 'parent' : 'event', row!.row, expect(row!), '삭제했어요');
          goBack('/events');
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

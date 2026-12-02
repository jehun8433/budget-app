import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Sheet from '../ui/Sheet';
import Pressy from '../ui/Pressy';
import Txt from '../ui/Txt';
import { useLedger } from '../state/ledger';
import { filledRows, sum } from '../selectors';
import { formatWon } from '../utils';
import { colors } from '../theme';

/** "12월 ▾" 제목. 누르면 달 고르기 */
export default function MonthSwitcher({ suffix = '' }: { suffix?: string }) {
  const { data, month, monthIdx, setMonthIdx } = useLedger();
  const [open, setOpen] = useState(false);
  if (!data || !month) return null;
  const thisYear = new Date().getFullYear();
  return (
    <>
      <Pressy onPress={() => setOpen(true)} style={styles.btn} scale={0.97}>
        <Txt v="title">
          {month.year !== thisYear ? `${month.year}년 ` : ''}
          {month.month}월{suffix}
        </Txt>
        <Ionicons name="chevron-down" size={20} color={colors.text3} style={{ marginTop: 3 }} />
      </Pressy>
      <Sheet visible={open} onClose={() => setOpen(false)} title="어느 달을 볼까요?">
        <View style={{ gap: 2 }}>
          {data.months.map((m, i) => (
            <Pressy
              key={`${m.year}-${m.month}`}
              onPress={() => {
                setMonthIdx(i);
                setOpen(false);
              }}
              style={[styles.item, i === monthIdx && { backgroundColor: colors.primarySoft }]}
              pressedStyle={{ backgroundColor: colors.fill }}
              scale={0.99}
            >
              <Txt v="body" weight={i === monthIdx ? '700' : '500'} color={i === monthIdx ? colors.primary : colors.text}>
                {m.year}년 {m.month}월
              </Txt>
              <Txt v="body" color={colors.text3} num>
                {formatWon(sum(filledRows(m)))}
              </Txt>
            </Pressy>
          ))}
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  item: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12 },
});

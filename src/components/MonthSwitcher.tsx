import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Sheet from '../ui/Sheet';
import Pressy from '../ui/Pressy';
import Txt from '../ui/Txt';
import { useLedger } from '../state/ledger';
import { filledRows, sum } from '../selectors';
import { formatWon } from '../utils';
import { colors } from '../theme';

const ROW_H = 52;
const HEAD_H = 36;

/** "12월 ▾" 제목. 누르면 달 고르기 (연도별로 묶고, 길면 스크롤) */
export default function MonthSwitcher({ suffix = '' }: { suffix?: string }) {
  const { data, month, monthIdx, setMonthIdx } = useLedger();
  const [open, setOpen] = useState(false);
  if (!data || !month) return null;
  const thisYear = new Date().getFullYear();

  // 연도별 묶음 (최신 먼저)
  const groups: { year: number; items: { i: number; month: number; total: number }[] }[] = [];
  data.months.forEach((m, i) => {
    let g = groups.find((x) => x.year === m.year);
    if (!g) groups.push((g = { year: m.year, items: [] }));
    g.items.push({ i, month: m.month, total: sum(filledRows(m)) });
  });
  // 고른 달이 보이도록 처음 스크롤 위치
  let offset = 0;
  for (const g of groups) {
    offset += HEAD_H;
    const k = g.items.findIndex((x) => x.i === monthIdx);
    if (k >= 0) {
      offset += k * ROW_H;
      break;
    }
    offset += g.items.length * ROW_H;
  }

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
        <ScrollView style={styles.scroll} contentOffset={{ x: 0, y: Math.max(0, offset - ROW_H * 2) }} showsVerticalScrollIndicator>
          {groups.map((g) => (
            <View key={g.year}>
              <View style={styles.head}>
                <Txt v="label" weight="700" color={colors.text3}>
                  {g.year}년
                </Txt>
              </View>
              {g.items.map((it) => (
                <Pressy
                  key={it.i}
                  onPress={() => {
                    setMonthIdx(it.i);
                    setOpen(false);
                  }}
                  style={[styles.item, it.i === monthIdx && { backgroundColor: colors.primarySoft }]}
                  pressedStyle={{ backgroundColor: colors.fill }}
                  scale={0.99}
                >
                  <Txt v="body" weight={it.i === monthIdx ? '700' : '500'} color={it.i === monthIdx ? colors.primary : colors.text}>
                    {it.month}월
                  </Txt>
                  <Txt v="body" color={colors.text3} num>
                    {formatWon(it.total)}
                  </Txt>
                </Pressy>
              ))}
            </View>
          ))}
        </ScrollView>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  scroll: { maxHeight: 440 },
  head: { height: HEAD_H, justifyContent: 'flex-end', paddingHorizontal: 12, paddingBottom: 6 },
  item: { height: ROW_H, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, borderRadius: 12 },
});

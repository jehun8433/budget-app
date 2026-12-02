import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MonthSwitcher from '../components/MonthSwitcher';
import TopBar from '../ui/TopBar';
import Segmented from '../ui/Segmented';
import CategoryIcon from '../ui/CategoryIcon';
import Pressy from '../ui/Pressy';
import Txt from '../ui/Txt';
import { useLedger } from '../state/ledger';
import { breakdown, filledRows, shortWon, sum } from '../selectors';
import { formatWon } from '../utils';
import { colors, radius } from '../theme';

type By = 'major' | 'payer' | 'method';
const PALETTE = ['#3B6EF5', '#F5A524', '#16A36A', '#F04452', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16', '#64748B', '#A16207'];

export default function Stats() {
  const L = useLedger();
  const [by, setBy] = useState<By>('major');
  const filled = filledRows(L.month);
  const total = sum(filled);
  const list = breakdown(filled, (r) => (by === 'major' ? r.major : by === 'payer' ? (r.payer === '-' ? '공용' : r.payer) : r.method));

  // 최근 6개월 추이 (왼쪽이 과거)
  const trend = (L.data?.months ?? [])
    .slice(0, 6)
    .map((m, i) => ({ i, label: `${m.month}월`, total: sum(filledRows(m)) }))
    .reverse();
  const maxT = Math.max(1, ...trend.map((t) => t.total));

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="통계" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ paddingHorizontal: 4 }}>
          <MonthSwitcher suffix=" 통계" />
        </View>

        <View style={styles.card}>
          <Txt v="label" color={colors.text2}>
            월별 지출
          </Txt>
          <View style={styles.bars}>
            {trend.map((t) => {
              const on = t.i === L.monthIdx;
              return (
                <Pressy key={t.i} onPress={() => L.setMonthIdx(t.i)} style={styles.barCol} scale={0.95}>
                  <Txt v="tiny" color={on ? colors.primary : colors.text3} num>
                    {shortWon(t.total)}
                  </Txt>
                  <View style={styles.barTrack}>
                    <View style={[styles.bar, { height: `${Math.max(2, (t.total / maxT) * 100)}%`, backgroundColor: on ? colors.primary : colors.fillStrong }]} />
                  </View>
                  <Txt v="caption" weight={on ? '700' : '500'} color={on ? colors.text : colors.text3}>
                    {t.label}
                  </Txt>
                </Pressy>
              );
            })}
          </View>
        </View>

        <View style={styles.card}>
          <Segmented<By>
            items={[
              ['major', '분류별'],
              ['payer', '결제자별'],
              ['method', '결제수단별'],
            ]}
            value={by}
            onChange={setBy}
          />
          <Txt v="title" num style={{ marginTop: 20 }}>
            {formatWon(total)}
          </Txt>
          {list.length > 0 && (
            <View style={styles.stack}>
              {list.map(([k, v], i) => (
                <View key={k} style={{ flex: v, backgroundColor: PALETTE[i % PALETTE.length] }} />
              ))}
            </View>
          )}
          <View style={{ marginTop: 8 }}>
            {list.length === 0 && (
              <Txt v="label" color={colors.text3} align="center" style={{ paddingVertical: 24 }}>
                이 달에는 아직 지출이 없어요
              </Txt>
            )}
            {list.map(([k, v], i) => (
              <View key={k} style={styles.row}>
                {by === 'major' ? (
                  <CategoryIcon major={k} size={36} />
                ) : (
                  <View style={[styles.swatch, { backgroundColor: PALETTE[i % PALETTE.length] }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Txt v="body" weight="600">
                    {k}
                  </Txt>
                  <Txt v="caption" color={colors.text3}>
                    {total ? Math.round((v / total) * 1000) / 10 : 0}%
                  </Txt>
                </View>
                <Txt v="body" weight="700" num>
                  {formatWon(v)}
                </Txt>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  bars: { flexDirection: 'row', height: 170, marginTop: 14, gap: 6 },
  barCol: { flex: 1, alignItems: 'center', gap: 6 },
  barTrack: { flex: 1, width: '62%', maxWidth: 36, justifyContent: 'flex-end' },
  bar: { width: '100%', borderRadius: 8 },
  stack: { flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2, marginTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  swatch: { width: 12, height: 12, borderRadius: 6, marginHorizontal: 12 },
});

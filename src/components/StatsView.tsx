import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SheetRow } from '../types';
import { formatWon } from '../utils';
import { colors } from '../theme';

const BAR_COLORS = ['#3B6EF5', '#F59E0B', '#10B981', '#E5484D', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16', '#64748B', '#A16207'];

function Breakdown({ title, rows, keyOf }: { title: string; rows: SheetRow[]; keyOf: (r: SheetRow) => string }) {
  const total = rows.reduce((s, r) => s + (r.amount ?? 0), 0);
  const by = new Map<string, number>();
  rows.forEach((r) => by.set(keyOf(r) || '(없음)', (by.get(keyOf(r) || '(없음)') ?? 0) + (r.amount ?? 0)));
  const list = [...by.entries()].sort((a, b) => b[1] - a[1]);
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>{title}</Text>
      {list.length === 0 ? (
        <Text style={styles.empty}>입력된 지출이 없어요</Text>
      ) : (
        <>
          <View style={styles.stack}>
            {list.map(([k, v], i) => (
              <View key={k} style={{ flex: v, backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }} />
            ))}
          </View>
          {list.map(([k, v], i) => (
            <View key={k} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }]} />
              <Text style={styles.rowLabel} numberOfLines={1}>
                {k}
              </Text>
              <Text style={styles.rowPct}>{total ? ((v / total) * 100).toFixed(1) : 0}%</Text>
              <Text style={styles.rowAmt}>{formatWon(v)}</Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

export default function StatsView({ rows }: { rows: SheetRow[] }) {
  const filled = rows.filter((r) => r.amount !== null);
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 14 }}>
      <Breakdown title="대분류별" rows={filled} keyOf={(r) => r.major} />
      <Breakdown title="결제자별" rows={filled} keyOf={(r) => r.payer} />
      <Breakdown title="결제수단별" rows={filled} keyOf={(r) => r.method} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginBottom: 14 },
  empty: { color: colors.sub, textAlign: 'center', paddingVertical: 16 },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginBottom: 12, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  rowPct: { width: 56, textAlign: 'right', fontSize: 13, color: colors.sub },
  rowAmt: { width: 112, textAlign: 'right', fontSize: 15, fontWeight: '600', color: colors.text },
});

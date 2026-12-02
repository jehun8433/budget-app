import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Transaction, TxType } from '../types';
import { emojiFor } from '../types';
import { formatWon } from '../utils';
import { colors } from '../theme';

const BAR_COLORS = ['#3B6EF5', '#F59E0B', '#10B981', '#E5484D', '#8B5CF6', '#06B6D4', '#EC4899', '#84CC16', '#64748B', '#A16207'];

function Breakdown({ items, type }: { items: Transaction[]; type: TxType }) {
  const filtered = items.filter((t) => t.type === type);
  const total = filtered.reduce((s, t) => s + t.amount, 0);
  const byCat = new Map<string, number>();
  filtered.forEach((t) => byCat.set(t.category, (byCat.get(t.category) ?? 0) + t.amount));
  const rows = [...byCat.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{type === 'expense' ? '카테고리별 지출' : '카테고리별 수입'}</Text>
        <Text style={[styles.cardTotal, { color: type === 'expense' ? colors.expense : colors.income }]}>
          {formatWon(total)}
        </Text>
      </View>
      {rows.length === 0 ? (
        <Text style={styles.empty}>이번 달 내역이 없어요</Text>
      ) : (
        <>
          <View style={styles.stack}>
            {rows.map(([cat, amt], i) => (
              <View key={cat} style={{ flex: amt, backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }} />
            ))}
          </View>
          {rows.map(([cat, amt], i) => {
            const pct = total ? (amt / total) * 100 : 0;
            return (
              <View key={cat} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }]} />
                <Text style={styles.rowLabel}>
                  {emojiFor(type, cat)} {cat}
                </Text>
                <Text style={styles.rowPct}>{pct.toFixed(1)}%</Text>
                <Text style={styles.rowAmt}>{formatWon(amt)}</Text>
              </View>
            );
          })}
        </>
      )}
    </View>
  );
}

export default function StatsView({ items }: { items: Transaction[] }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, gap: 16 }}>
      <Breakdown items={items} type="expense" />
      <Breakdown items={items} type="income" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardTotal: { fontSize: 16, fontWeight: '800' },
  empty: { color: colors.sub, textAlign: 'center', paddingVertical: 20 },
  stack: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', marginBottom: 14, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, marginRight: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: colors.text },
  rowPct: { width: 60, textAlign: 'right', fontSize: 13, color: colors.sub },
  rowAmt: { width: 110, textAlign: 'right', fontSize: 15, fontWeight: '600', color: colors.text },
});

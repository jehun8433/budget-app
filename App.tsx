import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import TransactionForm from './src/components/TransactionForm';
import StatsView from './src/components/StatsView';
import * as db from './src/db';
import { emojiFor, type NewTransaction, type Transaction } from './src/types';
import { formatDayLabel, formatWon, monthKey } from './src/utils';
import { colors } from './src/theme';

db.initDb();

type Tab = 'list' | 'stats';

function Main() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month0, setMonth0] = useState(now.getMonth());
  const [items, setItems] = useState<Transaction[]>([]);
  const [tab, setTab] = useState<Tab>('list');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Transaction | null>(null);

  const key = monthKey(year, month0);

  const reload = useCallback(async () => {
    setItems(await db.getTransactionsByMonth(key));
  }, [key]);

  useEffect(() => {
    reload();
  }, [reload]);

  const moveMonth = (delta: number) => {
    const d = new Date(year, month0 + delta, 1);
    setYear(d.getFullYear());
    setMonth0(d.getMonth());
  };

  const { income, expense } = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of items) t.type === 'income' ? (income += t.amount) : (expense += t.amount);
    return { income, expense };
  }, [items]);

  const sections = useMemo(() => {
    const map = new Map<string, Transaction[]>();
    for (const t of items) {
      if (!map.has(t.date)) map.set(t.date, []);
      map.get(t.date)!.push(t);
    }
    return [...map.entries()].map(([date, data]) => ({
      title: date,
      net: data.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0),
      data,
    }));
  }, [items]);

  const openNew = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (t: Transaction) => {
    setEditing(t);
    setFormOpen(true);
  };

  const handleSubmit = async (tx: NewTransaction) => {
    if (editing) await db.updateTransaction(editing.id, tx);
    else await db.addTransaction(tx);
    setFormOpen(false);
    // 다른 달 날짜로 저장했다면 그 달로 이동
    const [y, m] = tx.date.split('-').map(Number);
    if (y !== year || m - 1 !== month0) {
      setYear(y);
      setMonth0(m - 1);
    } else {
      reload();
    }
  };

  const handleDelete = async (id: number) => {
    await db.deleteTransaction(id);
    setFormOpen(false);
    reload();
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="dark" />

      <View style={styles.monthNav}>
        <Pressable onPress={() => moveMonth(-1)} hitSlop={12}>
          <Text style={styles.monthArrow}>‹</Text>
        </Pressable>
        <Text style={styles.monthTitle}>
          {year}년 {month0 + 1}월
        </Text>
        <Pressable onPress={() => moveMonth(1)} hitSlop={12}>
          <Text style={styles.monthArrow}>›</Text>
        </Pressable>
      </View>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>이번 달 잔액</Text>
        <Text style={styles.balance}>{formatWon(income - expense)}</Text>
        <View style={styles.summaryRow}>
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>수입</Text>
            <Text style={[styles.summaryValue, { color: colors.income }]}>+{formatWon(income)}</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.summaryCol}>
            <Text style={styles.summaryLabel}>지출</Text>
            <Text style={[styles.summaryValue, { color: colors.expense }]}>-{formatWon(expense)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.tabs}>
        {(['list', 'stats'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
            <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{t === 'list' ? '내역' : '통계'}</Text>
          </Pressable>
        ))}
      </View>

      {tab === 'list' ? (
        <SectionList
          sections={sections}
          keyExtractor={(t) => String(t.id)}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
          stickySectionHeadersEnabled={false}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Text style={{ fontSize: 40 }}>📒</Text>
              <Text style={styles.emptyText}>아직 내역이 없어요{'\n'}아래 + 버튼으로 기록해 보세요</Text>
            </View>
          }
          renderSectionHeader={({ section }) => (
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>{formatDayLabel(section.title)}</Text>
              <Text style={styles.sectionNet}>
                {section.net >= 0 ? '+' : '-'}
                {formatWon(Math.abs(section.net))}
              </Text>
            </View>
          )}
          renderItem={({ item, index, section }) => (
            <Pressable
              onPress={() => openEdit(item)}
              style={({ pressed }) => [
                styles.item,
                index === 0 && styles.itemFirst,
                index === section.data.length - 1 && styles.itemLast,
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={styles.itemIcon}>
                <Text style={{ fontSize: 20 }}>{emojiFor(item.type, item.category)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {item.memo || item.category}
                </Text>
                {!!item.memo && <Text style={styles.itemSub}>{item.category}</Text>}
              </View>
              <Text style={[styles.itemAmount, { color: item.type === 'income' ? colors.income : colors.text }]}>
                {item.type === 'income' ? '+' : '-'}
                {formatWon(item.amount)}
              </Text>
            </Pressable>
          )}
        />
      ) : (
        <StatsView items={items} />
      )}

      <Pressable
        onPress={openNew}
        style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.95 }] }]}
        accessibilityLabel="내역 추가"
      >
        <Text style={styles.fabText}>＋</Text>
      </Pressable>

      <TransactionForm
        visible={formOpen}
        editing={editing}
        onClose={() => setFormOpen(false)}
        onSubmit={handleSubmit}
        onDelete={handleDelete}
      />
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingVertical: 12,
  },
  monthArrow: { fontSize: 28, color: colors.primary, paddingHorizontal: 8 },
  monthTitle: { fontSize: 19, fontWeight: '700', color: colors.text },
  summary: { marginHorizontal: 16, backgroundColor: colors.card, borderRadius: 18, padding: 20 },
  summaryLabel: { fontSize: 13, color: colors.sub },
  balance: { fontSize: 30, fontWeight: '800', color: colors.text, marginTop: 4, marginBottom: 16 },
  summaryRow: { flexDirection: 'row', alignItems: 'center' },
  summaryCol: { flex: 1, gap: 4 },
  summaryValue: { fontSize: 16, fontWeight: '700' },
  divider: { width: 1, height: 32, backgroundColor: colors.border, marginHorizontal: 12 },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 4,
    backgroundColor: '#E9EBEF',
    borderRadius: 10,
    padding: 3,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: colors.card },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.sub },
  tabTextActive: { color: colors.text },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 18,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 13, fontWeight: '600', color: colors.sub },
  sectionNet: { fontSize: 13, color: colors.sub },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  itemFirst: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  itemLast: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  itemSub: { fontSize: 12, color: colors.sub, marginTop: 2 },
  itemAmount: { fontSize: 15, fontWeight: '700' },
  emptyBox: { alignItems: 'center', paddingTop: 60, gap: 12 },
  emptyText: { textAlign: 'center', color: colors.sub, lineHeight: 22 },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 36,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  fabText: { color: '#fff', fontSize: 30, fontWeight: '400', marginTop: -2 },
});

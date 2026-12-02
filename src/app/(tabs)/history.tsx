import { useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import MonthSwitcher from '../../components/MonthSwitcher';
import Segmented from '../../ui/Segmented';
import Pressy from '../../ui/Pressy';
import ListRow from '../../ui/ListRow';
import CategoryIcon from '../../ui/CategoryIcon';
import Txt from '../../ui/Txt';
import { rowId, useLedger } from '../../state/ledger';
import { byRecent, emptyRows, filledRows, monthIncome, sum } from '../../selectors';
import type { IncomeRow, SheetRow } from '../../types';
import { formatWon, parseDate } from '../../utils';
import { colors } from '../../theme';

type Kind = 'expense' | 'income';
type Filter = 'all' | 'todo';
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const INCOME_ICON: Record<string, string> = { 급여: '💰', 상여금: '🎉', 상품권: '🎁' };

function dayTitle(d: string) {
  if (!d) return '날짜 없음';
  const x = parseDate(d);
  return `${x.getMonth() + 1}월 ${x.getDate()}일 ${WD[x.getDay()]}요일`;
}

type Section = { title: string; total: number; data: (SheetRow | IncomeRow)[] };

export default function History() {
  const L = useLedger();
  const params = useLocalSearchParams<{ filter?: string; kind?: string }>();
  const [kind, setKind] = useState<Kind>(params.kind === 'income' ? 'income' : 'expense');
  const [filter, setFilter] = useState<Filter>(params.filter === 'todo' ? 'todo' : 'all');
  const [lastParams, setLastParams] = useState(`${params.filter}|${params.kind}`);
  if (`${params.filter}|${params.kind}` !== lastParams) {
    setLastParams(`${params.filter}|${params.kind}`);
    if (params.filter === 'todo') {
      setKind('expense');
      setFilter('todo');
    }
    if (params.kind === 'income') setKind('income');
  }
  const filled = filledRows(L.month);
  const empties = emptyRows(L.month);
  const incomes = monthIncome(L.data, L.month);

  const sections: Section[] = (() => {
    const map = new Map<string, (SheetRow | IncomeRow)[]>();
    const list: (SheetRow | IncomeRow)[] = kind === 'income' ? [...incomes].sort((a, b) => (a.date < b.date ? 1 : -1)) : filter === 'todo' ? empties : byRecent(filled);
    list.forEach((r) => {
      const k = kind === 'expense' && filter === 'todo' ? (r as SheetRow).major : r.date;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    });
    return [...map.entries()].map(([k, data]) => ({
      title: kind === 'expense' && filter === 'todo' ? k : dayTitle(k),
      total: data.reduce((s, r) => s + (r.amount ?? 0), 0),
      data,
    }));
  })();

  const total = kind === 'income' ? incomes.reduce((s, r) => s + (r.amount ?? 0), 0) : sum(filled);

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headRow}>
          <MonthSwitcher />
          <View style={{ width: 150 }}>
            <Segmented<Kind>
              items={[
                ['expense', '지출'],
                ['income', '수입'],
              ]}
              value={kind}
              onChange={setKind}
            />
          </View>
        </View>
        <Txt v="label" color={colors.text3} num style={{ marginTop: 4 }}>
          {kind === 'income' ? '수입' : '지출'} {formatWon(total)} · {kind === 'income' ? incomes.length : filled.length}건
        </Txt>
        {kind === 'expense' && (
          <View style={styles.filters}>
            {(
              [
                ['all', '전체'],
                ['todo', `채워야 할 항목 ${empties.length}`],
              ] as [Filter, string][]
            ).map(([k, label]) => (
              <Pressy key={k} onPress={() => setFilter(k)} style={[styles.filter, filter === k && styles.filterOn]} haptic>
                <Txt v="label" weight={filter === k ? '700' : '500'} color={filter === k ? '#fff' : colors.text2}>
                  {label}
                </Txt>
              </Pressy>
            ))}
          </View>
        )}
      </View>
      <SectionList<SheetRow | IncomeRow, Section>
        sections={sections}
        keyExtractor={(r) => `${kind}-${rowId(r)}`}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={L.loading} onRefresh={L.refresh} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHead}>
            <Txt v="label" weight="600" color={colors.text3}>
              {section.title}
            </Txt>
            {!(kind === 'expense' && filter === 'todo') && (
              <Txt v="label" color={colors.text3} num>
                {kind === 'income' ? '+' : ''}
                {formatWon(section.total)}
              </Txt>
            )}
          </View>
        )}
        renderItem={({ item }) => {
          if (kind === 'income') {
            const r = item as IncomeRow;
            return (
              <ListRow
                left={
                  <View style={styles.incomeIcon}>
                    <Txt style={{ fontSize: 20 }}>{INCOME_ICON[r.major] ?? '💵'}</Txt>
                  </View>
                }
                title={r.memo || r.major}
                sub={[r.major, r.person, r.note].filter(Boolean).join(' · ')}
                rightText={`+${formatWon(r.amount ?? 0)}`}
                rightColor={colors.green}
                onPress={() => router.push(`/income/${r.row}`)}
              />
            );
          }
          const r = item as SheetRow;
          return (
            <ListRow
              left={<CategoryIcon major={r.major} />}
              title={r.memo || r.minor}
              sub={[r.minor, r.method, r.payer].filter((x) => x && x !== '-').join(' · ')}
              rightText={r.amount === null ? undefined : formatWon(r.amount)}
              right={
                r.amount === null ? (
                  <Txt v="label" weight="700" color={colors.primary}>
                    채우기
                  </Txt>
                ) : undefined
              }
              onPress={() => router.push(`/row/${encodeURIComponent(rowId(r))}`)}
            />
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Txt style={{ fontSize: 40 }}>{kind === 'income' ? '💸' : filter === 'todo' ? '🎉' : '📭'}</Txt>
            <Txt v="body" color={colors.text3} align="center">
              {kind === 'income'
                ? L.data?.income
                  ? '이 달에 기록된 수입이 없어요\n+ 버튼에서 수입을 고르면 기록할 수 있어요'
                  : "시트에서 수입 표를 찾지 못했어요\n(자금현황 탭의 '월 | 대분류 | 소분류 | 내용 | 금액 | 일자 | 비고')"
                : filter === 'todo'
                  ? '이번 달 빈칸을 모두 채웠어요!'
                  : '아직 내역이 없어요'}
            </Txt>
          </View>
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  header: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 6 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  filters: { flexDirection: 'row', gap: 8, marginTop: 14 },
  filter: { height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.fill, justifyContent: 'center' },
  filterOn: { backgroundColor: colors.text },
  list: { paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 4 },
  incomeIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#E8F7EF', alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: 10, paddingTop: 80, paddingHorizontal: 24 },
});

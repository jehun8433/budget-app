import { useState } from 'react';
import { RefreshControl, SectionList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import MonthSwitcher from '../../components/MonthSwitcher';
import Segmented from '../../ui/Segmented';
import ListRow from '../../ui/ListRow';
import CategoryIcon from '../../ui/CategoryIcon';
import Txt from '../../ui/Txt';
import { useLedger } from '../../state/ledger';
import { byRecent, emptyRows, filledRows, sum } from '../../selectors';
import type { SheetRow } from '../../types';
import { formatWon, parseDate } from '../../utils';
import { colors } from '../../theme';

type Filter = 'all' | 'todo';
const WD = ['일', '월', '화', '수', '목', '금', '토'];

function dayTitle(d: string) {
  if (!d) return '날짜 없음';
  const x = parseDate(d);
  return `${x.getMonth() + 1}월 ${x.getDate()}일 ${WD[x.getDay()]}요일`;
}

export default function History() {
  const L = useLedger();
  const params = useLocalSearchParams<{ filter?: string }>();
  const [filter, setFilter] = useState<Filter>(params.filter === 'todo' ? 'todo' : 'all');
  const [lastParam, setLastParam] = useState(params.filter);
  if (params.filter !== lastParam) {
    setLastParam(params.filter);
    if (params.filter === 'todo') setFilter('todo');
  }
  const filled = filledRows(L.month);
  const empties = emptyRows(L.month);

  const sections = (() => {
    const map = new Map<string, SheetRow[]>();
    const list = filter === 'todo' ? empties : byRecent(filled);
    list.forEach((r) => {
      const k = filter === 'todo' ? r.major : r.date;
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(r);
    });
    return [...map.entries()].map(([k, data]) => ({ title: filter === 'todo' ? k : dayTitle(k), total: sum(data), data }));
  })();

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <View style={styles.header}>
        <MonthSwitcher />
        <Txt v="label" color={colors.text3} num style={{ marginTop: 4 }}>
          지출 {formatWon(sum(filled))} · {filled.length}건
        </Txt>
        <View style={{ marginTop: 16 }}>
          <Segmented<Filter>
            items={[
              ['all', '전체 내역'],
              ['todo', `채워야 할 항목 ${empties.length}`],
            ]}
            value={filter}
            onChange={setFilter}
          />
        </View>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(r) => String(r.row)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.list}
        refreshControl={<RefreshControl refreshing={L.loading} onRefresh={L.refresh} />}
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHead}>
            <Txt v="label" weight="600" color={colors.text3}>
              {section.title}
            </Txt>
            {filter === 'all' && (
              <Txt v="label" color={colors.text3} num>
                {formatWon(section.total)}
              </Txt>
            )}
          </View>
        )}
        renderItem={({ item: r }) => (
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
            onPress={() => router.push(`/row/${r.row}`)}
          />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Txt style={{ fontSize: 40 }}>{filter === 'todo' ? '🎉' : '📭'}</Txt>
            <Txt v="body" color={colors.text3} align="center">
              {filter === 'todo' ? '이번 달 빈칸을 모두 채웠어요!' : '아직 내역이 없어요'}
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
  list: { paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 4 },
  empty: { alignItems: 'center', gap: 10, paddingTop: 80 },
});

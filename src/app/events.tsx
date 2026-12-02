import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Segmented from '../ui/Segmented';
import ListRow from '../ui/ListRow';
import Button from '../ui/Button';
import { useLedger } from '../state/ledger';
import type { EventRow } from '../types';
import { formatWon, shortDate } from '../utils';
import { colors, radius } from '../theme';

type Tab = 'event' | 'parent';
const ICON: Record<string, string> = { 집들이: '🏠', 돌잔치: '🎂', 생일: '🎂', 출산: '👶', 선물: '🎁', 결혼식: '💐', 축의금: '💐', 장례식: '🕯️', 조의금: '🕯️', 용돈: '💌', 생신: '🎂' };

function EventIcon({ major, income }: { major: string; income: boolean }) {
  return (
    <View style={[styles.icon, { backgroundColor: income ? '#E8F7EF' : colors.fill }]}>
      <Txt style={{ fontSize: 20 }}>{ICON[major] ?? (income ? '💝' : '📮')}</Txt>
    </View>
  );
}

export default function Events() {
  const L = useLedger();
  const ev = L.data?.events;
  const [tab, setTab] = useState<Tab>('event');
  const year = String(new Date().getFullYear());

  if (!ev) {
    return (
      <SafeAreaView style={[styles.page]} edges={['top']}>
        <TopBar title="경조사" bg={colors.bgGray} />
        <View style={{ padding: 32, alignItems: 'center', gap: 8 }}>
          <Txt style={{ fontSize: 40 }}>💐</Txt>
          <Txt v="heading">경조사 표를 찾지 못했어요</Txt>
          <Txt v="label" color={colors.text3} align="center">
            시트의 &apos;경조사&apos; 탭에 &apos;구분 | 관계 | 성함 | 대분류 | 소분류 | 금액 | 일자 | Remark&apos; 표가 있으면 여기에 보여요
          </Txt>
        </View>
      </SafeAreaView>
    );
  }

  const rows = (tab === 'event' ? ev.events : ev.parents).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
  const thisYear = rows.filter((r) => r.date.startsWith(year));
  const got = thisYear.filter((r) => (r.amount ?? 0) > 0).reduce((s, r) => s + (r.amount ?? 0), 0);
  const gave = thisYear.filter((r) => (r.amount ?? 0) < 0).reduce((s, r) => s - (r.amount ?? 0), 0);

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="경조사" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Segmented<Tab>
          items={[
            ['event', `경조사 ${ev.events.length}`],
            ['parent', `부모님 ${ev.parents.length}`],
          ]}
          value={tab}
          onChange={setTab}
        />
        <View style={styles.card}>
          <Txt v="label" color={colors.text2}>
            {year}년
          </Txt>
          <View style={styles.sumRow}>
            <View style={{ flex: 1 }}>
              <Txt v="caption" color={colors.text3}>
                받은 돈·선물
              </Txt>
              <Txt v="heading" num color={colors.green}>
                {formatWon(got)}
              </Txt>
            </View>
            <View style={{ flex: 1 }}>
              <Txt v="caption" color={colors.text3}>
                {tab === 'parent' ? '드린 돈' : '낸 돈·선물'}
              </Txt>
              <Txt v="heading" num>
                {formatWon(gave)}
              </Txt>
            </View>
          </View>
        </View>

        {tab === 'parent' && ev.budget && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              양가 부모님 용돈 기준
            </Txt>
            <View style={[styles.budgetRow, { marginTop: 10 }]}>
              <Txt v="caption" color={colors.text3} style={{ flex: 1 }} />
              {ev.budget.people.map((p) => (
                <Txt key={p} v="caption" weight="700" color={colors.text3} style={styles.budgetCell}>
                  {p}
                </Txt>
              ))}
            </View>
            {ev.budget.rows.map((r) => (
              <View key={r.label} style={styles.budgetRow}>
                <Txt v="label" weight={r.label === '총' ? '700' : '500'} style={{ flex: 1 }}>
                  {r.label}
                </Txt>
                {r.values.map((v, i) => (
                  <Txt key={i} v="label" weight={r.label === '총' ? '700' : '500'} num style={styles.budgetCell}>
                    {v === null ? '' : formatWon(v)}
                  </Txt>
                ))}
              </View>
            ))}
          </View>
        )}

        <View style={[styles.card, { paddingHorizontal: 0, paddingVertical: 8 }]}>
          {rows.length === 0 && (
            <Txt v="label" color={colors.text3} align="center" style={{ padding: 24 }}>
              아직 기록이 없어요
            </Txt>
          )}
          {rows.map((r: EventRow) => {
            const income = (r.amount ?? 0) > 0;
            return (
              <ListRow
                key={r.row}
                left={<EventIcon major={r.major} income={income} />}
                title={tab === 'event' ? `${r.name} · ${r.major}` : `${r.name} · ${r.minor || r.major}`}
                sub={[r.relation, tab === 'event' ? r.minor : r.major, r.remark, shortDate(r.date)].filter(Boolean).join(' · ')}
                rightText={`${income ? '+' : ''}${formatWon(r.amount ?? 0)}`}
                rightColor={income ? colors.green : colors.text}
                onPress={() => router.push(`/event/${tab}-${r.row}`)}
              />
            );
          })}
        </View>
      </ScrollView>
      <View style={styles.bottom}>
        <Button title={tab === 'event' ? '경조사 기록하기' : '부모님 기록하기'} onPress={() => router.push(`/event/new-${tab}`)} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 24, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  sumRow: { flexDirection: 'row', marginTop: 10, gap: 12 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  budgetRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6 },
  budgetCell: { width: 96, textAlign: 'right' },
  bottom: { padding: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
});

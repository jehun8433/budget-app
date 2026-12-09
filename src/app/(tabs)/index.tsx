import { type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import MonthSwitcher from '../../components/MonthSwitcher';
import Txt from '../../ui/Txt';
import Pressy from '../../ui/Pressy';
import Chips from '../../ui/Chips';
import ListRow from '../../ui/ListRow';
import CategoryIcon from '../../ui/CategoryIcon';
import { rowId, useLedger } from '../../state/ledger';
import { breakdown, byRecent, emptyRows, filledRows, lastMonthSameDay, monthIncome, shortWon, sum } from '../../selectors';
import { settle, settleReady } from '../../settlement';
import { budgetStatus } from '../../budget';
import { NewYearCard } from '../../components/NewYear';
import { formatWon, shortDate } from '../../utils';
import { colors, radius } from '../../theme';

const PAYER_COLORS = [colors.primary, '#F5A524', '#16A36A', '#8B5CF6'];

function Card({ title, action, onAction, children }: { title?: string; action?: string; onAction?: () => void; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {!!title && (
        <View style={styles.cardHead}>
          <Txt v="subhead" weight="700">
            {title}
          </Txt>
          {!!action && (
            <Pressy onPress={onAction} hitSlop={8}>
              <Txt v="label" color={colors.text3}>
                {action} ›
              </Txt>
            </Pressy>
          )}
        </View>
      )}
      {children}
    </View>
  );
}

export default function Home() {
  const L = useLedger();
  const { data, month, monthIdx, config, backend } = L;
  const filled = filledRows(month);
  const empties = emptyRows(month);
  const total = sum(filled);
  const prev = data ? lastMonthSameDay(data.months, monthIdx) : null;
  const payers = breakdown(filled, (r) => (r.payer === '-' ? '' : r.payer));
  const topCats = breakdown(filled, (r) => r.major).slice(0, 4);
  const recent = byRecent(filled).slice(0, 5);

  const diff = prev === null ? null : total - prev;
  const income = monthIncome(data, month).reduce((s, r) => s + (r.amount ?? 0), 0);
  // 정산: 급여 기간이 끝났거나 진행 중인 가장 최근 달
  const settleMonth = data?.months.find((m) => settleReady(m.year, m.month) !== 'future');
  const settles = data && settleMonth && data.income ? data.payers.map((p) => settle(data, settleMonth.year, settleMonth.month, p)) : [];
  const bs = data && (data.budgets ?? []).length ? budgetStatus(data, month) : null;
  const bRatio = bs && bs.total ? bs.used / bs.total : 0;
  const warn = bs ? bs.lines.filter((l) => l.over || l.pace === 'fast').slice(0, 2) : [];
  const assets = data?.assets;
  const goal = assets?.current && assets?.target ? Math.min(1, assets.current / assets.target) : null;
  // 방금 저장한 지출 → '품목도 기록할까요?' (그 줄을 찾아서 상세 화면으로)
  const ask = L.itemsAsk;
  const askRow = ask
    ? data?.months
        .flatMap((m) => m.rows)
        .filter((r) => r.date === ask.entry.date && r.memo === ask.entry.memo && r.amount === ask.entry.amount && r.minor === ask.entry.minor)
        .sort((x, y) => y.row - x.row)[0]
    : undefined;

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={L.loading} onRefresh={L.refresh} />}
      >
        <View style={styles.header}>
          <MonthSwitcher />
        </View>

        {L.syncing ? (
          <Txt v="caption" color={colors.text3} align="center" style={{ marginBottom: 8 }}>
            지난번 내용이에요 · 시트에서 최신 내용 받는 중…
          </Txt>
        ) : !!L.error && !L.loading ? (
          <Pressy onPress={L.refresh} hitSlop={8} style={{ marginBottom: 8 }}>
            <Txt v="caption" color={colors.orange} align="center">
              최신 내용을 못 받았어요 (지난번 내용이에요) · 다시 받기 ↻
            </Txt>
          </Pressy>
        ) : null}

        {L.outbox.map((p) => (
          <View key={p.id} style={[styles.pending, !!p.error && styles.pendingFail]}>
            <Txt v="label" weight="600" color={p.error ? colors.red : colors.text2} style={{ flex: 1 }} numberOfLines={2}>
              {p.error ? `'${p.label}' 저장 못 했어요 · ${p.error}` : `'${p.label}' 시트에 저장하는 중…`}
            </Txt>
            {!!p.error && (
              <>
                <Pressy onPress={() => L.retryPending(p.id)} hitSlop={6} style={styles.pendingBtn}>
                  <Txt v="label" weight="700" color={colors.primary}>
                    다시
                  </Txt>
                </Pressy>
                <Pressy onPress={() => L.dropPending(p.id)} hitSlop={6} style={styles.pendingBtn}>
                  <Txt v="label" weight="700" color={colors.text3}>
                    버리기
                  </Txt>
                </Pressy>
              </>
            )}
          </View>
        ))}

        {!!ask && !!askRow && (
          <View style={styles.pending}>
            <Txt v="label" weight="600" color={colors.text2} style={{ flex: 1 }} numberOfLines={2}>
              {`'${ask.label}' 저장했어요 · 🧺 품목도 기록할까요?`}
            </Txt>
            <Pressy onPress={() => router.push(`/row/${encodeURIComponent(rowId(askRow))}?items=1`)} hitSlop={6} style={styles.pendingBtn}>
              <Txt v="label" weight="700" color={colors.primary}>
                기록하기
              </Txt>
            </Pressy>
            <Pressy onPress={() => L.setItemsAsk(null)} hitSlop={6} style={styles.pendingBtn}>
              <Txt v="label" weight="700" color={colors.text3}>
                ✕
              </Txt>
            </Pressy>
          </View>
        )}

        {backend?.kind === 'demo' && (
          <Pressy onPress={() => router.push('/setup')} style={styles.demo} scale={0.98}>
            <Txt v="label" weight="600" color={colors.orange}>
              체험 모드예요 · 예시 데이터로 둘러보는 중
            </Txt>
            <Txt v="label" weight="700" color={colors.orange}>
              내 시트 연결 ›
            </Txt>
          </Pressy>
        )}

        <NewYearCard />

        {!config.me && !!data?.payers.length && (
          <Card title="이 휴대폰은 누가 쓰나요?">
            <Txt v="label" color={colors.text3} style={{ marginBottom: 12 }}>
              입력할 때 결제자로 먼저 골라 둘게요
            </Txt>
            <Chips items={data.payers} value="" onChange={L.setMe} />
          </Card>
        )}

        {/* 이번 달 쓴 돈 */}
        <Pressy onPress={() => router.push('/history')} style={styles.card} scale={0.985}>
          <Txt v="label" color={colors.text2}>
            {month?.month}월에 쓴 돈
          </Txt>
          <Txt v="display" num style={{ marginTop: 6 }}>
            {formatWon(total)}
          </Txt>
          {diff !== null && (
            <Txt v="label" color={colors.text3} style={{ marginTop: 6 }}>
              지난달 이맘때보다{' '}
              <Txt v="label" weight="700" color={diff > 0 ? colors.red : colors.primary}>
                {formatWon(Math.abs(diff))} {diff > 0 ? '더' : '덜'}
              </Txt>{' '}
              썼어요
            </Txt>
          )}
          {payers.length > 0 && total > 0 && (
            <>
              <View style={styles.split}>
                {payers.map(([p, v], i) => (
                  <View key={p} style={{ flex: v, backgroundColor: PAYER_COLORS[i % PAYER_COLORS.length] }} />
                ))}
              </View>
              <View style={styles.legend}>
                {payers.map(([p, v], i) => (
                  <View key={p} style={styles.legendItem}>
                    <View style={[styles.dot, { backgroundColor: PAYER_COLORS[i % PAYER_COLORS.length] }]} />
                    <Txt v="caption" color={colors.text2}>
                      {p === '(없음)' ? '공용' : p}{' '}
                      <Txt v="caption" weight="700" color={colors.text} num>
                        {formatWon(v)}
                      </Txt>
                    </Txt>
                  </View>
                ))}
              </View>
            </>
          )}
        </Pressy>

        {/* 수입 · 정산 · 자산 */}
        <View style={styles.duo}>
          <Pressy onPress={() => router.push({ pathname: '/history', params: { kind: 'income' } })} style={[styles.card, styles.half]} scale={0.97}>
            <Txt v="label" color={colors.text2}>
              {month?.month}월 수입
            </Txt>
            <Txt v="heading" num color={income ? colors.green : colors.text4} style={{ marginTop: 4 }}>
              {data?.income ? `+${shortWon(income)}` : '-'}
            </Txt>
          </Pressy>
          <Pressy onPress={() => router.push('/assets')} style={[styles.card, styles.half]} scale={0.97}>
            <Txt v="label" color={colors.text2}>
              자산 목표
            </Txt>
            <Txt v="heading" num style={{ marginTop: 4 }}>
              {goal === null ? '-' : `${Math.round(goal * 1000) / 10}%`}
            </Txt>
            {goal !== null && (
              <View style={[styles.track, { marginTop: 8 }]}>
                <View style={[styles.fill, { width: `${goal * 100}%` }]} />
              </View>
            )}
          </Pressy>
        </View>

        {bs ? (
          <Pressy onPress={() => router.push('/budget')} style={styles.card} scale={0.985}>
            <View style={styles.cardHead}>
              <Txt v="subhead" weight="700">
                {month?.month}월 예산 {Math.round(bRatio * 100)}% 사용
              </Txt>
              <Txt v="label" color={colors.text3}>
                자세히 ›
              </Txt>
            </View>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${Math.min(1, bRatio) * 100}%`, backgroundColor: bRatio > 1 ? colors.red : colors.primary }]} />
            </View>
            <Txt v="label" color={colors.text3} num style={{ marginTop: 8 }}>
              {bs.total - bs.used >= 0 ? `${formatWon(bs.total - bs.used)} 남았어요` : `${formatWon(bs.used - bs.total)} 넘었어요`}
            </Txt>
            {warn.map((l) => (
              <Txt key={l.budget.major + l.budget.minor} v="label" weight="600" color={l.over ? colors.red : colors.orange} style={{ marginTop: 6 }}>
                {l.over ? '⚠️' : '🏃'} {l.budget.minor || l.budget.major} {l.over ? `예산을 ${shortWon(l.used - l.budget.amount)} 넘었어요` : '평소보다 빨리 쓰고 있어요'}
              </Txt>
            ))}
          </Pressy>
        ) : data?.managed ? (
          <Pressy onPress={() => router.push('/budget')} style={[styles.card, styles.budgetCta]} scale={0.985}>
            <Txt style={{ fontSize: 26 }}>🎯</Txt>
            <View style={{ flex: 1 }}>
              <Txt v="body" weight="700">
                예산을 만들어 볼까요?
              </Txt>
              <Txt v="label" color={colors.text3}>
                지난 3달 평균으로 바로 만들어 드려요
              </Txt>
            </View>
            <Txt v="heading" color={colors.text4}>
              ›
            </Txt>
          </Pressy>
        ) : null}

        {settles.length > 0 && settleMonth && (
          <Card title={`${settleMonth.month}월 정산`} action="자세히" onAction={() => router.push('/settle')}>
            <View style={{ gap: 10, marginTop: 4 }}>
              {settles.map((s) => (
                <Pressy key={s.person} onPress={() => router.push('/settle')} style={styles.settleRow} scale={0.98}>
                  <Txt v="body" weight="600" style={{ flex: 1 }}>
                    {s.person}
                  </Txt>
                  <Txt v="label" color={s.amount >= 0 ? colors.primary : colors.orange}>
                    {s.amount >= 0 ? '토스로 보낼 돈' : '토스에서 받을 돈'}
                  </Txt>
                  <Txt v="body" weight="700" num>
                    {formatWon(Math.abs(s.amount))}
                  </Txt>
                  {s.settled.length > 0 && <Txt v="label">✅</Txt>}
                </Pressy>
              ))}
            </View>
          </Card>
        )}

        {/* 채워야 할 항목 */}
        {empties.length > 0 && (
          <Card
            title={`채워야 할 항목 ${empties.length}개`}
            action={empties.length > 4 ? '모두 보기' : undefined}
            onAction={() => router.push({ pathname: '/history', params: { filter: 'todo' } })}
          >
            <View style={styles.rows}>
              {empties.slice(0, 4).map((r) => (
                <ListRow
                  key={rowId(r)}
                  left={<CategoryIcon major={r.major} size={40} />}
                  title={r.memo || r.minor}
                  sub={`${r.minor} · ${[r.payer, r.method].filter((x) => x && x !== '-').join(' · ')}`}
                  right={
                    <View style={styles.fillBtn}>
                      <Txt v="label" weight="700" color={colors.primary}>
                        채우기
                      </Txt>
                    </View>
                  }
                  onPress={() => router.push(`/row/${encodeURIComponent(rowId(r))}`)}
                />
              ))}
            </View>
          </Card>
        )}

        {/* 최근 내역 */}
        <Card title="최근 내역" action={filled.length > 5 ? '전체' : undefined} onAction={() => router.push('/history')}>
          {recent.length === 0 ? (
            <Txt v="label" color={colors.text3} align="center" style={{ paddingVertical: 20 }}>
              아직 이번 달 내역이 없어요{'\n'}아래 + 버튼으로 첫 지출을 적어 보세요 ✍️
            </Txt>
          ) : (
            <View style={styles.rows}>
              {recent.map((r) => (
                <ListRow
                  key={rowId(r)}
                  left={<CategoryIcon major={r.major} size={40} />}
                  title={r.memo || r.minor}
                  sub={[r.minor, shortDate(r.date)].filter(Boolean).join(' · ')}
                  rightText={formatWon(r.amount ?? 0)}
                  onPress={() => router.push(`/row/${encodeURIComponent(rowId(r))}`)}
                />
              ))}
            </View>
          )}
        </Card>

        {/* 많이 쓴 분류 */}
        {topCats.length > 0 && (
          <Card title="어디에 많이 썼을까요?" action="통계" onAction={() => router.push('/stats')}>
            <View style={{ gap: 14, marginTop: 4 }}>
              {topCats.map(([k, v]) => (
                <View key={k} style={styles.catRow}>
                  <CategoryIcon major={k} size={32} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={styles.catTop}>
                      <Txt v="label" weight="600">
                        {k}
                      </Txt>
                      <Txt v="label" weight="700" num>
                        {formatWon(v)}
                      </Txt>
                    </View>
                    <View style={styles.track}>
                      <View style={[styles.fill, { width: `${Math.max(3, (v / topCats[0][1]) * 100)}%` }]} />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  pending: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgGray, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 10 },
  pendingFail: { backgroundColor: colors.redSoft },
  pendingBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { paddingHorizontal: 4, paddingTop: 6, paddingBottom: 4 },
  demo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.orangeSoft,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  cardHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  rows: { marginHorizontal: -20 },
  split: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 2, marginTop: 18 },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 10 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  duo: { flexDirection: 'row', gap: 12 },
  budgetCta: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  half: { flex: 1, padding: 18 },
  settleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bgGray, borderRadius: 12, padding: 14 },
  fillBtn: { backgroundColor: colors.primarySoft, paddingHorizontal: 12, height: 32, borderRadius: 16, justifyContent: 'center' },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  catTop: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.fill, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
});

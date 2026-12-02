import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import FlowBars from '../ui/charts/FlowBars';
import TrendLine, { type TrendPoint } from '../ui/charts/TrendLine';
import StackBar from '../ui/charts/StackBar';
import { SERIES } from '../ui/charts/palette';
import { useLedger } from '../state/ledger';
import { cashflow, composition, loanPaid, projection } from '../report';
import { shortWon } from '../selectors';
import { formatWon } from '../utils';
import { colors, radius } from '../theme';

function Legend({ items }: { items: string[] }) {
  return (
    <View style={styles.legend}>
      {items.map((t, i) => (
        <View key={t} style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: SERIES[i] }]} />
          <Txt v="caption" color={colors.text2}>
            {t}
          </Txt>
        </View>
      ))}
    </View>
  );
}

// 올해는 '8월', 다른 해는 '25년 8월'
const ymLabel = (ym: string) => (Number(ym.slice(0, 4)) === new Date().getFullYear() ? '' : `${ym.slice(2, 4)}년 `) + `${Number(ym.slice(5, 7))}월`;

export default function Report() {
  const L = useLedger();
  const data = L.data;
  const flow = data ? cashflow(data) : [];
  const [fSel, setFSel] = useState(-1);
  const snaps = data?.snapshots ?? [];
  const [tSel, setTSel] = useState(-1);
  if (!data) return null;

  const a = data.assets;
  const year = new Date().getFullYear();

  // ── 월별 수입·지출 (평균은 끝난 달만: 이번 달은 아직 진행 중)
  const now = new Date();
  const isNow = (f: { year: number; month: number }) => f.year === now.getFullYear() && f.month === now.getMonth() + 1;
  const withIncome = flow.filter((f) => f.hasIncome && !isNow(f));
  const avgLeft = withIncome.length ? withIncome.reduce((s, f) => s + f.income - f.expense, 0) / withIncome.length : null;
  const fi = fSel >= 0 && fSel < flow.length ? fSel : flow.length - 1;
  const fm = flow[fi];

  // ── 총자금 추이
  const points: TrendPoint[] = snaps.map((s) => ({ key: Number(s.ym.slice(0, 4)) * 12 + Number(s.ym.slice(5, 7)), label: ymLabel(s.ym), value: s.total }));
  const proj = projection(snaps, a?.target ?? null);
  const lastP = points[points.length - 1];
  const forecast =
    proj && lastP && proj.slope > 0
      ? (() => {
          const k = proj.reach ? proj.reach.year * 12 + proj.reach.month : lastP.key + 6;
          const span = Math.max(3, lastP.key - (points[0]?.key ?? lastP.key));
          const kk = Math.min(k, lastP.key + span); // 예측선은 기록한 기간만큼만 (도달 시점은 아래 글로)
          return { key: kk, label: '', value: lastP.value + proj.slope * (kk - lastP.key) };
        })()
      : null;
  const ti = tSel >= 0 && tSel < points.length ? tSel : points.length - 1;
  const firstP = points[0];

  // ── 자산 구성 · 대출
  const comp = composition(a);
  const compTotal = comp.reduce((s, c) => s + c.value, 0);
  const loan = loanPaid(data, year);

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="자금 흐름" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* 월별 수입·지출 */}
        <View style={styles.card}>
          <Txt v="subhead" weight="700">
            월별 수입 · 지출
          </Txt>
          {avgLeft !== null ? (
            <Txt v="body" color={colors.text2} style={{ marginTop: 4 }}>
              최근 {withIncome.length}달 평균 매달{' '}
              <Txt v="body" weight="700" color={avgLeft >= 0 ? colors.primary : colors.red} num>
                {formatWon(Math.abs(Math.round(avgLeft)))} {avgLeft >= 0 ? '남았어요' : '모자랐어요'}
              </Txt>
            </Txt>
          ) : (
            <Txt v="label" color={colors.text3} style={{ marginTop: 4 }}>
              수입이 기록된 달이 없어서 지출만 보여요
            </Txt>
          )}
          <Legend items={['수입', '지출']} />
          {flow.length > 0 ? (
            <FlowBars data={flow.map((f) => ({ label: `${f.month}월`, values: [f.income, f.expense] }))} selected={fi} onSelect={setFSel} />
          ) : (
            <Txt v="label" color={colors.text3}>
              기록이 없어요
            </Txt>
          )}
          {fm && (
            <View style={styles.detail}>
              <Txt v="label" weight="700">
                {fm.year}년 {fm.month}월
              </Txt>
              <View style={styles.detailRow}>
                <Txt v="label" color={colors.text2}>
                  수입
                </Txt>
                <Txt v="label" weight="600" num>
                  {fm.hasIncome ? formatWon(fm.income) : '기록 없음'}
                </Txt>
              </View>
              <View style={styles.detailRow}>
                <Txt v="label" color={colors.text2}>
                  지출
                </Txt>
                <Txt v="label" weight="600" num>
                  {formatWon(fm.expense)}
                </Txt>
              </View>
              {isNow(fm) && (
                <Txt v="caption" color={colors.orange}>
                  아직 진행 중인 달이에요
                </Txt>
              )}
              {fm.hasIncome && (
                <View style={styles.detailRow}>
                  <Txt v="label" color={colors.text2}>
                    남은 돈
                  </Txt>
                  <Txt v="label" weight="700" num color={fm.income - fm.expense >= 0 ? colors.primary : colors.red}>
                    {fm.income - fm.expense >= 0 ? '+' : '−'}
                    {formatWon(Math.abs(fm.income - fm.expense))}
                  </Txt>
                </View>
              )}
            </View>
          )}
          <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
            막대를 누르면 그 달 금액이 보여요 · 지출에는 대출 원금 상환도 들어 있어요
          </Txt>
        </View>

        {/* 총자금 추이 */}
        <View style={styles.card}>
          <Txt v="subhead" weight="700">
            총자금 추이
          </Txt>
          {points.length === 0 ? (
            <Txt v="label" color={colors.text3} style={{ marginTop: 8 }}>
              아직 기록이 없어요. 자금현황의 총자금을 달마다 &apos;자산기록&apos; 탭에 자동으로 적어 둬요.
            </Txt>
          ) : (
            <>
              <Txt v="title" num style={{ marginTop: 4 }}>
                {formatWon(points[ti].value)}
              </Txt>
              <Txt v="label" color={colors.text3}>
                {points[ti].label}
                {firstP && points[ti].key !== firstP.key && (
                  <Txt v="label" weight="600" color={points[ti].value >= firstP.value ? colors.primary : colors.red}>
                    {'  '}
                    {firstP.label}보다 {points[ti].value >= firstP.value ? '+' : '−'}
                    {shortWon(Math.abs(points[ti].value - firstP.value))}
                  </Txt>
                )}
              </Txt>
              <View style={{ marginTop: 10 }}>
                <TrendLine points={points} target={a?.target ?? null} targetLabel="목표" forecast={forecast} selected={ti} onSelect={setTSel} />
              </View>
              <View style={styles.note}>
                <Txt v="label" color={colors.text2}>
                  {proj
                    ? proj.slope > 0
                      ? `한 달에 약 ${shortWon(proj.slope)}씩 늘고 있어요.` +
                        (proj.reach && a?.target ? ` 이 속도면 목표 ${shortWon(a.target)}은 ${proj.reach.year}년 ${proj.reach.month}월쯤이에요.` : '') +
                        ' 점선은 지금 속도로 이어 그린 선이에요.'
                      : '최근에는 총자금이 줄고 있어요.'
                    : '기록이 3달 이상 쌓이면 목표에 언제 닿을지 예측해 드려요.'}
                </Txt>
              </View>
            </>
          )}
        </View>

        {/* 자산 구성 */}
        {comp.length > 0 && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              자산 구성
            </Txt>
            <Txt v="label" color={colors.text3} style={{ marginBottom: 12 }}>
              상품권·지역화폐 제외 · {formatWon(compTotal)}
            </Txt>
            <StackBar values={comp.map((c) => c.value)} />
            <View style={{ marginTop: 12, gap: 8 }}>
              {comp.map((c, i) => (
                <View key={c.name} style={styles.compRow}>
                  <View style={[styles.swatch, { backgroundColor: SERIES[i % SERIES.length] }]} />
                  <Txt v="body" style={{ flex: 1 }}>
                    {c.name}
                  </Txt>
                  <Txt v="label" color={colors.text3} num>
                    {Math.round((c.value / compTotal) * 100)}%
                  </Txt>
                  <Txt v="body" weight="700" num style={{ minWidth: 96, textAlign: 'right' }}>
                    {shortWon(c.value)}
                  </Txt>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* 대출 */}
        {(loan.principal > 0 || loan.interest > 0 || (a?.loanTotal ?? 0) > 0) && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700">
              {year}년 대출 상환
            </Txt>
            <View style={styles.tiles}>
              <View style={styles.tile}>
                <Txt v="caption" color={colors.text3}>
                  갚은 원금
                </Txt>
                <Txt v="heading" num>
                  {shortWon(loan.principal)}
                </Txt>
              </View>
              <View style={styles.tile}>
                <Txt v="caption" color={colors.text3}>
                  낸 이자
                </Txt>
                <Txt v="heading" num>
                  {shortWon(loan.interest)}
                </Txt>
              </View>
              <View style={styles.tile}>
                <Txt v="caption" color={colors.text3}>
                  남은 대출
                </Txt>
                <Txt v="heading" num>
                  {a?.loanTotal ? shortWon(a.loanTotal) : '-'}
                </Txt>
              </View>
            </View>
            <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
              지출의 &apos;대출 › 원금 / 이자&apos; 기록 {loan.months}달 기준 · 남은 대출은 자금현황의 총대출
            </Txt>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  legend: { flexDirection: 'row', gap: 14, marginTop: 12, marginBottom: 6 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
  detail: { marginTop: 10, backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 12, gap: 4 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  note: { marginTop: 10, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 },
  compRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tiles: { flexDirection: 'row', gap: 8, marginTop: 12 },
  tile: { flex: 1, backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 12, gap: 2 },
});

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Sheet from '../ui/Sheet';
import Chips from '../ui/Chips';
import Field from '../ui/Field';
import CategoryIcon from '../ui/CategoryIcon';
import MonthSwitcher from '../components/MonthSwitcher';
import { useLedger } from '../state/ledger';
import { budgetStatus, suggestBudgets, suggestionLabel, type BudgetLine } from '../budget';
import { shortWon } from '../selectors';
import type { Budget } from '../types';
import { formatWon } from '../utils';
import { colors, radius } from '../theme';

function barColor(l: BudgetLine) {
  if (l.over) return colors.red;
  if (l.pace === 'fast') return colors.orange;
  return colors.primary;
}

function LineRow({ l, dayRatio, child, onPress }: { l: BudgetLine; dayRatio: number | null; child?: boolean; onPress: () => void }) {
  const left = l.budget.amount - l.used;
  const status = l.fixed
    ? l.used === 0
      ? '아직 안 나갔어요'
      : l.over
        ? `${shortWon(-left)} 더 나갔어요`
        : l.ratio >= 0.9
          ? '다 나갔어요'
          : `${shortWon(left)} 남음`
    : l.over
      ? `${shortWon(-left)} 넘었어요`
      : `${shortWon(left)} 남음`;
  return (
    <Pressy onPress={onPress} style={[styles.line, child && styles.child]} pressedStyle={{ backgroundColor: colors.fill }} scale={0.985}>
      {child ? <View style={{ width: 4 }} /> : <CategoryIcon major={l.budget.major} size={36} />}
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={styles.between}>
          <Txt v={child ? 'label' : 'body'} weight="600" numberOfLines={1} style={{ flexShrink: 1 }}>
            {child ? `└ ${l.budget.minor}` : l.budget.major}
            {l.fixed && !child ? (
              <Txt v="caption" color={colors.text3}>
                {'  '}고정
              </Txt>
            ) : null}
          </Txt>
          <Txt v="label" num color={colors.text2}>
            <Txt v="label" weight="700" color={l.over ? colors.red : colors.text} num>
              {shortWon(l.used)}
            </Txt>{' '}
            / {shortWon(l.budget.amount)}
          </Txt>
        </View>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(1, l.ratio) * 100}%`, backgroundColor: barColor(l) }]} />
          {dayRatio !== null && !l.fixed && <View style={[styles.today, { left: `${dayRatio * 100}%` }]} />}
        </View>
        <Txt v="caption" color={l.over ? colors.red : l.pace === 'fast' ? colors.orange : colors.text3}>
          {status}
          {l.pace === 'fast' && !l.over ? ' · 평소보다 빨라요' : ''}
        </Txt>
      </View>
    </Pressy>
  );
}

type EditState = { mode: 'edit'; budget: Budget } | { mode: 'add' } | null;

/** 최근 3달 평균으로 다시 맞추기: 지금 예산과 평균을 비교해서 고른 분류만 바꿈 (소분류 예산은 그대로) */
function RebaseBody({ onClose }: { onClose: () => void }) {
  const L = useLedger();
  const data = L.data!;
  const current = data.budgets ?? [];
  const sug = suggestBudgets(data);
  const sugOf = new Map(sug.map((b) => [b.major, b.amount]));
  const majors = current.filter((b) => !b.minor);
  // 바뀌는 분류 / 새로 생긴 분류 / 평균이 없는 분류
  const changed = majors.filter((b) => sugOf.has(b.major) && sugOf.get(b.major) !== b.amount);
  const same = majors.filter((b) => sugOf.get(b.major) === b.amount);
  const none = majors.filter((b) => !sugOf.has(b.major));
  const added = sug.filter((b) => !majors.some((m) => m.major === b.major));
  const [picked, setPicked] = useState<Set<string>>(() => new Set(changed.map((b) => b.major)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toggle = (m: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(m)) n.delete(m);
      else n.add(m);
      return n;
    });

  const apply = async () => {
    setBusy(true);
    setError('');
    const items = [
      ...current.map((b) => (!b.minor && picked.has(b.major) ? { ...b, amount: sugOf.get(b.major)! } : b)),
      ...added.filter((b) => picked.has(b.major)),
    ];
    try {
      await L.changeSettings({ op: 'replace', kind: 'budget', items });
      L.showToast(`예산 ${picked.size}개를 최근 3달 평균으로 바꿨어요`);
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(false);
    }
  };

  const row = (major: string, from: number | null, to: number | null, check: boolean) => (
    <Pressy key={major} onPress={check ? () => toggle(major) : undefined} disabled={!check} style={styles.rebaseRow} scale={0.99}>
      {check ? (
        <View style={[styles.box, picked.has(major) && styles.boxOn]}>
          {picked.has(major) && (
            <Txt v="caption" weight="700" color="#fff">
              ✓
            </Txt>
          )}
        </View>
      ) : (
        <View style={{ width: 22 }} />
      )}
      <CategoryIcon major={major} size={30} />
      <Txt v="body" weight="600" style={{ flex: 1 }}>
        {major}
      </Txt>
      <Txt v="label" num color={colors.text3}>
        {from === null ? '없음' : shortWon(from)}
      </Txt>
      <Txt v="label" color={colors.text4}>
        →
      </Txt>
      <Txt v="label" weight="700" num color={to === null ? colors.text3 : to > (from ?? 0) ? colors.red : colors.primary} style={{ minWidth: 44, textAlign: 'right' }}>
        {to === null ? '그대로' : shortWon(to)}
      </Txt>
    </Pressy>
  );

  return (
    <View style={{ gap: 6 }}>
      <Txt v="label" color={colors.text3} style={{ marginBottom: 6 }}>
        {suggestionLabel(data)} 동안 쓴 돈의 평균이에요 (만원 단위 올림). 직접 정한 소분류 예산은 그대로 둬요.
      </Txt>
      <ScrollView style={{ maxHeight: 380 }}>
        {changed.map((b) => (
          row(b.major, b.amount, sugOf.get(b.major)!, true)
        ))}
        {added.length > 0 && (
          <Txt v="caption" weight="700" color={colors.text3} style={styles.groupLabel}>
            예산에 없던 분류
          </Txt>
        )}
        {added.map((b) => (
          row(b.major, null, b.amount, true)
        ))}
        {same.length + none.length > 0 && (
          <Txt v="caption" weight="700" color={colors.text3} style={styles.groupLabel}>
            바뀌지 않는 분류
          </Txt>
        )}
        {same.map((b) => (
          row(b.major, b.amount, b.amount, false)
        ))}
        {none.map((b) => (
          row(b.major, b.amount, null, false)
        ))}
      </ScrollView>
      {!changed.length && !added.length && (
        <Txt v="label" color={colors.text3}>
          지금 예산이 최근 3달 평균과 같아요.
        </Txt>
      )}
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <Button title={picked.size ? `${picked.size}개 바꾸기` : '고른 분류가 없어요'} onPress={apply} loading={busy} disabled={!picked.size} style={{ marginTop: 8 }} />
    </View>
  );
}

function EditBody({ state, onClose }: { state: Exclude<EditState, null>; onClose: () => void }) {
  const L = useLedger();
  const data = L.data!;
  const init = state.mode === 'edit' ? state.budget : null;
  const [major, setMajor] = useState(init?.major ?? data.categories[0]?.major ?? '');
  const [minor, setMinor] = useState(init?.minor ?? '');
  const [amount, setAmount] = useState(init ? String(init.amount) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const minors = data.categories.find((c) => c.major === major)?.minors ?? [];

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
      onClose();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      if (init && (init.major !== major || init.minor !== minor)) await L.changeSettings({ op: 'remove', kind: 'budget', major: init.major, minor: init.minor });
      await L.changeSettings({ op: 'add', kind: 'budget', major, minor, amount: Number(amount || 0) });
    });

  return (
    <View style={{ gap: 16 }}>
      {state.mode === 'add' && (
        <>
          <View style={{ gap: 8 }}>
            <Txt v="label" weight="600" color={colors.text2}>
              대분류
            </Txt>
            <Chips
              items={data.categories.map((c) => c.major)}
              value={major}
              onChange={(m) => {
                setMajor(m);
                setMinor('');
              }}
            />
          </View>
          {minors.length > 0 && (
            <View style={{ gap: 8 }}>
              <Txt v="label" weight="600" color={colors.text2}>
                소분류 (선택)
              </Txt>
              <Chips items={['전체', ...minors]} value={minor || '전체'} onChange={(m) => setMinor(m === '전체' ? '' : m)} />
            </View>
          )}
        </>
      )}
      <Field label="한 달 예산" money value={amount} onChangeText={setAmount} placeholder="0" autoFocus={state.mode === 'edit'} />
      {!!error && (
        <Txt v="label" color={colors.red}>
          {error}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {state.mode === 'edit' && (
          <Button
            title="예산 빼기"
            kind="danger"
            onPress={() => run(() => L.changeSettings({ op: 'remove', kind: 'budget', major: init!.major, minor: init!.minor }))}
            style={{ flex: 1 }}
          />
        )}
        <Button title="저장" onPress={save} loading={busy} disabled={!Number(amount)} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

export default function BudgetScreen() {
  const L = useLedger();
  const data = L.data;
  const [edit, setEdit] = useState<EditState>(null);
  const [creating, setCreating] = useState(false);
  const [rebase, setRebase] = useState(false);
  if (!data) return null;

  const st = budgetStatus(data, L.month);
  const hasBudget = (data.budgets ?? []).length > 0;
  const suggestions = suggestBudgets(data);
  const variable = st.lines.filter((l) => !l.fixed);
  const fixed = st.lines.filter((l) => l.fixed);
  const varLeft = variable.reduce((s, l) => s + Math.max(0, l.budget.amount - l.used), 0);
  const ratio = st.total ? st.used / st.total : 0;

  const createAll = async () => {
    setCreating(true);
    try {
      await L.changeSettings({ op: 'replace', kind: 'budget', items: suggestions });
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="예산" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={{ paddingHorizontal: 4 }}>
          <MonthSwitcher suffix=" 예산" />
        </View>

        {!data.managed ? (
          <View style={styles.card}>
            <Txt v="body" color={colors.text2}>
              예산은 시트의 &apos;앱설정&apos; 탭에 저장돼요. 전체 → 설정 → 시트 코드에서 자동 업데이트판으로 바꾸면 쓸 수 있어요.
            </Txt>
          </View>
        ) : !hasBudget ? (
          <View style={styles.card}>
            <Txt v="heading">아직 예산이 없어요</Txt>
            <Txt v="label" color={colors.text2} style={{ marginTop: 6 }}>
              지난 3달 동안 쓴 돈의 평균으로 예산을 제안해 드려요. 만든 뒤에 하나씩 고칠 수 있어요.
            </Txt>
            <View style={{ marginTop: 14, gap: 10 }}>
              {suggestions.map((b) => (
                <View key={b.major} style={styles.suggest}>
                  <CategoryIcon major={b.major} size={32} />
                  <Txt v="body" weight="600" style={{ flex: 1 }}>
                    {b.major}
                  </Txt>
                  <Txt v="body" weight="700" num>
                    {formatWon(b.amount)}
                  </Txt>
                </View>
              ))}
              {suggestions.length === 0 && (
                <Txt v="label" color={colors.text3}>
                  지난달 기록이 없어서 제안할 수 없어요. 직접 추가해 주세요.
                </Txt>
              )}
            </View>
            <Txt v="label" color={colors.text3} style={{ marginTop: 12 }}>
              합계 {formatWon(suggestions.reduce((s, b) => s + b.amount, 0))} · 가끔 쓰는 분류(세금·선물 등)는 빠져 있어요
            </Txt>
            {suggestions.length > 0 && <Button title="이대로 예산 만들기" onPress={createAll} loading={creating} style={{ marginTop: 16 }} />}
            <Button title="직접 하나씩 추가" kind="ghost" size="md" onPress={() => setEdit({ mode: 'add' })} style={{ marginTop: 4 }} />
          </View>
        ) : (
          <>
            <View style={styles.card}>
              <Txt v="label" color={colors.text2}>
                {L.month?.month}월 예산 중
              </Txt>
              <Txt v="display" num style={{ marginTop: 4 }}>
                {Math.round(ratio * 100)}%{' '}
                <Txt v="heading" color={colors.text3}>
                  썼어요
                </Txt>
              </Txt>
              <View style={[styles.track, { height: 12, borderRadius: 6, marginTop: 14 }]}>
                <View style={[styles.fill, { height: 12, borderRadius: 6, width: `${Math.min(1, ratio) * 100}%`, backgroundColor: ratio > 1 ? colors.red : colors.primary }]} />
                {st.dayRatio !== null && <View style={[styles.today, { left: `${st.dayRatio * 100}%`, height: 18, top: -3 }]} />}
              </View>
              <View style={[styles.between, { marginTop: 10 }]}>
                <Txt v="label" color={colors.text3} num>
                  {formatWon(st.used)} / {formatWon(st.total)}
                </Txt>
                <Txt v="label" weight="700" color={st.total - st.used < 0 ? colors.red : colors.text} num>
                  {st.total - st.used < 0 ? `${shortWon(st.used - st.total)} 초과` : `${shortWon(st.total - st.used)} 남음`}
                </Txt>
              </View>
              {st.daysLeft !== null && variable.length > 0 && (
                <View style={styles.daily}>
                  <Txt v="label" color={colors.primary}>
                    남은 {st.daysLeft}일 동안 생활비 등은{' '}
                    <Txt v="label" weight="700" color={colors.primary}>
                      하루 {formatWon(Math.floor(varLeft / st.daysLeft / 100) * 100)}
                    </Txt>
                    씩 쓸 수 있어요
                  </Txt>
                </View>
              )}
            </View>

            {variable.length > 0 && (
              <View style={styles.card}>
                <Txt v="subhead" weight="700">
                  변동비
                </Txt>
                <Txt v="caption" color={colors.text3} style={{ marginBottom: 6 }}>
                  {st.dayRatio !== null ? '막대 위 세로선 = 오늘까지 지난 날짜' : '매일 조금씩 쓰는 돈'}
                </Txt>
                {variable.map((l) => (
                  <View key={l.budget.major + l.budget.minor}>
                    <LineRow l={l} dayRatio={st.dayRatio} onPress={() => setEdit({ mode: 'edit', budget: l.budget })} />
                    {l.children.map((c) => (
                      <LineRow key={c.budget.minor} l={c} dayRatio={st.dayRatio} child onPress={() => setEdit({ mode: 'edit', budget: c.budget })} />
                    ))}
                  </View>
                ))}
              </View>
            )}

            {fixed.length > 0 && (
              <View style={styles.card}>
                <Txt v="subhead" weight="700">
                  고정비
                </Txt>
                <Txt v="caption" color={colors.text3} style={{ marginBottom: 6 }}>
                  대출·보험처럼 매달 정해진 날 나가는 돈
                </Txt>
                {fixed.map((l) => (
                  <View key={l.budget.major + l.budget.minor}>
                    <LineRow l={l} dayRatio={null} onPress={() => setEdit({ mode: 'edit', budget: l.budget })} />
                    {l.children.map((c) => (
                      <LineRow key={c.budget.minor} l={c} dayRatio={null} child onPress={() => setEdit({ mode: 'edit', budget: c.budget })} />
                    ))}
                  </View>
                ))}
              </View>
            )}

            {st.unbudgeted.length > 0 && (
              <View style={styles.card}>
                <Txt v="subhead" weight="700">
                  예산 없는 지출
                </Txt>
                <View style={{ marginTop: 8, gap: 10 }}>
                  {st.unbudgeted.map((u) => (
                    <View key={u.major} style={styles.suggest}>
                      <CategoryIcon major={u.major} size={32} />
                      <Txt v="body" style={{ flex: 1 }}>
                        {u.major}
                      </Txt>
                      <Txt v="body" weight="700" num>
                        {formatWon(u.used)}
                      </Txt>
                    </View>
                  ))}
                </View>
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button title="예산 추가" kind="secondary" onPress={() => setEdit({ mode: 'add' })} style={{ flex: 1 }} />
              <Button title="최근 3달로 다시 맞추기" kind="secondary" onPress={() => setRebase(true)} style={{ flex: 1.4 }} />
            </View>
          </>
        )}
      </ScrollView>

      <Sheet visible={rebase} onClose={() => setRebase(false)} title="최근 3달 평균으로 다시 맞출까요?">
        {rebase && <RebaseBody onClose={() => setRebase(false)} />}
      </Sheet>

      <Sheet
        visible={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.mode === 'edit' ? `${edit.budget.major}${edit.budget.minor ? ` › ${edit.budget.minor}` : ''} 예산` : '예산 추가'}
      >
        {edit && <EditBody key={edit.mode === 'edit' ? edit.budget.major + edit.budget.minor : 'add'} state={edit} onClose={() => setEdit(null)} />}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.fill, overflow: 'visible', position: 'relative' },
  fill: { height: 8, borderRadius: 4 },
  today: { position: 'absolute', top: -3, width: 2, height: 14, backgroundColor: colors.text, borderRadius: 1, marginLeft: -1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 12 },
  child: { paddingLeft: 52, paddingVertical: 8 },
  suggest: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rebaseRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.text4, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  groupLabel: { marginTop: 14, marginBottom: 2 },
  daily: { marginTop: 14, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12 },
});

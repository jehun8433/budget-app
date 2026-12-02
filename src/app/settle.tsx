import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Sheet from '../ui/Sheet';
import InputSheet from '../ui/InputSheet';
import ConfirmSheet from '../components/ConfirmSheet';
import { useLedger } from '../state/ledger';
import { isSettleTransfer, settle, settleReady, type Settlement } from '../settlement';
import { formatWon, shortDate, toDateString } from '../utils';
import { colors, radius } from '../theme';

function Line({ label, value, sign, sub, bold }: { label: string; value: number; sign: '+' | '−' | ''; sub?: string; bold?: boolean }) {
  return (
    <View style={styles.line}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v={bold ? 'body' : 'label'} weight={bold ? '700' : '500'} color={bold ? colors.text : colors.text2} numberOfLines={1}>
          {label}
        </Txt>
        {!!sub && (
          <Txt v="caption" color={colors.text3} numberOfLines={1}>
            {sub}
          </Txt>
        )}
      </View>
      <Txt v={bold ? 'body' : 'label'} weight={bold ? '700' : '600'} color={sign === '+' ? colors.green : colors.text} num>
        {sign}
        {formatWon(value)}
      </Txt>
    </View>
  );
}

function PersonCard({ s, onRecord, onEdit }: { s: Settlement; onRecord: () => void; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const send = s.amount >= 0;
  return (
    <View style={styles.card}>
      <View style={styles.between}>
        <Txt v="heading">{s.person}</Txt>
        <Txt v="caption" color={colors.text3}>
          급여 기간 {shortDate(s.from)} ~ {shortDate(s.to)}
        </Txt>
      </View>

      <View style={{ marginTop: 12, gap: 2 }}>
        <Txt v="caption" weight="700" color={colors.text3} style={styles.groupLabel}>
          받은 급여
        </Txt>
        {s.incomes.length === 0 && (
          <Txt v="label" color={colors.orange}>
            아직 이 기간에 기록된 급여가 없어요
          </Txt>
        )}
        {s.incomes.map((r) => (
          <Line key={r.row} label={r.memo || r.major} sub={shortDate(r.date)} value={r.amount ?? 0} sign="+" />
        ))}

        <Txt v="caption" weight="700" color={colors.text3} style={styles.groupLabel}>
          {s.month}월에 본인 카드로 결제한 지출
        </Txt>
        <Pressy onPress={() => setOpen((v) => !v)} scale={0.99}>
          <Line label={`${s.spends.length}건 ${open ? '접기' : '펼치기'}`} value={s.spendSum} sign="−" />
        </Pressy>
        {open &&
          s.spends.map((r) => <Line key={r.row} label={`· ${r.memo || r.minor}`} sub={`${r.major} › ${r.minor}`} value={r.amount ?? 0} sign="" />)}

        <View style={[styles.between, { marginTop: 14 }]}>
          <Txt v="caption" weight="700" color={colors.text3}>
            고정 차감 (용돈·저축){s.deductionSource.kind === 'plan' ? ` · ${s.deductionSource.sheet} [예상지출]` : ''}
          </Txt>
          <Pressy onPress={onEdit} hitSlop={8}>
            <Txt v="caption" weight="700" color={colors.primary}>
              편집
            </Txt>
          </Pressy>
        </View>
        {s.deductions.length === 0 && (
          <Txt v="label" color={colors.text3}>
            없음
          </Txt>
        )}
        {s.deductions.map((d) => (
          <Line key={d.item} label={d.item} value={d.amount} sign="−" />
        ))}
      </View>

      <View style={[styles.result, { backgroundColor: send ? colors.primarySoft : colors.orangeSoft }]}>
        <Txt v="label" weight="600" color={send ? colors.primary : colors.orange}>
          {send ? '토스 모임통장으로 보낼 돈' : '토스 모임통장에서 받을 돈'}
        </Txt>
        <Txt v="title" num color={send ? colors.primary : colors.orange}>
          {formatWon(Math.abs(s.amount))}
        </Txt>
      </View>

      {s.transfers.length > 0 && (
        <View style={{ marginTop: 12, gap: 6 }}>
          <Txt v="caption" weight="700" color={colors.text3}>
            {(s.month % 12) + 1}월 이체 기록 {s.settled.length ? '· 정산 완료 ✓' : ''}
          </Txt>
          {s.transfers.map((t) => (
            <View key={t.row} style={styles.transfer}>
              <Ionicons
                name={isSettleTransfer(t, s.month) ? 'checkmark-circle' : 'ellipse-outline'}
                size={18}
                color={isSettleTransfer(t, s.month) ? colors.green : colors.text4}
              />
              <Txt v="label" color={colors.text2} style={{ flex: 1 }} numberOfLines={1}>
                {shortDate(t.date)} {t.note || '이체'}
              </Txt>
              <Txt v="label" weight="700" num>
                {formatWon(t.amount ?? 0)}
              </Txt>
            </View>
          ))}
        </View>
      )}
      <Button title="이체했어요 · 기록하기" size="md" kind={s.settled.length ? 'secondary' : 'primary'} onPress={onRecord} style={{ marginTop: 14 }} />
    </View>
  );
}

export default function Settle() {
  const L = useLedger();
  const data = L.data;
  // 기본: 급여 기간이 끝났거나 진행 중인 가장 최근 달
  const months = data?.months ?? [];
  const firstReady = Math.max(0, months.findIndex((m) => settleReady(m.year, m.month) !== 'future'));
  const [idx, setIdx] = useState(firstReady);
  const [pick, setPick] = useState(false);
  const [record, setRecord] = useState<Settlement | null>(null);
  const [editFor, setEditFor] = useState<string | null>(null);
  const [planFor, setPlanFor] = useState<Settlement | null>(null);
  const [addFor, setAddFor] = useState<string | null>(null);
  const [removeItem, setRemoveItem] = useState<{ person: string; item: string } | null>(null);

  if (!data) return null;
  const m = months[idx];
  const people = data.payers;
  const results = m ? people.map((p) => settle(data, m.year, m.month, p)) : [];
  const state = m ? settleReady(m.year, m.month) : 'future';

  return (
    <SafeAreaView style={styles.page} edges={['top']}>
      <TopBar title="월말 정산" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressy onPress={() => setPick(true)} style={styles.monthBtn} scale={0.98}>
          <Txt v="title">{m ? `${m.month}월 지출 정산` : '정산할 달이 없어요'}</Txt>
          <Ionicons name="chevron-down" size={20} color={colors.text3} />
        </Pressy>
        <Txt v="label" color={colors.text3} style={{ paddingHorizontal: 4, marginTop: -4 }}>
          {state === 'open' ? '아직 급여 기간이 끝나지 않아서 금액이 바뀔 수 있어요' : '받은 급여 − 내가 결제한 공동지출 − 용돈·저축 = 토스로 보낼 돈'}
        </Txt>
        {!data.income && (
          <View style={styles.card}>
            <Txt v="body" color={colors.orange}>
              시트에서 수입 표를 찾지 못해서 급여를 0원으로 계산하고 있어요.
            </Txt>
          </View>
        )}
        {results.map((s) => (
          <PersonCard key={s.person} s={s} onRecord={() => setRecord(s)} onEdit={() => (s.deductionSource.kind === 'plan' ? setPlanFor(s) : setEditFor(s.person))} />
        ))}
        <Txt v="caption" color={colors.text4} align="center">
          기준: {m ? `${m.month}월 16일 ~ ${(m.month % 12) + 1}월 15일` : ''}에 받은 &apos;급여&apos; 수입 · 결제자가 본인 이름인 지출 (공용 &apos;-&apos;는 빼고)
        </Txt>
      </ScrollView>

      <Sheet visible={pick} onClose={() => setPick(false)} title="어느 달 지출을 정산할까요?">
        {months.map((mm, i) => (
          <Pressy
            key={`${mm.year}-${mm.month}`}
            onPress={() => {
              setIdx(i);
              setPick(false);
            }}
            style={[styles.pickRow, i === idx && { backgroundColor: colors.primarySoft }]}
            scale={0.99}
          >
            <Txt v="body" weight={i === idx ? '700' : '500'} color={i === idx ? colors.primary : colors.text}>
              {mm.year}년 {mm.month}월
            </Txt>
            <Txt v="label" color={colors.text3}>
              {settleReady(mm.year, mm.month) === 'done' ? '정산 가능' : settleReady(mm.year, mm.month) === 'open' ? '진행 중' : '아직'}
            </Txt>
          </Pressy>
        ))}
      </Sheet>

      <InputSheet
        visible={!!record}
        title={record ? `${record.person} 이체 기록` : ''}
        desc={record ? `시트의 토스 모임통장 이체 표에 한 줄 추가해요. 토스에서 받은 돈이면 앞에 -를 붙여 주세요.` : ''}
        fields={
          record
            ? [
                { key: 'amount', label: '이체 금액', value: String(record.amount) },
                { key: 'note', label: '비고', value: `${record.month}월 정산 (급여−공동지출−용돈·저축)` },
              ]
            : []
        }
        submitLabel="기록하기"
        onClose={() => setRecord(null)}
        onSubmit={async (v) => {
          const amount = Number(String(v.amount).replace(/[^0-9-]/g, ''));
          if (!Number.isFinite(amount) || !v.amount) throw new Error('금액을 숫자로 적어 주세요');
          const today = new Date();
          await L.addRecord(
            'transfer',
            { month: today.getMonth() + 1, who: record!.person, amount, date: toDateString(today), note: v.note },
            `${record!.person} 이체 ${formatWon(amount)}을 기록했어요`,
          );
        }}
      />

      <Sheet visible={!!planFor} onClose={() => setPlanFor(null)} title={`${planFor?.person ?? ''} 용돈·저축 (${planFor?.year ?? ''}년)`}>
        <Txt v="label" color={colors.text3} style={{ marginBottom: 10 }}>
          {planFor?.deductionSource.kind === 'plan' ? `'${planFor.deductionSource.sheet}' 탭의 [예상지출] 표에서 읽어 와요.` : ''} 바꾸려면 시트의 그
          표를 고쳐 주세요. 해마다 그 해 탭의 표를 따라가요.
        </Txt>
        {(planFor?.deductions ?? []).map((d) => (
          <View key={d.item} style={styles.dedRow}>
            <Txt v="body" style={{ flex: 1 }}>
              {d.item}
            </Txt>
            <Txt v="body" weight="700" num>
              {formatWon(d.amount)}
            </Txt>
          </View>
        ))}
        <Button title="알겠어요" kind="secondary" size="md" onPress={() => setPlanFor(null)} style={{ marginTop: 12 }} />
      </Sheet>

      <Sheet visible={!!editFor} onClose={() => setEditFor(null)} title={`${editFor ?? ''} 고정 차감 항목`}>
        <Txt v="label" color={colors.text3} style={{ marginBottom: 10 }}>
          매달 급여에서 먼저 빼는 용돈·저축이에요. 시트의 &apos;앱설정&apos; 탭에 저장돼요.
        </Txt>
        {(data.deductions ?? [])
          .filter((d) => d.person === editFor)
          .map((d) => (
            <View key={d.item} style={styles.dedRow}>
              <Txt v="body" style={{ flex: 1 }}>
                {d.item}
              </Txt>
              <Txt v="body" weight="700" num>
                {formatWon(d.amount)}
              </Txt>
              <Pressy hitSlop={8} onPress={() => setRemoveItem({ person: editFor!, item: d.item })}>
                <Ionicons name="remove-circle-outline" size={22} color={colors.text4} />
              </Pressy>
            </View>
          ))}
        <Button
          title="항목 추가"
          kind="secondary"
          size="md"
          onPress={() => {
            setAddFor(editFor);
            setEditFor(null);
          }}
          style={{ marginTop: 12 }}
        />
      </Sheet>

      <InputSheet
        visible={!!addFor}
        title={`${addFor ?? ''} 차감 항목 추가`}
        fields={[
          { key: 'name', label: '항목', placeholder: '예: 용돈, 적금(청년도약)' },
          { key: 'amount', label: '금액', placeholder: '예: 400000' },
        ]}
        onClose={() => setAddFor(null)}
        onSubmit={async (v) => {
          await L.changeSettings({ op: 'add', kind: 'deduction', person: addFor!, name: v.name, amount: Number(v.amount.replace(/[^0-9]/g, '')) });
        }}
      />

      <ConfirmSheet
        visible={!!removeItem}
        title={removeItem ? `'${removeItem.item}'을(를) 뺄까요?` : ''}
        desc="정산 계산에서 이 항목이 빠져요."
        confirmLabel="빼기"
        danger
        onClose={() => setRemoveItem(null)}
        onConfirm={async () => {
          await L.changeSettings({ op: 'remove', kind: 'deduction', person: removeItem!.person, name: removeItem!.item });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  monthBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, alignSelf: 'flex-start' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupLabel: { marginTop: 14, marginBottom: 2 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  result: { marginTop: 16, borderRadius: radius.md, padding: 16, gap: 2 },
  transfer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pickRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 12, borderRadius: 12 },
  dedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});

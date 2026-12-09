import { useMemo, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Txt from '../ui/Txt';
import Pressy from '../ui/Pressy';
import Button from '../ui/Button';
import Chips from '../ui/Chips';
import Keypad, { QuickAdd } from '../ui/Keypad';
import CategoryIcon from '../ui/CategoryIcon';
import CalendarSheet from '../ui/CalendarSheet';
import Sheet from '../ui/Sheet';
import DeductSheet from './DeductSheet';
import { ReceiptCard, ReceiptFail, ReceiptReading } from './ReceiptResult';
import { LedgerError } from '../api';
import { ocrHints, pickReceiptImage, storeCategory } from '../receipt';
import { itemsWorthy } from '../items';
import { walletForMethod, type Wallet } from '../wallet';
import { useLedger } from '../state/ledger';
import type { BatchOp, LedgerData, OcrResponse, SheetRow } from '../types';
import { formatDayLabel, formatWon, tag, toDateString } from '../utils';
import { colors, font, radius } from '../theme';

/** 결제자·소분류로 최근에 쓴 결제수단 찾기 */
export function guessMethod(data: LedgerData, payer: string, minor: string): string {
  const rows = data.months.flatMap((m) => m.rows);
  const pick = (f: (r: SheetRow) => boolean) => rows.find((r) => r.method && r.method !== '-' && f(r))?.method;
  return (
    pick((r) => r.amount !== null && r.payer === payer && r.minor === minor) ||
    pick((r) => r.payer === payer && r.minor === minor) ||
    pick((r) => r.amount !== null && r.payer === payer) ||
    pick((r) => r.payer === payer) ||
    data.methods[0] ||
    ''
  );
}

/** 151200 → "15만 1,200원" */
function koreanAmount(n: number): string {
  if (!n) return '';
  const eok = Math.floor(n / 100000000);
  const man = Math.floor((n % 100000000) / 10000);
  const rest = n % 10000;
  return [eok ? `${eok}억` : '', man ? `${man.toLocaleString('ko-KR')}만` : '', rest ? rest.toLocaleString('ko-KR') : ''].filter(Boolean).join(' ') + '원';
}

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

function TopBar({ title, onBack }: { title?: string; onBack?: () => void }) {
  return (
    <View style={styles.topBar}>
      <Pressy onPress={onBack ?? close} hitSlop={10} style={styles.topBtn}>
        <Ionicons name={onBack ? 'chevron-back' : 'close'} size={26} color={colors.text} />
      </Pressy>
      <Txt v="subhead" weight="700">
        {title}
      </Txt>
      <View style={styles.topBtn} />
    </View>
  );
}

const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {};

export default function EntryEditor({ row, switcher, presetMethod, onCancel }: { row: SheetRow | null; switcher?: ReactNode; presetMethod?: string; onCancel?: () => void }) {
  const L = useLedger();
  const data = L.data!;
  const me = L.config.me;
  const mode: 'new' | 'fill' | 'edit' = !row ? 'new' : row.amount === null ? 'fill' : 'edit';

  const [init] = useState(() => {
    const today = toDateString(new Date());
    if (row) {
      const p = row.payer && row.payer !== '-' ? row.payer : me || data.payers[0] || '';
      return {
        date: row.date || today,
        major: row.major,
        minor: row.minor,
        amount: row.amount ?? 0,
        memo: row.amount === null ? '' : row.memo,
        payer: row.payer === '-' ? '-' : p,
        method: row.method || guessMethod(data, p, row.minor),
      };
    }
    // 새 입력: 가장 최근에 쓴 분류로 시작
    const recent = data.months[0]?.rows.find((r) => r.amount !== null);
    const c = data.categories[0];
    const major = recent?.major ?? c?.major ?? '';
    const minor = recent?.minor ?? c?.minors[0] ?? '';
    if (presetMethod) {
      // 지갑에서 '사용 기록'으로 들어온 경우: 결제수단 고정, 결제자는 지난번 그 수단을 쓴 사람(공용이면 '-')
      const last = data.months.flatMap((b) => b.rows).find((r) => r.method === presetMethod && r.amount !== null);
      return { date: today, major: last?.major ?? major, minor: last?.minor ?? minor, amount: 0, memo: '', payer: last?.payer ?? me ?? '', method: presetMethod };
    }
    const p = me || data.payers[0] || '';
    return { date: today, major, minor, amount: 0, memo: '', payer: p, method: guessMethod(data, p, minor) };
  });

  const [step, setStep] = useState<'amount' | 'detail'>(mode === 'edit' ? 'detail' : 'amount');
  const [amount, setAmount] = useState(init.amount);
  const [date, setDate] = useState(init.date);
  const [major, setMajor] = useState(init.major);
  const [minor, setMinorState] = useState(init.minor);
  const [memo, setMemo] = useState(init.memo);
  const [payer, setPayerState] = useState(init.payer);
  const [method, setMethod] = useState(init.method);
  const [methodTouched, setMethodTouched] = useState(false);
  const [payerTouched, setPayerTouched] = useState(false);
  const [calOpen, setCalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deductFor, setDeductFor] = useState<Wallet | null>(null);
  const [methodTouchedInit] = useState(!!presetMethod);
  const [ocr, setOcr] = useState<OcrResponse | null>(null);
  const [receiptImage, setReceiptImage] = useState<string | null>(null); // 저장 뒤 품목 읽기에 다시 씀
  const [reading, setReading] = useState(false);
  const [ocrFail, setOcrFail] = useState<OcrResponse | null>(null);

  const suggest = (p: string, m: string) => {
    if (mode === 'new' && !methodTouched && !methodTouchedInit) setMethod(guessMethod(data, p, m));
  };
  const setPayer = (p: string) => {
    setPayerState(p);
    suggest(p, minor);
  };
  const setMinor = (m: string) => {
    setMinorState(m);
    suggest(payer, m);
  };
  const pickMajor = (m: string) => {
    setMajor(m);
    setMinor(data.categories.find((c) => c.major === m)?.minors[0] ?? '');
  };
  const minors = data.categories.find((c) => c.major === major)?.minors ?? [];

  // 시트 '내용' 칸에 들어갈 글자
  const sheetMemo = useMemo(() => {
    if (mode === 'edit') return memo;
    const piece = `${memo.trim() || minor}(${amount ? tag(amount) : '…'})`;
    if (mode === 'fill') return memo.trim() ? piece : row?.memo || piece;
    return piece;
  }, [mode, memo, minor, amount, row]);

  const hint = useMemo(() => {
    if (mode !== 'new') return '';
    const [y, m] = date.split('-').map(Number);
    const blk = data.months.find((b) => b.year === y && b.month === m);
    if (!blk) {
      const top = data.months[0];
      if (top && y * 12 + m > top.year * 12 + top.month) return `${m}월 줄을 지난달 항목으로 새로 만들고 넣을게요`;
      return `시트에 ${m}월 줄이 없어서 넣을 수 없어요`;
    }
    const same = blk.rows.filter((r) => r.major === major && r.minor === minor);
    if (same.find((r) => r.amount === null && (!r.payer || r.payer === '-' || r.payer === payer))) return `비어 있는 '${minor}' 칸을 채울게요`;
    const merge = [...same].reverse().find((r) => r.amount !== null && r.payer === payer && r.method === method);
    if (merge) return `'${merge.memo}' 줄에 합칠게요`;
    return `'${minor}' 아래에 새 줄로 넣을게요`;
  }, [mode, date, data, major, minor, payer, method]);

  // 새로 쓰거나 빈칸을 채울 때 지역화폐로 결제했으면 지갑 잔액에서도 뺄지 먼저 물어봄
  const save = async () => {
    setError('');
    if (mode !== 'edit' && !amount) return setError('금액을 입력해 주세요');
    if (!major || !minor) return setError('분류를 골라 주세요');
    const w = mode !== 'edit' ? walletForMethod(data, method) : null;
    if (w) return setDeductFor(w);
    await saveNow();
  };

  const saveWithDeduct = async (col: number | null) => {
    if (!deductFor || col === null) return saveNow(true);
    const first: BatchOp =
      mode === 'new'
        ? { action: 'add', entry: { date, major, minor, memo: memo.trim(), amount, payer, method } }
        : { action: 'update', row: row!.row, sheet: row!.sheet, expect: { major: row!.major, minor: row!.minor, memo: row!.memo }, fields: { memo: sheetMemo, amount, date, payer, method } };
    const ops: BatchOp[] = [first, { action: 'asset.adjust', row: deductFor.item.row, col, delta: -amount, name: deductFor.item.name }];
    const msg = `${minor} 기록 · ${deductFor.label} 잔액에서 ${formatWon(amount)} 뺐어요`;
    if (mode === 'new') {
      // 새 내역은 기다리지 않고 닫기 (뒤에서 저장, 실패하면 홈에서 다시 시도)
      L.saveLater({ label: memo.trim() || minor, ops, msg, ask: askItems() });
      return close();
    }
    await L.batch(ops, msg);
    close();
  };

  // 장보기처럼 품목이 있을 만한 분류만 저장 뒤 '품목도 기록할까요?'
  const askItems = () => (itemsWorthy(major, minor) ? { entry: { date, major, minor, memo: memo.trim(), amount, payer, method }, image: receiptImage ?? undefined } : undefined);

  const saveNow = async (rethrow = false) => {
    if (mode === 'new') {
      L.saveLater({ label: memo.trim() || minor, entry: { date, major, minor, memo: memo.trim(), amount, payer, method }, ask: askItems() });
      return close();
    }
    setSaving(true);
    try {
      if (mode === 'fill') await L.update(row!, { memo: sheetMemo, amount, date, payer, method });
      else await L.update(row!, { major, minor, memo: memo.trim(), amount: amount || null, date: amount ? date : '', payer, method });
      close();
    } catch (e: any) {
      setError(e?.message || '저장하지 못했어요');
      setSaving(false);
      if (rethrow) throw e;
    }
  };

  const act = async (fn: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await fn();
      close();
    } catch (e: any) {
      setError(e?.message || '처리하지 못했어요');
      setSaving(false);
    }
  };

  // 영수증·결제 알림 사진 → AI가 읽기 → 칸 채우고 상세 화면으로
  const readReceipt = async () => {
    setError('');
    const image = await pickReceiptImage();
    if (!image || !L.backend) return;
    setReading(true);
    try {
      const res = await L.backend.ocrReceipt(image, ocrHints(data));
      // 같은 가게를 예전에 적은 분류가 있으면 그걸로 (AI 판단보다 우리 집 습관 우선)
      const past = res.merged.store ? storeCategory(data, res.merged.store) : null;
      if (past && data.categories.some((c) => c.major === past.major && c.minors.includes(past.minor))) {
        res.merged = { ...res.merged, major: past.major, minor: past.minor, fromHistory: true };
      }
      const m = res.merged;
      if (!res.results.some((r) => r.ok)) {
        setOcrFail(res);
        return;
      }
      if (m.total) setAmount(m.total);
      if (m.date) setDate(m.date);
      if (m.major && m.minor) {
        setMajor(m.major);
        setMinorState(m.minor);
      }
      if (m.store) setMemo(m.store);
      // 알림에 적힌 이름 → 결제자 (예: '○○○ 님, 현대카드 승인')
      const who = m.payer && data.payers.includes(m.payer) ? m.payer : payer;
      if (who !== payer) {
        setPayerState(who);
        setPayerTouched(true);
      }
      if (m.method) {
        setMethod(m.method);
        setMethodTouched(true);
      } else if (m.minor) setMethod(guessMethod(data, who, m.minor));
      setOcr(res);
      setReceiptImage(image);
      setStep('detail');
    } catch (e: any) {
      if (e instanceof LedgerError && e.code === 'OCR_NO_KEY') router.push('/ocr');
      else if (e instanceof LedgerError && e.code === 'OUTDATED') setError('시트 코드가 아직 새 버전이 아니에요. 10분쯤 뒤에 다시 해 주세요.');
      else setError(e?.message || '영수증을 읽지 못했어요');
    } finally {
      setReading(false);
    }
  };

  // ───────── 1단계: 금액 ─────────
  if (step === 'amount') {
    return (
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <TopBar onBack={mode === 'edit' ? () => setStep('detail') : undefined} />
        <View style={styles.amountTop}>
          {switcher ? <View style={{ marginBottom: 18 }}>{switcher}</View> : null}
          {mode === 'fill' ? (
            <View style={styles.fillHead}>
              <CategoryIcon major={row!.major} size={36} />
              <View style={{ flex: 1 }}>
                <Txt v="label" color={colors.text3}>
                  {row!.major} › {row!.minor}
                </Txt>
                <Txt v="body" weight="600" numberOfLines={1}>
                  {row!.memo || row!.minor}
                </Txt>
              </View>
            </View>
          ) : null}
          <Txt v="title" color={colors.text2}>
            {mode === 'fill' ? '얼마가 나갔나요?' : '얼마를 썼나요?'}
          </Txt>
          <Txt style={styles.bigAmount} color={amount ? colors.text : colors.text4} num numberOfLines={1} adjustsFontSizeToFit>
            {amount ? amount.toLocaleString('ko-KR') : '0'}
            <Txt style={[styles.bigAmount, { fontWeight: '600' }]} color={amount ? colors.text : colors.text4}>
              원
            </Txt>
          </Txt>
          <Txt v="label" color={colors.text3} style={{ minHeight: 20 }}>
            {koreanAmount(amount)}
          </Txt>
          {mode === 'new' && Platform.OS === 'web' && (
            <Pressy onPress={readReceipt} style={styles.receiptBtn} scale={0.97} haptic>
              <Ionicons name="camera-outline" size={18} color={colors.primary} />
              <Txt v="label" weight="700" color={colors.primary}>
                영수증·결제 알림 사진으로 입력
              </Txt>
            </Pressy>
          )}
          {!!error && (
            <Txt v="label" color={colors.red} style={{ marginTop: 8 }}>
              {error}
            </Txt>
          )}
        </View>
        <ReceiptReading visible={reading} />
        <ReceiptFail
          ocr={ocrFail}
          onClose={() => setOcrFail(null)}
          onSettings={() => {
            setOcrFail(null);
            router.push('/ocr');
          }}
        />
        <View style={styles.padArea}>
          <QuickAdd value={amount} onChange={setAmount} />
          <Keypad value={amount} onChange={setAmount} />
          <Button title={mode === 'edit' ? '확인' : '다음'} onPress={() => setStep('detail')} disabled={!amount} style={{ marginTop: 8 }} />
        </View>
      </SafeAreaView>
    );
  }

  // ───────── 2단계: 상세 ─────────
  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title={mode === 'edit' ? '내역 수정' : undefined} onBack={mode === 'edit' ? onCancel : () => setStep('amount')} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.detail} keyboardShouldPersistTaps="handled">
          <Pressy onPress={() => setStep('amount')} style={styles.amountRow} scale={0.98}>
            <Txt v="display" num color={amount ? colors.text : colors.text4}>
              {formatWon(amount)}
            </Txt>
            <Txt v="label" weight="600" color={colors.primary}>
              {amount ? '금액 수정' : '금액 입력'}
            </Txt>
          </Pressy>

          {ocr && (
            <ReceiptCard
              ocr={ocr}
              onPickCategory={(mj, mn) => {
                setMajor(mj);
                setMinor(mn);
              }}
            />
          )}

          {mode === 'fill' ? (
            <View style={styles.fillCard}>
              <CategoryIcon major={row!.major} size={40} />
              <View style={{ flex: 1 }}>
                <Txt v="label" color={colors.text3}>
                  {row!.major} › {row!.minor}
                </Txt>
                <Txt v="body" weight="600">
                  {row!.memo || row!.minor}
                </Txt>
              </View>
            </View>
          ) : (
            <>
              <Txt v="heading" style={styles.sectionTitle}>
                어디에 썼나요?
              </Txt>
              <View style={styles.majorGrid}>
                {data.categories.map((c) => {
                  const on = c.major === major;
                  return (
                    <Pressy key={c.major} haptic onPress={() => pickMajor(c.major)} style={[styles.majorTile, on && styles.majorOn]} scale={0.94}>
                      <CategoryIcon major={c.major} size={38} />
                      <Txt v="caption" weight={on ? '700' : '500'} color={on ? colors.primary : colors.text2} numberOfLines={1}>
                        {c.major}
                      </Txt>
                    </Pressy>
                  );
                })}
              </View>
              {minors.length > 0 && (
                <View style={{ marginTop: 14 }}>
                  <Chips items={minors} value={minor} onChange={setMinor} />
                </View>
              )}
            </>
          )}

          <Txt v="heading" style={styles.sectionTitle}>
            {mode === 'edit' ? '내용' : '메모'}
          </Txt>
          <TextInput
            style={[styles.input, noOutline]}
            value={memo}
            onChangeText={setMemo}
            placeholder={mode === 'fill' && row!.memo ? `비워 두면 '${row!.memo}' 그대로` : '어디서 썼는지 적어 주세요 (예: 피자)'}
            placeholderTextColor={colors.text4}
            maxLength={80}
          />
          {mode !== 'edit' && (
            <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
              시트에는 <Txt v="caption" weight="700" color={colors.text2}>{sheetMemo}</Txt> 로 적혀요
            </Txt>
          )}

          <View style={styles.fields}>
            <Pressy onPress={() => setCalOpen(true)} style={styles.field} pressedStyle={{ backgroundColor: colors.fill }} scale={0.99}>
              <Txt v="body" color={colors.text2}>
                날짜
              </Txt>
              <Txt v="body" weight="600">
                {formatDayLabel(date).replace(/^\d+년 /, '')} ›
              </Txt>
            </Pressy>
            <View style={styles.fieldCol}>
              <Txt v="body" color={colors.text2} style={{ marginBottom: 10 }}>
                결제자
              </Txt>
              <Chips
                items={[...data.payers, '공용']}
                value={payer === '-' ? '공용' : payer}
                onChange={(v) => {
                  setPayerTouched(true);
                  setPayer(v === '공용' ? '-' : v);
                }}
              />
              {payer === '-' && (
                <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
                  상품권·경기화폐처럼 같이 쓰는 돈이에요. 시트에 &apos;-&apos;로 적히고 월말 정산에는 들어가지 않아요.
                </Txt>
              )}
            </View>
            <View style={styles.fieldCol}>
              <Txt v="body" color={colors.text2} style={{ marginBottom: 10 }}>
                결제수단
              </Txt>
              <Chips
                items={data.methods}
                value={method}
                onChange={(m) => {
                  setMethod(m);
                  setMethodTouched(true);
                  // 이 결제수단을 지난번에 '공용(-)'으로 썼으면 결제자도 공용으로 (직접 고른 경우는 그대로)
                  if (mode !== 'edit' && !payerTouched) {
                    const last = data.months.flatMap((b) => b.rows).find((r) => r.method === m && r.amount !== null);
                    if (last?.payer === '-') setPayerState('-');
                    else if (payer === '-') setPayerState(me || data.payers[0] || '');
                  }
                }}
              />
            </View>
          </View>

          {!!hint && (
            <View style={styles.hint}>
              <Ionicons name="document-text-outline" size={16} color={colors.primary} />
              <Txt v="label" weight="600" color={colors.primary} style={{ flex: 1 }}>
                {hint}
              </Txt>
            </View>
          )}

          {mode === 'edit' && (
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
              <Button title="금액만 비우기" kind="secondary" size="md" onPress={() => act(() => L.update(row!, { amount: null }))} style={{ flex: 1 }} />
              <Button title="줄 삭제" kind="danger" size="md" onPress={() => setConfirmDelete(true)} style={{ flex: 1 }} />
            </View>
          )}
        </ScrollView>
        <View style={styles.bottom}>
          {!!error && (
            <Txt v="label" color={colors.red} align="center" style={{ marginBottom: 10 }}>
              {error}
            </Txt>
          )}
          <Button title="저장" onPress={save} loading={saving} />
        </View>
      </KeyboardAvoidingView>

      <CalendarSheet visible={calOpen} value={date} onClose={() => setCalOpen(false)} onPick={setDate} />
      <DeductSheet wallet={deductFor} amount={amount} onClose={() => setDeductFor(null)} onDecide={saveWithDeduct} />
      <Sheet visible={confirmDelete} onClose={() => setConfirmDelete(false)} title="이 줄을 삭제할까요?">
        <Txt v="body" color={colors.text2} style={{ marginBottom: 20 }}>
          {"시트에서 이 줄이 지워지고 아래 줄이 위로 올라와요.\n금액만 지우려면 '금액만 비우기'를 쓰세요."}
        </Txt>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="취소" kind="secondary" onPress={() => setConfirmDelete(false)} style={{ flex: 1 }} />
          <Button
            title="삭제"
            kind="danger"
            onPress={() => {
              setConfirmDelete(false);
              act(() => L.remove(row!));
            }}
            style={{ flex: 1 }}
          />
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  topBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  amountTop: { flex: 1, paddingHorizontal: 24, paddingTop: 8, gap: 6, maxWidth: 560, width: '100%', alignSelf: 'center' },
  fillHead: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.fill, borderRadius: radius.md, padding: 12, marginBottom: 18 },
  bigAmount: { fontSize: 40, lineHeight: 52, fontWeight: '800', letterSpacing: -1 },
  padArea: { paddingHorizontal: 16, paddingBottom: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  detail: { paddingHorizontal: 20, paddingBottom: 32, maxWidth: 560, width: '100%', alignSelf: 'center' },
  amountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  fillCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.fill, borderRadius: radius.md, padding: 14, marginTop: 16 },
  sectionTitle: { marginTop: 28, marginBottom: 12 },
  majorGrid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  majorTile: { width: '25%', alignItems: 'center', gap: 6, paddingVertical: 10, borderRadius: radius.md, borderWidth: 1.5, borderColor: 'transparent' },
  majorOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  input: {
    fontFamily: font,
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    height: 52,
    fontSize: 16,
    color: colors.text,
  },
  fields: { marginTop: 24, gap: 4 },
  field: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14, borderRadius: radius.sm },
  fieldCol: { paddingVertical: 12 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 14 },
  receiptBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 14, backgroundColor: colors.primarySoft, borderRadius: 18, paddingHorizontal: 14, height: 36 },
  bottom: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
});

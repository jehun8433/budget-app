import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import EntryForm, { type FormTarget } from './src/components/EntryForm';
import StatsView from './src/components/StatsView';
import SetupScreen from './src/components/SetupScreen';
import SettingsModal from './src/components/SettingsModal';
import Chips from './src/components/Chips';
import PinScreen from './src/components/PinScreen';
import ScriptGuide from './src/components/ScriptGuide';
import { demoBackend, isPinError, LedgerError, sheetBackend, type Backend, type SaveResponse } from './src/api';
import { loadConfig, saveConfig, takeConnectFromUrl, type Config } from './src/config';
import type { LedgerData, NewEntry, RowFields, SheetRow } from './src/types';
import { formatWon, shortDate } from './src/utils';
import { colors } from './src/theme';

type Tab = 'list' | 'todo' | 'stats';

function Main() {
  const [config, setConfig] = useState<Config | null>(null);
  const [backend, setBackend] = useState<Backend | null>(null);
  const [data, setData] = useState<LedgerData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [blocker, setBlocker] = useState<LedgerError | null>(null); // PIN 필요 / 시트 코드 업데이트 필요
  const [monthIdx, setMonthIdx] = useState(0);
  const [tab, setTab] = useState<Tab>('list');
  const [form, setForm] = useState<FormTarget>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const updateConfig = useCallback(async (c: Config) => {
    setConfig(c);
    await saveConfig(c);
  }, []);

  // 시작: 저장된 설정 + 초대 링크(#connect=...) 확인
  useEffect(() => {
    (async () => {
      let c = await loadConfig();
      const invited = takeConnectFromUrl();
      if (invited) c = { ...c, mode: 'sheet', url: invited };
      // 미리보기 빌드(SEED=1)는 바로 체험 모드로 시작
      if (!c.mode && process.env.EXPO_PUBLIC_SEED === '1') c = { ...c, mode: 'demo', me: c.me || '제훈' };
      await saveConfig(c);
      setConfig(c);
      if (c.mode === 'sheet' && c.url) setBackend(sheetBackend(c.url, c.pin));
      if (c.mode === 'demo') setBackend(demoBackend());
    })();
  }, []);

  const refresh = useCallback(async () => {
    if (!backend) return;
    setLoading(true);
    setLoadError('');
    try {
      setData(await backend.load());
      setBlocker(null);
    } catch (e: any) {
      if (e instanceof LedgerError && (isPinError(e) || e.code === 'PIN_NOT_SET' || e.code === 'OUTDATED')) {
        setBlocker(e);
        setData(null);
      }
      setLoadError(e?.message || '시트를 불러오지 못했어요');
    } finally {
      setLoading(false);
    }
  }, [backend]);

  useEffect(() => {
    setData(null);
    setMonthIdx(0);
    refresh();
  }, [refresh]);

  // 앱으로 돌아올 때마다 새로고침 (상대방이 입력한 내역 반영)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3000);
  };

  const applySave = (res: SaveResponse, label: string) => {
    setData(res.data);
    setForm(null);
    const r = res.result;
    const msg =
      r.action === 'fill'
        ? `빈칸을 채웠어요`
        : r.action === 'merge'
          ? `기존 줄에 합쳤어요`
          : r.action === 'insert'
            ? `새 줄을 추가했어요`
            : r.action === 'delete'
              ? '줄을 삭제했어요'
              : '수정했어요';
    showToast(`${r.newMonth ? '새 달 줄을 만들고 ' : ''}${label} ${msg}${r.action !== 'delete' ? ` (${r.row}행)` : ''}`);
  };

  // 저장 중 PIN이 바뀌었거나 잠기면 PIN 화면으로
  const guard = async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (isPinError(e)) {
        setForm(null);
        setData(null);
        setBlocker(e as LedgerError);
      }
      throw e;
    }
  };

  const onAdd = async (e: NewEntry) => {
    const res = await guard(() => backend!.add(e));
    const [y, m] = e.date.split('-').map(Number);
    const idx = res.data.months.findIndex((b) => b.year === y && b.month === m);
    setMonthIdx(Math.max(0, idx));
    applySave(res, e.minor);
  };
  const expectOf = (r: SheetRow) => ({ major: r.major, minor: r.minor, memo: r.memo });
  const onUpdate = async (r: SheetRow, f: RowFields) => {
    const res = await guard(() => backend!.update(r.row, expectOf(r), f));
    if (r.amount === null && f.amount) res.result = { ...res.result, action: 'fill' };
    applySave(res, r.minor);
  };
  const onDelete = async (r: SheetRow) => applySave(await guard(() => backend!.remove(r.row, expectOf(r))), r.minor);

  const connect = async (url: string, pin: string) => {
    const b = sheetBackend(url, pin);
    await b.load(); // 연결·PIN 확인
    await updateConfig({ ...(config as Config), mode: 'sheet', url, pin });
    setBlocker(null);
    setBackend(b);
    setSetupOpen(false);
  };
  const submitPin = async (pin: string) => {
    const b = sheetBackend(config!.url, pin);
    try {
      const d = await b.load();
      await updateConfig({ ...(config as Config), pin });
      setBackend(b);
      setData(d);
      setBlocker(null);
    } catch (e: any) {
      setBlocker(e instanceof LedgerError ? e : new LedgerError('', e?.message || '확인하지 못했어요'));
    }
  };
  const forgetPin = async () => {
    await updateConfig({ ...(config as Config), pin: '' });
    setBackend(sheetBackend(config!.url, ''));
    setSettingsOpen(false);
  };
  const startDemo = async () => {
    await updateConfig({ ...(config as Config), mode: 'demo' });
    setBackend(demoBackend());
    setSetupOpen(false);
  };
  const disconnect = async () => {
    await updateConfig({ mode: null, url: '', me: config?.me ?? '', pin: '' });
    setBlocker(null);
    setBackend(null);
    setData(null);
    setSettingsOpen(false);
  };

  const block = data?.months[monthIdx];
  const rows = block?.rows ?? [];
  const filled = rows.filter((r) => r.amount !== null);
  const empties = rows.filter((r) => r.amount === null);
  const total = filled.reduce((s, r) => s + (r.amount ?? 0), 0);
  const byPayer = useMemo(() => {
    const m = new Map<string, number>();
    filled.forEach((r) => m.set(r.payer || '-', (m.get(r.payer || '-') ?? 0) + (r.amount ?? 0)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [filled]);

  const sections = useMemo(() => {
    const list = tab === 'todo' ? empties : filled;
    const map = new Map<string, SheetRow[]>();
    list.forEach((r) => {
      if (!map.has(r.major)) map.set(r.major, []);
      map.get(r.major)!.push(r);
    });
    return [...map.entries()].map(([title, d]) => ({
      title,
      sum: d.reduce((s, r) => s + (r.amount ?? 0), 0),
      data: d,
    }));
  }, [tab, filled, empties]);

  if (!config) return <View style={styles.center} />;

  if (!backend || setupOpen) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <SetupScreen
          initialUrl={config.url}
          onConnect={connect}
          onDemo={startDemo}
          onCancel={backend ? () => setSetupOpen(false) : undefined}
        />
      </SafeAreaView>
    );
  }

  if (blocker && isPinError(blocker)) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <PinScreen
          message={blocker.code === 'PIN_REQUIRED' ? '' : blocker.message}
          locked={blocker.code === 'PIN_LOCKED'}
          onSubmit={submitPin}
          onOther={() => setSetupOpen(true)}
        />
      </SafeAreaView>
    );
  }

  if (blocker) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <ScrollView contentContainerStyle={styles.fixBody}>
          <Text style={styles.fixTitle}>시트 쪽 설정이 필요해요</Text>
          <Text style={styles.fixLead}>{blocker.message}</Text>
          <ScriptGuide />
          <Pressable style={[styles.retry, { alignSelf: 'stretch', alignItems: 'center', marginTop: 16, paddingVertical: 14 }]} onPress={refresh}>
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.retryText}>다 했어요, 다시 연결</Text>}
          </Pressable>
          <Pressable onPress={() => setSetupOpen(true)} style={{ alignItems: 'center', paddingVertical: 14 }}>
            <Text style={{ color: colors.sub, textDecorationLine: 'underline' }}>다른 시트 연결하기</Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <StatusBar style="dark" />

      {backend.kind === 'demo' && (
        <Pressable style={styles.demoBar} onPress={() => setSetupOpen(true)}>
          <Text style={styles.demoText}>체험 모드 · 예시 데이터예요. 내 구글시트 연결하기 ›</Text>
        </Pressable>
      )}

      <View style={styles.topBar}>
        <View style={{ width: 44 }} />
        <View style={styles.monthNav}>
          <Pressable
            onPress={() => setMonthIdx((i) => Math.min(i + 1, (data?.months.length ?? 1) - 1))}
            hitSlop={12}
            disabled={!data || monthIdx >= data.months.length - 1}
          >
            <Text style={[styles.monthArrow, (!data || monthIdx >= data.months.length - 1) && styles.disabled]}>‹</Text>
          </Pressable>
          <Text style={styles.monthTitle}>{block ? `${block.year}년 ${block.month}월` : '가계부'}</Text>
          <Pressable onPress={() => setMonthIdx((i) => Math.max(i - 1, 0))} hitSlop={12} disabled={monthIdx === 0}>
            <Text style={[styles.monthArrow, monthIdx === 0 && styles.disabled]}>›</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setSettingsOpen(true)} hitSlop={10} style={{ width: 44, alignItems: 'flex-end' }}>
          <Text style={styles.gear}>⚙︎</Text>
        </Pressable>
      </View>

      {!data ? (
        <View style={styles.center}>
          {loading ? (
            <>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.loadingText}>시트를 불러오는 중…</Text>
            </>
          ) : (
            <>
              <Text style={styles.errorText}>{loadError || '불러오지 못했어요'}</Text>
              <Pressable style={styles.retry} onPress={refresh}>
                <Text style={styles.retryText}>다시 시도</Text>
              </Pressable>
            </>
          )}
        </View>
      ) : (
        <>
          <View style={styles.summary}>
            <Text style={styles.summaryLabel}>{block ? `${block.month}월 지출` : '지출'}</Text>
            <Text style={styles.total}>{formatWon(total)}</Text>
            <View style={styles.payerRow}>
              {byPayer.map(([p, v]) => (
                <Text key={p} style={styles.payerText}>
                  {p} <Text style={styles.payerAmt}>{formatWon(v)}</Text>
                </Text>
              ))}
              {empties.length > 0 && (
                <Pressable onPress={() => setTab('todo')} style={styles.todoBadge}>
                  <Text style={styles.todoBadgeText}>미입력 {empties.length}</Text>
                </Pressable>
              )}
            </View>
          </View>

          {!config.me && data.payers.length > 0 && (
            <View style={styles.meCard}>
              <Text style={styles.meTitle}>이 휴대폰은 누가 쓰나요?</Text>
              <Chips items={data.payers} value="" onChange={(me) => updateConfig({ ...config, me })} />
            </View>
          )}

          {!!loadError && <Text style={[styles.errorText, { marginHorizontal: 16, marginTop: 8 }]}>{loadError}</Text>}

          <View style={styles.tabs}>
            {(
              [
                ['list', '내역'],
                ['todo', `미입력 ${empties.length}`],
                ['stats', '통계'],
              ] as [Tab, string][]
            ).map(([t, label]) => (
              <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabActive]}>
                <Text style={[styles.tabText, tab === t && styles.tabTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>

          {tab === 'stats' ? (
            <StatsView rows={rows} />
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(r) => String(r.row)}
              contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 120 }}
              stickySectionHeadersEnabled={false}
              refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} />}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={{ fontSize: 36 }}>{tab === 'todo' ? '🎉' : '📒'}</Text>
                  <Text style={styles.emptyText}>
                    {tab === 'todo' ? '이번 달 빈칸을 모두 채웠어요' : '아직 입력된 지출이 없어요\n아래 + 버튼으로 입력해 보세요'}
                  </Text>
                </View>
              }
              renderSectionHeader={({ section }) => (
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>{section.title}</Text>
                  {tab === 'list' && <Text style={styles.sectionSum}>{formatWon(section.sum)}</Text>}
                </View>
              )}
              renderItem={({ item, index, section }) => (
                <Pressable
                  onPress={() => setForm({ kind: 'row', row: item })}
                  style={({ pressed }) => [
                    styles.item,
                    index === 0 && styles.itemFirst,
                    index === section.data.length - 1 && styles.itemLast,
                    index > 0 && styles.itemBorder,
                    pressed && { opacity: 0.6 },
                  ]}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text style={styles.itemTitle} numberOfLines={2}>
                      <Text style={styles.itemMinor}>{item.minor}</Text>
                      {item.memo ? `  ${item.memo}` : ''}
                    </Text>
                    <Text style={styles.itemSub}>
                      {[item.payer, item.method, shortDate(item.date)].filter((x) => x && x !== '-').join(' · ')}
                    </Text>
                  </View>
                  {item.amount === null ? (
                    <Text style={styles.fillLink}>채우기 ›</Text>
                  ) : (
                    <Text style={styles.itemAmount}>{formatWon(item.amount)}</Text>
                  )}
                </Pressable>
              )}
            />
          )}

          <Pressable
            onPress={() => setForm({ kind: 'new' })}
            style={({ pressed }) => [styles.fab, pressed && { transform: [{ scale: 0.95 }] }]}
            accessibilityLabel="지출 입력"
          >
            <Text style={styles.fabText}>＋</Text>
          </Pressable>

          <EntryForm
            target={form}
            data={data}
            me={config.me}
            onClose={() => setForm(null)}
            onAdd={onAdd}
            onUpdate={onUpdate}
            onDelete={onDelete}
          />
        </>
      )}

      <SettingsModal
        visible={settingsOpen}
        config={config}
        payers={data?.payers ?? []}
        onClose={() => setSettingsOpen(false)}
        onSetMe={(me) => updateConfig({ ...config, me })}
        onReconnect={() => {
          setSettingsOpen(false);
          setSetupOpen(true);
        }}
        onDisconnect={disconnect}
        onForgetPin={forgetPin}
      />

      {!!toast && (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast}</Text>
        </View>
      )}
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
  fixBody: { padding: 20, paddingBottom: 60, maxWidth: 560, width: '100%', alignSelf: 'center' },
  fixTitle: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 12 },
  fixLead: { fontSize: 15, color: colors.sub, lineHeight: 22, marginTop: 8, marginBottom: 18 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  demoBar: { backgroundColor: colors.warnSoft, paddingVertical: 9, paddingHorizontal: 16 },
  demoText: { color: colors.warn, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 10 },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  monthArrow: { fontSize: 28, color: colors.primary, paddingHorizontal: 6 },
  disabled: { color: colors.border },
  monthTitle: { fontSize: 19, fontWeight: '700', color: colors.text },
  gear: { fontSize: 22, color: colors.sub },
  loadingText: { color: colors.sub, fontSize: 14 },
  errorText: { color: colors.expense, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  retry: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 },
  retryText: { color: '#fff', fontWeight: '700' },
  summary: { marginHorizontal: 16, backgroundColor: colors.card, borderRadius: 18, padding: 20 },
  summaryLabel: { fontSize: 13, color: colors.sub },
  total: { fontSize: 30, fontWeight: '800', color: colors.text, marginTop: 4, marginBottom: 12 },
  payerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 },
  payerText: { fontSize: 13, color: colors.sub },
  payerAmt: { color: colors.text, fontWeight: '700' },
  todoBadge: { marginLeft: 'auto', backgroundColor: colors.warnSoft, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4 },
  todoBadgeText: { color: colors.warn, fontSize: 12, fontWeight: '700' },
  meCard: { marginHorizontal: 16, marginTop: 12, backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 10 },
  meTitle: { fontSize: 14, fontWeight: '700', color: colors.primary },
  tabs: { flexDirection: 'row', marginHorizontal: 16, marginTop: 14, marginBottom: 4, backgroundColor: '#E9EBEF', borderRadius: 10, padding: 3 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 8 },
  tabActive: { backgroundColor: colors.card },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.sub },
  tabTextActive: { color: colors.text },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4, paddingTop: 16, paddingBottom: 8 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: colors.sub },
  sectionSum: { fontSize: 13, color: colors.sub },
  item: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  itemFirst: { borderTopLeftRadius: 14, borderTopRightRadius: 14 },
  itemLast: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14 },
  itemTitle: { fontSize: 15, color: colors.text },
  itemMinor: { fontWeight: '700' },
  itemSub: { fontSize: 12, color: colors.sub },
  itemAmount: { fontSize: 15, fontWeight: '700', color: colors.text },
  fillLink: { fontSize: 14, fontWeight: '700', color: colors.primary },
  emptyBox: { alignItems: 'center', paddingTop: 50, gap: 12 },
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
  fabText: { color: '#fff', fontSize: 30, marginTop: -2 },
  toast: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: Platform.OS === 'web' ? 110 : 120,
    backgroundColor: 'rgba(27,29,34,0.92)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  toastText: { color: '#fff', fontSize: 14, textAlign: 'center' },
});

import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import { useLedger } from '../state/ledger';
import { LedgerError } from '../api';
import type { OcrProvider, OcrStatus } from '../types';
import { colors, font, radius } from '../theme';

const noOutline = Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {};

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={styles.num}>
        <Txt v="caption" weight="700" color={colors.primary}>
          {n}
        </Txt>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

const B = ({ children }: { children: React.ReactNode }) => (
  <Txt v="body" weight="700">
    {children}
  </Txt>
);

const GUIDE: Record<OcrProvider, { title: string; badge: string; prefix: string; url: string; urlLabel: string; steps: React.ReactNode[]; note?: string }> = {
  claude: {
    title: 'Claude (기본)',
    badge: 'Max 구독의 월 API 크레딧으로 무료',
    prefix: 'sk-ant-',
    url: 'https://claude.ai/settings/billing',
    urlLabel: '1단계: claude.ai 결제 설정 열기',
    steps: [
      <Txt key="1" v="body">
        사파리에서 <B>claude.ai → 설정 → 결제</B> 를 열고, <B>API 크레딧</B> 항목에서 <B>조직 연결</B>을 눌러요. (앱 말고 웹 브라우저에서만 보여요)
      </Txt>,
      <Txt key="2" v="body">
        <B>platform.claude.com</B> 에 같은 이메일로 로그인 → <B>API Keys → Create Key</B>. 이름은 아무거나(예: 가계부)
      </Txt>,
      <Txt key="3" v="body">
        <B>sk-ant-</B>로 시작하는 키를 <B>복사</B>하고, 돌아와서 아래 <B>[붙여넣고 등록]</B>을 눌러요
      </Txt>,
    ],
    note: 'Max를 시작하고 7일이 지나야 API 크레딧 항목이 보여요. 키는 만료 없음(No expiration)으로 만들고, 콘솔에 카드는 등록하지 마세요. 카드가 없으면 돈이 나가지 않아요.',
  },
  openrouter: {
    title: '무료 AI (예비)',
    badge: 'Claude가 없거나 안 될 때 자동으로 사용',
    prefix: 'sk-or-',
    url: 'https://openrouter.ai/settings/keys',
    urlLabel: 'openrouter.ai 열기',
    steps: [
      <Txt key="1" v="body">
        위 버튼으로 OpenRouter에 들어가 <B>구글 계정으로 가입</B>해요. 카드 등록이나 충전은 하지 마세요.
      </Txt>,
      <Txt key="2" v="body">
        <B>Create Key</B>를 누르고{'\n'}· Name: 아무거나{'\n'}· Expiration: <B>No expiration</B>{'\n'}· Credit limit: <B>1</B> (0이면 무료 AI도 막혀요){'\n'}· Reset limit: N/A 그대로
      </Txt>,
      <Txt key="3" v="body">
        <B>sk-or-</B>로 시작하는 키를 <B>복사</B>하고, 돌아와서 아래 <B>[붙여넣고 등록]</B>을 눌러요
      </Txt>,
    ],
    note: '키는 만들 때 한 번만 보여요. 놓쳤으면 새로 만들면 돼요. 카드를 등록하지 않았으면 돈이 나갈 일은 없어요.',
  },
};

function KeyCard({ provider, on, onSaved }: { provider: OcrProvider; on: boolean; onSaved: (s: OcrStatus, msg: string) => void }) {
  const L = useLedger();
  const g = GUIDE[provider];
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (value: string) => {
    if (!L.backend) return;
    setBusy(true);
    setError('');
    try {
      const s = await L.backend.ocrSetKey(provider, value.trim());
      setKey('');
      setOpen(false);
      setTyping(false);
      onSaved(s, value ? `${g.title} 키를 등록했어요` : `${g.title} 키를 지웠어요`);
    } catch (e: any) {
      setError(e?.message || '등록하지 못했어요');
    } finally {
      setBusy(false);
    }
  };
  // 키보드 없이: 복사해 둔 키를 바로 읽어서 등록
  const pasteAndSave = async () => {
    setError('');
    const t = (await Clipboard.getStringAsync().catch(() => '')).trim();
    if (!t) return setError('복사된 키가 없어요. 키를 먼저 복사해 주세요. (안 되면 [직접 입력]을 써 주세요)');
    if (!t.startsWith(g.prefix)) return setError(`복사된 글자가 ${g.prefix}로 시작하지 않아요. 키를 다시 복사해 주세요.`);
    await save(t);
  };
  // 직접 입력할 때 키보드에 가리지 않게 입력칸을 화면 가운데로
  const focusIntoView = (e: any) => {
    const el = e?.target as HTMLElement | undefined;
    if (Platform.OS === 'web' && el?.scrollIntoView) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
  };
  const show = open || !on;
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt v="subhead" weight="700">
            {g.title}
          </Txt>
          <Txt v="caption" color={colors.text3}>
            {g.badge}
          </Txt>
        </View>
        <Txt v="label" weight="700" color={on ? colors.green : colors.text3}>
          {on ? '연결됨 ✓' : '키 없음'}
        </Txt>
      </View>
      {on && !open && (
        <View style={styles.row}>
          <Button title="키 바꾸기" kind="secondary" size="sm" onPress={() => setOpen(true)} style={styles.half} />
          <Button title="키 지우기" kind="secondary" size="sm" onPress={() => save('')} loading={busy} style={styles.half} />
        </View>
      )}
      {show && L.config.mode === 'sheet' && (
        <>
          <Button title={g.urlLabel} kind="secondary" size="md" onPress={() => Linking.openURL(g.url)} style={{ marginTop: 14 }} />
          <View style={{ gap: 12, marginTop: 14 }}>
            {g.steps.map((st, i) => (
              <Step key={i} n={i + 1}>
                {st}
              </Step>
            ))}
          </View>
          {!!g.note && (
            <Txt v="caption" color={colors.text3} style={{ marginTop: 10 }}>
              {g.note}
            </Txt>
          )}
          {!!error && (
            <Txt v="label" color={colors.red} style={{ marginTop: 12 }}>
              {error}
            </Txt>
          )}
          <Button title="📋 복사한 키 붙여넣고 등록" onPress={pasteAndSave} loading={busy && !typing} style={{ marginTop: 14 }} />
          {typing ? (
            <View style={{ marginTop: 10, gap: 8 }}>
              <TextInput
                style={[styles.input, noOutline]}
                value={key}
                onChangeText={setKey}
                onFocus={focusIntoView}
                placeholder={`${g.prefix}...`}
                placeholderTextColor={colors.text4}
                autoCapitalize="none"
                autoCorrect={false}
                autoFocus
                returnKeyType="done"
                onSubmitEditing={() => key.trim() && save(key)}
              />
              <Button title="입력한 키 등록" kind="secondary" size="md" onPress={() => save(key)} disabled={!key.trim()} loading={busy} />
            </View>
          ) : (
            <Button title="직접 입력하기" kind="secondary" size="sm" onPress={() => setTyping(true)} style={{ marginTop: 8, alignSelf: 'center' }} />
          )}
          {on && <Button title="취소" kind="secondary" size="sm" onPress={() => setOpen(false)} style={{ marginTop: 8, alignSelf: 'center' }} />}
        </>
      )}
    </View>
  );
}

export default function OcrSettings() {
  const L = useLedger();
  const [status, setStatus] = useState<OcrStatus | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    L.backend
      ?.ocrStatus()
      .then((s) => live && setStatus(s))
      .catch((e) => live && setError(e instanceof LedgerError && e.code === 'OUTDATED' ? '시트 코드가 아직 새 버전이 아니에요. 10분쯤 뒤에 다시 열어 주세요.' : e?.message || '상태를 확인하지 못했어요'));
    return () => {
      live = false;
    };
  }, [L.backend]);

  const onSaved = (s: OcrStatus, msg: string) => {
    setStatus(s);
    L.showToast(msg);
  };

  const mode = !status ? '확인 중…' : status.claude ? '✅ Claude로 읽어요' : status.openrouter ? '✅ 무료 AI로 읽어요 (느려요)' : '키를 등록해 주세요';

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title="영수증 인식" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: 320 }]} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Txt v="subhead" weight="700">
            {mode}
          </Txt>
          <Txt v="label" color={colors.text2} style={{ marginTop: 6 }}>
            {'영수증·결제 알림 캡처·가격표 사진을 AI가 읽어요.\n· Claude 키가 있으면: Claude 혼자 몇 초 만에 읽어요\n· Claude가 안 되면(키 없음·크레딧 소진·못 읽음): 무료 AI 두 개가 읽고 서로 맞춰 봐요 (20~30초)\n\nClaude 키를 등록하는 걸 추천해요. 무료 AI 키는 예비용이에요.'}
          </Txt>
          {!!status && (
            <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
              오늘 {status.usedToday ?? 0} / {status.dailyLimit ?? 30}번 사용
              {status.models.length ? ` · ${status.models.join(', ')}` : ''}
            </Txt>
          )}
          {!!error && (
            <Txt v="label" color={colors.red} style={{ marginTop: 8 }}>
              {error}
            </Txt>
          )}
          {L.config.mode === 'demo' && (
            <Txt v="caption" color={colors.orange} style={{ marginTop: 8 }}>
              체험 모드에서는 실제 AI 대신 예시 결과가 나와요
            </Txt>
          )}
        </View>

        {status && (
          <>
            <KeyCard provider="claude" on={!!status.claude} onSaved={onSaved} />
            <KeyCard provider="openrouter" on={!!status.openrouter} onSaved={onSaved} />
          </>
        )}

        <View style={styles.note}>
          <Txt v="caption" color={colors.text2}>
            • 키는 앱이나 폰이 아니라 구글 시트의 스크립트 속성에만 저장돼요. PIN을 아는 사람만 쓸 수 있어요.{'\n'}• 혹시 몰라 하루 {status?.dailyLimit ?? 30}번까지만 쓸 수 있어요 (스크립트 속성 OCR_DAILY_LIMIT로 바꿀 수 있어요).{'\n'}• 무료 AI는 보낸 사진을 학습에 쓸 수 있어요. Claude는 학습에 쓰지 않아요.
          </Txt>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgGray },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 20 },
  num: { width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', gap: 8, marginTop: 14 },
  half: { flex: 1, minWidth: 0, paddingHorizontal: 8 },
  input: { width: '100%', minWidth: 0, fontFamily: font, backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: 14, height: 48, fontSize: 15, color: colors.text },
  note: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 16 },
});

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

const GUIDE: Record<OcrProvider, { title: string; badge: string; prefix: string; url: string; urlLabel: string; steps: React.ReactNode[] }> = {
  claude: {
    title: 'Claude (기본)',
    badge: 'Max 크레딧으로 무료',
    prefix: 'sk-ant-',
    url: 'https://console.anthropic.com/settings/keys',
    urlLabel: 'Claude Console 열기',
    steps: [
      <Txt key="1" v="body">
        claude.ai → <Txt v="body" weight="700">설정 → 결제(Billing)</Txt>에서 Claude Console 조직을 연결해 매달 받는 API 크레딧을 받아요
      </Txt>,
      <Txt key="2" v="body">
        Claude Console에서 <Txt v="body" weight="700">API Keys → Create Key</Txt> → 이름은 아무거나(예: 가계부)
      </Txt>,
      <Txt key="3" v="body">
        <Txt v="body" weight="700">sk-ant-</Txt>로 시작하는 키를 복사해서 아래에 붙여넣어요 (한 번만 보여 줘요)
      </Txt>,
    ],
  },
  openrouter: {
    title: '무료 모델 (예비)',
    badge: 'Claude가 안 될 때 자동으로',
    prefix: 'sk-or-',
    url: 'https://openrouter.ai/settings/keys',
    urlLabel: 'openrouter.ai 열기',
    steps: [
      <Txt key="1" v="body">OpenRouter에 구글 계정으로 가입해요 (카드 등록 필요 없어요)</Txt>,
      <Txt key="2" v="body">
        <Txt v="body" weight="700">Keys → Create Key</Txt> → 이름은 아무거나, Credit limit은 0으로
      </Txt>,
      <Txt key="3" v="body">
        <Txt v="body" weight="700">sk-or-</Txt>로 시작하는 키를 복사해서 아래에 붙여넣어요
      </Txt>,
    ],
  },
};

function KeyCard({ provider, on, onSaved }: { provider: OcrProvider; on: boolean; onSaved: (s: OcrStatus, msg: string) => void }) {
  const L = useLedger();
  const g = GUIDE[provider];
  const [open, setOpen] = useState(false);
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
      onSaved(s, value ? `${g.title} 키를 등록했어요` : `${g.title} 키를 지웠어요`);
    } catch (e: any) {
      setError(e?.message || '등록하지 못했어요');
    } finally {
      setBusy(false);
    }
  };
  const paste = async () => {
    const t = (await Clipboard.getStringAsync().catch(() => '')).trim();
    if (t) setKey(t);
  };
  const show = open || !on;
  return (
    <View style={styles.card}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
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
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Button title="키 바꾸기" kind="secondary" size="sm" onPress={() => setOpen(true)} style={{ flex: 1 }} />
          <Button title="키 지우기" kind="secondary" size="sm" onPress={() => save('')} loading={busy} style={{ flex: 1 }} />
        </View>
      )}
      {show && L.config.mode === 'sheet' && (
        <>
          <View style={{ gap: 12, marginTop: 14 }}>
            {g.steps.map((st, i) => (
              <Step key={i} n={i + 1}>
                {st}
              </Step>
            ))}
          </View>
          <Button title={g.urlLabel} kind="secondary" size="sm" onPress={() => Linking.openURL(g.url)} style={{ marginTop: 12, alignSelf: 'flex-start' }} />
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <TextInput
              style={[styles.input, noOutline]}
              value={key}
              onChangeText={setKey}
              placeholder={`${g.prefix}...`}
              placeholderTextColor={colors.text4}
              autoCapitalize="none"
              autoCorrect={false}
              secureTextEntry
            />
            <Button title="붙여넣기" kind="secondary" size="md" onPress={paste} />
          </View>
          {!!error && (
            <Txt v="label" color={colors.red} style={{ marginTop: 10 }}>
              {error}
            </Txt>
          )}
          <Button title="등록" onPress={() => save(key)} disabled={!key.trim()} loading={busy} style={{ marginTop: 12 }} />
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

  const mode = !status ? '확인 중…' : status.claude ? '✅ Claude로 읽어요' : status.openrouter ? '✅ 무료 모델로 읽어요' : '키를 등록해 주세요';

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title="영수증 인식" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Txt v="subhead" weight="700">
            {mode}
          </Txt>
          <Txt v="label" color={colors.text2} style={{ marginTop: 6 }}>
            지출 입력의 [영수증 찍어서 입력]을 누르면 AI 두 개가 따로 읽고 맞춰 봐요. Claude가 있으면 Claude Haiku + 무료 모델로 읽고, 둘이 다르면 Claude Opus가 한 번 더 봐요. Claude를 못 쓰게 되면(크레딧 소진 등) 무료 모델 두 개로 자동으로 바뀌어요.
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
            • 키는 앱이나 폰이 아니라 구글 시트의 스크립트 속성에만 저장돼요. PIN을 아는 사람만 쓸 수 있어요.{'\n'}• 혹시 몰라 하루 {status?.dailyLimit ?? 30}번까지만 쓸 수 있어요 (스크립트 속성 OCR_DAILY_LIMIT로 바꿀 수 있어요).{'\n'}• 무료 모델은 보낸 영수증을 학습에 쓸 수 있어요.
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
  input: { flex: 1, fontFamily: font, backgroundColor: colors.fill, borderRadius: radius.md, paddingHorizontal: 14, height: 48, fontSize: 15, color: colors.text },
  note: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: 16 },
});

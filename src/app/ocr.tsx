import { useEffect, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import TopBar from '../ui/TopBar';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import { useLedger } from '../state/ledger';
import { LedgerError } from '../api';
import type { OcrStatus } from '../types';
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

export default function OcrSettings() {
  const L = useLedger();
  const [status, setStatus] = useState<OcrStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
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

  const save = async (value: string) => {
    if (!L.backend) return;
    setBusy(true);
    setError('');
    try {
      const s = await L.backend.ocrSetKey(value.trim());
      setStatus(s);
      setKey('');
      L.showToast(value ? '키를 등록했어요. 이제 영수증을 찍어 보세요 📷' : '키를 지웠어요');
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

  return (
    <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
      <TopBar title="영수증 인식" bg={colors.bgGray} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Txt v="subhead" weight="700">
            {status?.hasKey ? '✅ 사용할 수 있어요' : status ? '키를 등록해 주세요' : '확인 중…'}
          </Txt>
          <Txt v="label" color={colors.text2} style={{ marginTop: 6 }}>
            지출 입력 화면의 [영수증 찍어서 입력]을 누르면, 무료 AI 두 개가 영수증을 따로 읽고 서로 맞춰 봐요. 둘이 다르게 읽은 칸은 주황색으로 알려 줘요.
          </Txt>
          {!!status?.models.length && (
            <Txt v="caption" color={colors.text3} style={{ marginTop: 8 }}>
              지금 쓰는 모델: {status.models.slice(0, 2).join(', ')}
              {status.models.length > 2 ? ` (막히면 ${status.models.slice(2).join(', ')})` : ''}
            </Txt>
          )}
          {L.config.mode === 'demo' && (
            <Txt v="caption" color={colors.orange} style={{ marginTop: 8 }}>
              체험 모드에서는 실제 AI 대신 예시 결과가 나와요
            </Txt>
          )}
        </View>

        {L.config.mode === 'sheet' && (
          <View style={styles.card}>
            <Txt v="subhead" weight="700" style={{ marginBottom: 12 }}>
              {status?.hasKey ? '키 바꾸기' : '무료 키 받기 (폰으로 5분)'}
            </Txt>
            <View style={{ gap: 14 }}>
              <Step n={1}>
                <Txt v="body">OpenRouter에 들어가서 구글 계정으로 가입해요 (카드 등록 필요 없어요)</Txt>
                <Button title="openrouter.ai 열기" kind="secondary" size="sm" onPress={() => Linking.openURL('https://openrouter.ai/settings/keys')} style={{ marginTop: 8, alignSelf: 'flex-start', paddingHorizontal: 14 }} />
              </Step>
              <Step n={2}>
                <Txt v="body">
                  가입 후 <Txt v="body" weight="700">Keys</Txt> 화면에서 <Txt v="body" weight="700">Create Key</Txt> → 이름은 아무거나(예: 가계부) → 만들기
                </Txt>
              </Step>
              <Step n={3}>
                <Txt v="body">
                  <Txt v="body" weight="700">sk-or-</Txt>로 시작하는 키를 복사해요 (한 번만 보여 줘요)
                </Txt>
              </Step>
              <Step n={4}>
                <Txt v="body">돌아와서 아래에 붙여넣고 등록하면 끝이에요</Txt>
              </Step>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TextInput
                style={[styles.input, noOutline]}
                value={key}
                onChangeText={setKey}
                placeholder="sk-or-..."
                placeholderTextColor={colors.text4}
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
              />
              <Button title="붙여넣기" kind="secondary" size="md" onPress={paste} style={{ paddingHorizontal: 14 }} />
            </View>
            {!!error && (
              <Txt v="label" color={colors.red} style={{ marginTop: 10 }}>
                {error}
              </Txt>
            )}
            <Button title="등록" onPress={() => save(key)} disabled={!key.trim()} loading={busy} style={{ marginTop: 12 }} />
            {status?.hasKey && <Button title="등록한 키 지우기" kind="secondary" size="md" onPress={() => save('')} style={{ marginTop: 8 }} />}
          </View>
        )}

        <View style={styles.note}>
          <Txt v="caption" color={colors.text2}>
            • 키는 앱이나 폰이 아니라 구글 시트의 스크립트 속성에만 저장돼요.{'\n'}• 영수증 사진은 OpenRouter와 AI 회사 서버로 보내져요. 무료 모델은 보낸 내용을 학습에 쓸 수 있어요.{'\n'}• 무료라서 하루 사용량에 한도가 있어요. 막히면 다른 무료 모델로 자동으로 바꿔 시도하고, 그래도 안 되면 직접 입력해 주세요.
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

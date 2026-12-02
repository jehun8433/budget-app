import { useState } from 'react';
import {ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Text from '../ui/Txt';
import { CopyCodeButton, PIN_STEP } from './ScriptGuide';
import { colors, font } from '../theme';

interface Props {
  initialUrl?: string;
  onConnect: (url: string, pin: string) => Promise<void>;
  onDemo: () => void;
  onCancel?: () => void;
}

const STEPS: { title: string; body: string }[] = [
  { title: '시트에서 Apps Script 열기', body: '가계부 구글시트를 열고 상단 메뉴 [확장 프로그램] → [Apps Script]를 누르세요. (컴퓨터에서 하는 게 편해요)' },
  { title: '코드 붙여넣기', body: '아래 [코드 복사] 버튼을 누르고, 편집기에 있던 내용을 모두 지운 뒤 붙여넣고 💾 저장하세요.' },
  PIN_STEP,
  {
    title: '웹 앱으로 배포',
    body: "오른쪽 위 [배포] → [새 배포] → 톱니바퀴에서 [웹 앱] 선택.\n· 실행 계정: 나\n· 액세스 권한: 모든 사용자 ('Google 계정이 있는 모든 사용자' 아님!)\n[배포]를 누르세요.",
  },
  {
    title: '권한 허용',
    body: "구글 계정을 고르고 'Google에서 확인하지 않은 앱' 화면이 나오면 [고급] → [(프로젝트 이름)(으)로 이동] → [허용]. 이 시트 파일과 외부 연결(앱의 최신 기능 받기) 권한만 써요.",
  },
  { title: '주소 붙여넣기', body: "마지막에 나오는 '웹 앱 URL'(https://script.google.com/macros/s/…/exec)을 복사해서 아래 칸에 붙여넣고, 3번에서 정한 PIN을 입력하세요." },
];

export default function SetupScreen({ initialUrl = '', onConnect, onDemo, onCancel }: Props) {
  const [url, setUrl] = useState(initialUrl);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const connect = async () => {
    let u = url.trim();
    // 초대 링크(…#connect=시트주소)를 붙여넣어도 시트 주소만 꺼내서 연결
    const m = u.match(/connect=([^&\s]+)/);
    if (m) {
      try {
        u = decodeURIComponent(m[1]);
      } catch {}
    }
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+/.test(u)) {
      setError('시트 주소(https://script.google.com/macros/s/…/exec)나 초대 링크를 붙여넣어 주세요');
      return;
    }
    if (!pin.trim()) {
      setError('PIN을 입력해 주세요');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await onConnect(u, pin.trim());
    } catch (e: any) {
      setError(e?.message || '연결하지 못했어요');
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
      {onCancel && (
        <Pressable onPress={onCancel} hitSlop={10} style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
          <Text style={{ color: colors.primary, fontSize: 16 }}>‹ 돌아가기</Text>
        </Pressable>
      )}
      <Text style={styles.title}>구글시트 연결</Text>
      <Text style={styles.lead}>
        지금 쓰고 계신 가계부 시트에 앱을 연결해요. 처음 한 번만 하면 되고, 같이 쓰는 사람은 초대 링크만 열면 돼요.
      </Text>

      {STEPS.map((s, i) => (
        <View key={i} style={styles.step}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.stepTitle}>{s.title}</Text>
            <Text style={styles.stepBody}>{s.body}</Text>
            {i === 1 && <CopyCodeButton />}
          </View>
        </View>
      ))}

      <TextInput
        style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}]}
        value={url}
        onChangeText={(t) => {
          setUrl(t);
          setError('');
        }}
        placeholder="시트 주소 또는 초대 링크 붙여넣기"
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <TextInput
        style={[styles.input, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : {}]}
        value={pin}
        onChangeText={(t) => {
          setPin(t);
          setError('');
        }}
        placeholder="PIN"
        placeholderTextColor={colors.faint}
        secureTextEntry
        keyboardType="number-pad"
        maxLength={20}
      />
      {!!error && <Text style={styles.error}>{error}</Text>}
      <Pressable onPress={connect} style={[styles.primaryBtn, busy && { opacity: 0.6 }]} disabled={busy}>
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>연결하기</Text>}
      </Pressable>

      <Pressable onPress={onDemo} style={styles.demoBtn}>
        <Text style={styles.demoText}>먼저 체험 모드로 둘러보기</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: 20, paddingBottom: 60, maxWidth: 560, width: '100%', alignSelf: 'center' },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, marginTop: 8 },
  lead: { fontSize: 15, color: colors.sub, lineHeight: 22, marginTop: 8, marginBottom: 20 },
  step: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: 14, padding: 14, marginBottom: 10 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  stepBody: { fontSize: 14, color: colors.sub, lineHeight: 21 },
  input: {
    fontFamily: font,
    marginTop: 8,
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: colors.text,
  },
  error: { marginTop: 8, color: colors.expense, fontSize: 13, lineHeight: 19 },
  primaryBtn: { marginTop: 14, backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  demoBtn: { marginTop: 14, alignItems: 'center', paddingVertical: 12 },
  demoText: { color: colors.sub, fontSize: 15, textDecorationLine: 'underline' },
});

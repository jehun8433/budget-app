import { useState } from 'react';
import {Pressable, StyleSheet, View } from 'react-native';
import Text from '../ui/Txt';
import * as Clipboard from 'expo-clipboard';
import code from '../generated/appsScript';
import { colors } from '../theme';

export function CopyCodeButton() {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(code);
      setState('ok');
      setTimeout(() => setState('idle'), 2500);
    } catch {
      setState('fail');
    }
  };
  return (
    <View>
      <Pressable onPress={copy} style={[styles.copyBtn, state === 'ok' && { backgroundColor: colors.ok }]}>
        <Text style={styles.copyText}>{state === 'ok' ? '복사됐어요 ✓' : '코드 복사'}</Text>
      </Pressable>
      {state === 'fail' && (
        <Text style={styles.fail}>복사하지 못했어요. GitHub 저장소의 sheet/Code.gs 파일을 열어 복사해 주세요.</Text>
      )}
    </View>
  );
}

export const PIN_STEP = {
  title: 'PIN 정하기 (이미 했다면 건너뛰기)',
  body: "Apps Script 왼쪽의 ⚙️ [프로젝트 설정] → 맨 아래 [스크립트 속성 추가]\n· 속성: PIN\n· 값: 두 분만 아는 숫자 (6자리 이상 추천)\n[스크립트 속성 저장]을 누르세요. PIN은 코드에 들어가지 않아서 안전해요.",
};

const UPDATE_STEPS = [
  {
    title: '자동 업데이트 코드로 바꾸기',
    body: '시트 → [확장 프로그램] → [Apps Script]를 열고, 아래 [코드 복사] 후 기존 내용을 모두 지우고 붙여넣어 💾 저장하세요. 이 코드로 바꾸면 앞으로는 다시 바꿀 필요가 없어요.',
  },
  PIN_STEP,
  {
    title: '새 버전으로 배포',
    body: "[배포] → [배포 관리] → 연필(✏️) → 버전: '새 버전' → [배포]. 주소는 그대로예요. '외부 서비스에 연결' 권한을 물어보면 [허용]해 주세요 (최신 기능을 받아 오는 데 필요해요).",
  },
];

/** 시트 쪽 코드 업데이트 + PIN 설정 안내 */
export default function ScriptGuide() {
  return (
    <View style={{ gap: 10 }}>
      {UPDATE_STEPS.map((s, i) => (
        <View key={i} style={styles.step}>
          <View style={styles.num}>
            <Text style={styles.numText}>{i + 1}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.stepTitle}>{s.title}</Text>
            <Text style={styles.stepBody}>{s.body}</Text>
            {i === 0 && <CopyCodeButton />}
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12, backgroundColor: colors.card, borderRadius: 14, padding: 14 },
  num: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  numText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  stepTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  stepBody: { fontSize: 14, color: colors.sub, lineHeight: 21 },
  copyBtn: { marginTop: 8, alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 9 },
  copyText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  fail: { marginTop: 6, color: colors.expense, fontSize: 13 },
});

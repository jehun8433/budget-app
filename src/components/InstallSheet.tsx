import { StyleSheet, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Sheet from '../ui/Sheet';
import Txt from '../ui/Txt';
import Button from '../ui/Button';
import type { InstallEnv } from '../install';
import { colors, radius } from '../theme';

const STEPS: Partial<Record<InstallEnv, { title: string; steps: string[] }>> = {
  'ios-safari': {
    title: '아이폰 홈 화면에 추가하기',
    steps: [
      '화면 아래(또는 주소창 옆 ···)의 공유 버튼 □↑ 을 눌러 주세요',
      "메뉴를 아래로 내려 '홈 화면에 추가'를 눌러 주세요",
      "오른쪽 위 '추가'를 누르면 끝! 홈 화면의 가계부 아이콘으로 열어 주세요",
    ],
  },
  'ios-other': {
    title: '아이폰 홈 화면에 추가하기',
    steps: [
      '주소창 옆 공유 버튼 □↑ 을 눌러 주세요 (메뉴가 없다면 사파리에서 열어 주세요)',
      "'홈 화면에 추가'를 눌러 주세요",
      "'추가'를 누르면 끝!",
    ],
  },
  inapp: {
    title: '먼저 사파리·크롬에서 열어 주세요',
    steps: [
      '카카오톡 같은 앱 안의 브라우저에서는 홈 화면에 추가할 수 없어요',
      "오른쪽 아래(또는 위) ··· 메뉴에서 '다른 브라우저로 열기'를 눌러 주세요",
      '사파리(아이폰)나 크롬(안드로이드)에서 열린 뒤 이 버튼을 다시 눌러 주세요',
    ],
  },
  other: {
    title: '홈 화면에 추가하기',
    steps: [
      '브라우저 메뉴(⋮ 또는 ···)를 열어 주세요',
      "'홈 화면에 추가' 또는 '앱 설치'를 눌러 주세요",
      '홈 화면의 가계부 아이콘으로 열어 주세요',
    ],
  },
};

interface Props {
  env: InstallEnv;
  visible: boolean;
  copyUrl: string; // 바깥 브라우저에서 열 주소 (초대 정보 포함)
  onClose: () => void;
  onCopied: () => void;
}

export default function InstallSheet({ env, visible, copyUrl, onClose, onCopied }: Props) {
  const info = STEPS[env] ?? STEPS.other!;
  return (
    <Sheet visible={visible} onClose={onClose} title={info.title}>
      <View style={{ gap: 10, marginBottom: 20 }}>
        {info.steps.map((s, i) => (
          <View key={i} style={styles.step}>
            <View style={styles.num}>
              <Txt v="label" weight="700" color="#fff">
                {i + 1}
              </Txt>
            </View>
            <Txt v="body" color={colors.text2} style={{ flex: 1 }}>
              {s}
            </Txt>
          </View>
        ))}
      </View>
      {env === 'inapp' ? (
        <Button
          title="앱 주소 복사하기"
          onPress={async () => {
            await Clipboard.setStringAsync(copyUrl);
            onCopied();
          }}
        />
      ) : (
        <Button title="알겠어요" onPress={onClose} />
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', backgroundColor: colors.bgGray, borderRadius: radius.md, padding: 14 },
  num: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});

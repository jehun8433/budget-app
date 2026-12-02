import { useState } from 'react';
import { Modal, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import Chips from './Chips';
import ScriptGuide from './ScriptGuide';
import type { Config } from '../config';
import { inviteLink } from '../config';
import { colors } from '../theme';

interface Props {
  visible: boolean;
  config: Config;
  payers: string[];
  onClose: () => void;
  onSetMe: (me: string) => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onForgetPin: () => void;
}

export default function SettingsModal({ visible, config, payers, onClose, onSetMe, onReconnect, onDisconnect, onForgetPin }: Props) {
  const [copied, setCopied] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const link = config.mode === 'sheet' ? inviteLink(config.url) : '';

  const share = async () => {
    try {
      await Share.share({ message: `가계부 앱 연결 링크예요. 열고 홈 화면에 추가하세요!\n${link}` });
    } catch {
      await Clipboard.setStringAsync(link);
      setCopied(true);
    }
  };
  const copy = async () => {
    await Clipboard.setStringAsync(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <View style={{ width: 40 }} />
          <Text style={styles.headerTitle}>설정</Text>
          <Pressable onPress={onClose} hitSlop={10}>
            <Text style={styles.done}>완료</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={{ padding: 20, gap: 14 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>이 휴대폰은 누가 쓰나요?</Text>
            <Text style={styles.cardSub}>입력할 때 결제자로 먼저 골라져요</Text>
            <View style={{ marginTop: 12 }}>
              <Chips items={payers} value={config.me} onChange={onSetMe} />
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>연결 상태</Text>
            <Text style={styles.cardSub}>
              {config.mode === 'sheet' ? '구글시트에 연결됨 ✓' : '체험 모드 (예시 데이터, 시트와 연결 안 됨)'}
            </Text>
            <Pressable style={styles.btn} onPress={onReconnect}>
              <Text style={styles.btnText}>{config.mode === 'sheet' ? '시트 주소 바꾸기' : '구글시트 연결하기'}</Text>
            </Pressable>
          </View>

          {config.mode === 'sheet' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>같이 쓰는 사람 초대</Text>
              <Text style={styles.cardSub}>
                이 링크를 상대방 휴대폰에서 열면 같은 시트에 연결돼요. PIN은 링크에 들어가지 않으니 상대방에게 따로(말로) 알려
                주세요.
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <Pressable style={[styles.btn, styles.btnPrimary, { flex: 1, marginTop: 0 }]} onPress={share}>
                  <Text style={[styles.btnText, { color: '#fff' }]}>링크 보내기</Text>
                </Pressable>
                <Pressable style={[styles.btn, { flex: 1, marginTop: 0 }]} onPress={copy}>
                  <Text style={styles.btnText}>{copied ? '복사됨 ✓' : '링크 복사'}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {config.mode === 'sheet' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>보안</Text>
              <Text style={styles.cardSub}>
                휴대폰을 다른 사람에게 빌려줄 때는 PIN을 지워 두세요. 다음에 열 때 PIN을 다시 물어봐요. PIN을 바꾸려면 Apps Script
                스크립트 속성의 PIN 값을 고치면 돼요.
              </Text>
              <Pressable style={styles.btn} onPress={onForgetPin}>
                <Text style={styles.btnText}>이 휴대폰에서 PIN 지우기</Text>
              </Pressable>
              <Pressable style={styles.btn} onPress={() => setShowGuide((v) => !v)}>
                <Text style={styles.btnText}>{showGuide ? '시트 코드 업데이트 방법 닫기' : '시트 코드 업데이트 방법'}</Text>
              </Pressable>
              {showGuide && (
                <View style={{ marginTop: 12 }}>
                  <ScriptGuide />
                </View>
              )}
            </View>
          )}

          <Pressable
            style={[styles.btn, { marginTop: 4 }, confirm && { backgroundColor: colors.expense }]}
            onPress={() => (confirm ? onDisconnect() : setConfirm(true))}
          >
            <Text style={[styles.btnText, { color: confirm ? '#fff' : colors.expense }]}>
              {confirm ? '한 번 더 누르면 연결이 해제돼요' : '연결 해제'}
            </Text>
          </Pressable>
          <Text style={styles.note}>연결을 해제해도 구글시트의 내용은 그대로 남아 있어요.</Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.card,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  done: { fontSize: 16, color: colors.primary, fontWeight: '700', width: 40, textAlign: 'right' },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 18 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  cardSub: { fontSize: 14, color: colors.sub, marginTop: 4, lineHeight: 20 },
  btn: { marginTop: 12, backgroundColor: colors.bg, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  btnPrimary: { backgroundColor: colors.primary },
  btnText: { fontSize: 15, fontWeight: '600', color: colors.text },
  note: { fontSize: 13, color: colors.sub, textAlign: 'center' },
});

import { type ReactNode, useEffect, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Txt from './Txt';
import { colors, radius } from '../theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

/** 웹(아이폰 홈 화면 앱): 키보드가 올라오면 가려지는 높이와 남은 화면 높이 */
function useKeyboard(active: boolean) {
  const [kb, setKb] = useState({ inset: 0, height: 0 });
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => {
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      setKb(inset > 80 ? { inset, height: vv.height } : { inset: 0, height: 0 });
    };
    update();
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, [active]);
  return kb;
}

/** 입력칸을 누르면 그 칸이 보이게 (웹) */
export function revealOnFocus(e: { target?: unknown; nativeEvent?: { target?: unknown } }) {
  if (Platform.OS !== 'web') return;
  const el = (e?.target ?? e?.nativeEvent?.target) as HTMLElement | undefined;
  if (el && typeof el.scrollIntoView === 'function') setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
}

/** 아래에서 올라오는 선택창 */
export default function Sheet({ visible, onClose, title, children }: Props) {
  const insets = useSafeAreaInsets();
  const kb = useKeyboard(visible);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.sheet, { paddingBottom: kb.inset ? 12 : Math.max(insets.bottom, 16) + 8 }, kb.inset ? { bottom: kb.inset, maxHeight: kb.height - 24 } : null]}>
        <View style={styles.grip} />
        {!!title && (
          <Txt v="heading" style={{ marginBottom: 12, paddingHorizontal: 4 }}>
            {title}
          </Txt>
        )}
        {children}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '85%',
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: 20,
    paddingTop: 10,
    maxWidth: 560,
    alignSelf: 'center',
    width: '100%',
  },
  grip: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.fillStrong, marginBottom: 14 },
});

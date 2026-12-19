import { type ReactNode, useEffect, useRef, useState } from 'react';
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

/**
 * 웹(아이폰 홈 화면 앱): 창 안의 입력칸을 누르면 창을 화면 위쪽으로 올림.
 * 아이폰은 키보드 높이를 알려 주지 않을 때가 있어서, 키보드 위치 대신 '입력 중인지'로 판단해요.
 */
function useTyping(active: boolean, ref: { current: unknown }) {
  const [typing, setTyping] = useState(false);
  const [room, setRoom] = useState(0); // 키보드 위로 남은 높이 (알 수 있을 때만)
  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const isField = (el: Element | null) => !!el && /^(INPUT|TEXTAREA)$/.test(el.tagName);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      clearTimeout(timer);
      // 칸을 옮겨 다닐 때 깜빡이지 않게 조금 기다렸다가 확인
      timer = setTimeout(() => {
        const node = ref.current as HTMLElement | null; // 창이 늦게 그려져도 되게 확인할 때 찾음
        const el = document.activeElement;
        setTyping(isField(el) && !!node && typeof node.contains === 'function' && node.contains(el));
      }, 60);
    };
    const vv = window.visualViewport;
    const measure = () => setRoom(vv && window.innerHeight - vv.height > 80 ? vv.height : 0);
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    vv?.addEventListener('resize', measure);
    vv?.addEventListener('resize', check);
    measure();
    // 창이 열리자마자 첫 칸에 자동으로 커서가 가는 경우(autoFocus): 그 순간은 위 감시가 붙기 전이라 직접 확인
    check();
    const late = setTimeout(check, 350);
    return () => {
      clearTimeout(late);
      vv?.removeEventListener('resize', check);
      clearTimeout(timer);
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
      vv?.removeEventListener('resize', measure);
      setTyping(false); // 다시 열 때는 아래에서 시작
    };
  }, [active, ref]);
  return { typing: active && typing, room };
}

/** 입력칸을 누르면 그 칸이 보이게 (웹) */
export function revealOnFocus(e: { target?: unknown; nativeEvent?: { target?: unknown } }) {
  if (Platform.OS !== 'web') return;
  const el = (e?.target ?? e?.nativeEvent?.target) as HTMLElement | undefined;
  if (el && typeof el.scrollIntoView === 'function') setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 350);
}

/** 아래에서 올라오는 선택창 */
export default function Sheet({ visible, onClose, title, children }: Props) {
  const insets = useSafeAreaInsets();
  const ref = useRef<unknown>(null);
  const kb = useTyping(visible, ref);
  // 입력 중: 화면 위쪽에 붙이고 높이는 키보드 위 공간만큼 (모르면 화면의 절반)
  const top = insets.top + 8;
  const typingStyle = kb.typing
    ? {
        top,
        bottom: 'auto' as const,
        borderRadius: radius.xl,
        paddingBottom: 12,
        maxHeight: (kb.room ? kb.room : (typeof window !== 'undefined' ? window.innerHeight : 800) * 0.5) - top - 8,
      }
    : null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View ref={ref as never} style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }, typingStyle]}>
        {!kb.typing && <View style={styles.grip} />}
        {!!title && !kb.typing && (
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

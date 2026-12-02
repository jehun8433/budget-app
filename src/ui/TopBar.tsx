import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';

export const goBack = (fallback: string = '/') => (router.canGoBack() ? router.back() : router.replace(fallback as never));

/** 화면 위 막대: ‹ 뒤로 · 제목 · 오른쪽 */
export default function TopBar({ title, close, onBack, right, bg = 'transparent' }: { title?: string; close?: boolean; onBack?: () => void; right?: ReactNode; bg?: string }) {
  return (
    <View style={[styles.bar, { backgroundColor: bg }]}>
      <Pressy onPress={onBack ?? (() => goBack())} hitSlop={10} style={styles.side}>
        <Ionicons name={close ? 'close' : 'chevron-back'} size={26} color={colors.text} />
      </Pressy>
      <Txt v="subhead" weight="700" numberOfLines={1}>
        {title}
      </Txt>
      <View style={[styles.side, { alignItems: 'flex-end' }]}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, height: 52 },
  side: { minWidth: 40, height: 40, justifyContent: 'center' },
});

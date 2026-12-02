import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';

interface Props {
  left?: ReactNode;
  title: string;
  titleColor?: string;
  sub?: string;
  right?: ReactNode;
  rightText?: string;
  rightSub?: string;
  rightColor?: string;
  onPress?: () => void;
  chevron?: boolean;
}

/** 목록 한 줄: 아이콘 · 제목/부제 · 오른쪽 금액 */
export default function ListRow({ left, title, titleColor, sub, right, rightText, rightSub, rightColor = colors.text, onPress, chevron }: Props) {
  return (
    <Pressy onPress={onPress} disabled={!onPress} scale={0.985} style={styles.row} pressedStyle={styles.pressed}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="body" weight="600" numberOfLines={1} color={titleColor}>
          {title}
        </Txt>
        {!!sub && (
          <Txt v="caption" color={colors.text3} numberOfLines={1} style={{ marginTop: 2 }}>
            {sub}
          </Txt>
        )}
      </View>
      {right}
      {!!rightText && (
        <View style={{ alignItems: 'flex-end' }}>
          <Txt v="body" weight="700" color={rightColor} num>
            {rightText}
          </Txt>
          {!!rightSub && (
            <Txt v="caption" color={colors.text3} style={{ marginTop: 2 }}>
              {rightSub}
            </Txt>
          )}
        </View>
      )}
      {chevron && (
        <Txt v="heading" color={colors.text4} style={{ marginLeft: -4 }}>
          ›
        </Txt>
      )}
    </Pressy>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 14 },
  pressed: { backgroundColor: colors.fill },
});

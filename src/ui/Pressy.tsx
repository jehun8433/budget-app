import { Platform, Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';

interface Props extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
  scale?: number;
  haptic?: boolean;
}

/** 누르면 살짝 줄어드는 버튼 바탕 */
export default function Pressy({ style, pressedStyle, scale = 0.97, haptic, onPress, ...rest }: Props) {
  return (
    <Pressable
      {...rest}
      onPress={(e) => {
        if (haptic && Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
        onPress?.(e);
      }}
      style={({ pressed }) => [style, pressed && !rest.disabled && [{ transform: [{ scale }] }, pressedStyle]]}
    />
  );
}

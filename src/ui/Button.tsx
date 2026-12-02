import { ActivityIndicator, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors, radius } from '../theme';

interface Props {
  title: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'lg' | 'md' | 'sm';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const KIND = {
  primary: { bg: colors.primary, fg: '#fff', pressed: colors.primaryPressed },
  secondary: { bg: colors.fill, fg: colors.text2, pressed: colors.fillStrong },
  danger: { bg: colors.redSoft, fg: colors.red, pressed: '#FCDDE0' },
  ghost: { bg: 'transparent', fg: colors.text3, pressed: colors.fill },
};

export default function Button({ title, onPress, kind = 'primary', size = 'lg', disabled, loading, style }: Props) {
  const k = KIND[kind];
  const h = size === 'lg' ? 56 : size === 'md' ? 48 : 38;
  return (
    <Pressy
      onPress={onPress}
      disabled={disabled || loading}
      haptic
      style={[styles.base, { height: h, backgroundColor: k.bg, opacity: disabled ? 0.4 : 1 }, size === 'sm' && styles.sm, style]}
      pressedStyle={{ backgroundColor: k.pressed }}
    >
      {loading ? (
        <ActivityIndicator color={k.fg} />
      ) : (
        <Txt v={size === 'sm' ? 'label' : 'subhead'} weight="700" color={k.fg}>
          {title}
        </Txt>
      )}
    </Pressy>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  sm: { borderRadius: radius.sm, paddingHorizontal: 14 },
});

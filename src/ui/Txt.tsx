import { Text, type TextProps, type TextStyle } from 'react-native';
import { colors, font } from '../theme';

const VARIANTS = {
  display: { fontSize: 32, fontWeight: '800', letterSpacing: -0.8, lineHeight: 40 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5, lineHeight: 32 },
  heading: { fontSize: 19, fontWeight: '700', letterSpacing: -0.3, lineHeight: 26 },
  subhead: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2, lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '500', lineHeight: 23 },
  label: { fontSize: 14, fontWeight: '500', lineHeight: 20 },
  caption: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  tiny: { fontSize: 11, fontWeight: '600', lineHeight: 14 },
} satisfies Record<string, TextStyle>;

export type TxtVariant = keyof typeof VARIANTS;

interface Props extends TextProps {
  v?: TxtVariant;
  color?: string;
  weight?: TextStyle['fontWeight'];
  align?: TextStyle['textAlign'];
  num?: boolean; // 숫자 폭 고정
}

/** 앱 전체 글자 컴포넌트 (Pretendard + 크기 체계) */
export default function Txt({ v = 'body', color = colors.text, weight, align, num, style, ...rest }: Props) {
  return (
    <Text
      {...rest}
      style={[
        VARIANTS[v],
        { color, fontFamily: font },
        weight ? { fontWeight: weight } : null,
        align ? { textAlign: align } : null,
        num ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
    />
  );
}

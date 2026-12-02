import { View } from 'react-native';
import Txt from './Txt';
import { categoryIcon, colors } from '../theme';

export default function CategoryIcon({ major, size = 42 }: { major: string; size?: number }) {
  const { emoji, tint } = categoryIcon(major);
  const isLetter = emoji.length === 1 && /[가-힣A-Za-z0-9]/.test(emoji);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
      <Txt style={{ fontSize: size * 0.46, lineHeight: size * 0.6 }} weight="700" color={colors.text2}>
        {isLetter ? emoji : emoji}
      </Txt>
    </View>
  );
}

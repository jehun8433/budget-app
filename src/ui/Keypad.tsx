import { StyleSheet, View } from 'react-native';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'];

/** 금액 입력 숫자 키패드 (휴대폰 키보드 없이) */
export default function Keypad({ value, onChange, max = 99_999_999_999 }: { value: number; onChange: (v: number) => void; max?: number }) {
  const press = (k: string) => {
    if (k === '⌫') return onChange(Math.floor(value / 10));
    const next = Number(String(value || '') + k);
    if (next <= max) onChange(next);
  };
  return (
    <View style={styles.grid}>
      {KEYS.map((k) => (
        <Pressy
          key={k}
          haptic
          scale={0.92}
          onPress={() => press(k)}
          onLongPress={k === '⌫' ? () => onChange(0) : undefined}
          style={styles.key}
          pressedStyle={{ backgroundColor: colors.fill }}
        >
          <Txt style={{ fontSize: 26, lineHeight: 32 }} weight="600" color={colors.text}>
            {k}
          </Txt>
        </Pressy>
      ))}
    </View>
  );
}

/** 금액 빠른 추가 버튼 */
export function QuickAdd({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const items: [string, number][] = [
    ['+1천', 1000],
    ['+1만', 10000],
    ['+5만', 50000],
    ['+10만', 100000],
  ];
  return (
    <View style={styles.quick}>
      {items.map(([label, n]) => (
        <Pressy key={label} haptic onPress={() => onChange(value + n)} style={styles.quickBtn} pressedStyle={{ backgroundColor: colors.fillStrong }}>
          <Txt v="label" weight="600" color={colors.text2}>
            {label}
          </Txt>
        </Pressy>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  key: { width: '33.333%', height: 58, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  quick: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginBottom: 8 },
  quickBtn: { paddingHorizontal: 14, height: 34, borderRadius: 17, backgroundColor: colors.fill, justifyContent: 'center' },
});

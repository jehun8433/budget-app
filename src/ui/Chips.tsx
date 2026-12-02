import { StyleSheet, View } from 'react-native';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';

interface Props {
  items: string[];
  value: string;
  onChange: (v: string) => void;
}

/** 선택 칩 (선택되면 진한 배경) */
export default function Chips({ items, value, onChange }: Props) {
  return (
    <View style={styles.wrap}>
      {items.map((it) => {
        const active = it === value;
        return (
          <Pressy key={it} haptic onPress={() => onChange(it)} style={[styles.chip, active && styles.active]}>
            <Txt v="label" weight={active ? '700' : '500'} color={active ? '#fff' : colors.text2}>
              {it}
            </Txt>
          </Pressy>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, justifyContent: 'center', borderRadius: 19, backgroundColor: colors.fill },
  active: { backgroundColor: colors.text },
});

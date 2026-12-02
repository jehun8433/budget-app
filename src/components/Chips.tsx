import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

interface Props {
  items: string[];
  value: string;
  onChange: (v: string) => void;
  accent?: string;
}

export default function Chips({ items, value, onChange, accent = colors.primary }: Props) {
  return (
    <View style={styles.wrap}>
      {items.map((it) => {
        const active = it === value;
        return (
          <Pressable
            key={it}
            onPress={() => onChange(it)}
            style={[styles.chip, active && { borderColor: accent, backgroundColor: accent + '14' }]}
          >
            <Text style={[styles.text, active && { color: accent, fontWeight: '700' }]}>{it}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  text: { fontSize: 14, color: colors.text },
});

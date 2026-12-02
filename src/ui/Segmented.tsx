import { StyleSheet, View } from 'react-native';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';

export default function Segmented<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.wrap}>
      {items.map(([k, label]) => {
        const active = k === value;
        return (
          <Pressy key={k} haptic scale={1} onPress={() => onChange(k)} style={[styles.item, active && styles.active]}>
            <Txt v="label" weight={active ? '700' : '500'} color={active ? colors.text : colors.text3}>
              {label}
            </Txt>
          </Pressy>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', backgroundColor: colors.fill, borderRadius: 12, padding: 3 },
  item: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  active: { backgroundColor: colors.bg, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
});

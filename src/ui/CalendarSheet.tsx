import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Sheet from './Sheet';
import Pressy from './Pressy';
import Txt from './Txt';
import { colors } from '../theme';
import { parseDate, toDateString } from '../utils';

const WD = ['일', '월', '화', '수', '목', '금', '토'];

interface Props {
  visible: boolean;
  value: string;
  onClose: () => void;
  onPick: (d: string) => void;
}

export default function CalendarSheet({ visible, value, onClose, onPick }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      {visible && <Calendar key={value} value={value} onPick={(d) => { onPick(d); onClose(); }} />}
    </Sheet>
  );
}

function Calendar({ value, onPick }: { value: string; onPick: (d: string) => void }) {
  const sel = parseDate(value);
  const [cursor, setCursor] = useState(new Date(sel.getFullYear(), sel.getMonth(), 1));
  const today = toDateString(new Date());
  const y = cursor.getFullYear();
  const m = cursor.getMonth();
  const first = new Date(y, m, 1).getDay();
  const days = new Date(y, m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);

  return (
    <View>
      <View style={styles.head}>
        <Pressy onPress={() => setCursor(new Date(y, m - 1, 1))} style={styles.nav} hitSlop={8}>
          <Txt v="title" color={colors.text3}>‹</Txt>
        </Pressy>
        <Txt v="heading">
          {y}년 {m + 1}월
        </Txt>
        <Pressy onPress={() => setCursor(new Date(y, m + 1, 1))} style={styles.nav} hitSlop={8}>
          <Txt v="title" color={colors.text3}>›</Txt>
        </Pressy>
      </View>
      <View style={styles.grid}>
        {WD.map((w, i) => (
          <View key={w} style={styles.cell}>
            <Txt v="caption" color={i === 0 ? colors.red : colors.text3}>
              {w}
            </Txt>
          </View>
        ))}
        {cells.map((d, i) => {
          if (!d) return <View key={i} style={styles.cell} />;
          const ds = toDateString(new Date(y, m, d));
          const active = ds === value;
          const isToday = ds === today;
          return (
            <View key={i} style={styles.cell}>
              <Pressy haptic onPress={() => onPick(ds)} style={[styles.day, active && styles.dayActive]}>
                <Txt v="body" weight={active || isToday ? '700' : '500'} color={active ? '#fff' : isToday ? colors.primary : i % 7 === 0 ? colors.red : colors.text}>
                  {d}
                </Txt>
              </Pressy>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  nav: { paddingHorizontal: 12, paddingVertical: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: '14.2857%', height: 46, alignItems: 'center', justifyContent: 'center' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  dayActive: { backgroundColor: colors.primary },
});

import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { SERIES } from './palette';

/** 100% 가로 막대: 조각 사이 2px 틈, 양 끝만 둥글게 */
export default function StackBar({ values, height = 16 }: { values: number[]; height?: number }) {
  const [w, setW] = useState(0);
  const total = values.reduce((s, v) => s + v, 0) || 1;
  const gap = 2;
  const usable = w - gap * (values.length - 1);
  const widths = values.map((v) => Math.max(1, (v / total) * usable));
  const starts = widths.map((_, i) => widths.slice(0, i).reduce((s, x) => s + x + gap, 0));
  const r = Math.min(4, height / 2);
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {values.map((_, i) => {
            const segW = widths[i];
            const x0 = starts[i];
            const first = i === 0;
            const last = i === values.length - 1;
            if (!first && !last) return <Rect key={i} x={x0} y={0} width={segW} height={height} fill={SERIES[i % SERIES.length]} />;
            // 바깥쪽 끝만 둥글게
            const rl = first ? r : 0;
            const rr = last ? r : 0;
            const d = `M${x0 + rl},0 L${x0 + segW - rr},0 Q${x0 + segW},0 ${x0 + segW},${rr} L${x0 + segW},${height - rr} Q${x0 + segW},${height} ${x0 + segW - rr},${height} L${x0 + rl},${height} Q${x0},${height} ${x0},${height - rl} L${x0},${rl} Q${x0},0 ${x0 + rl},0 Z`;
            return <Path key={i} d={d} fill={SERIES[i % SERIES.length]} />;
          })}
        </Svg>
      )}
    </View>
  );
}

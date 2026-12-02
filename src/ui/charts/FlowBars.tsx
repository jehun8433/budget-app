import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import { AXIS_TEXT, GRID, SERIES } from './palette';
import { font } from '../../theme';
import { shortWon } from '../../selectors';

export interface FlowBar {
  label: string;
  values: number[]; // 시리즈 순서대로 (수입, 지출)
}

/** 위쪽만 둥근 막대 (기준선 쪽은 각짐) */
export function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, h, w / 2);
  const b = y + h;
  return `M${x},${b} L${x},${y + rr} Q${x},${y} ${x + rr},${y} L${x + w - rr},${y} Q${x + w},${y} ${x + w},${y + rr} L${x + w},${b} Z`;
}

const niceMax = (v: number) => {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
};

/** 달별 막대 묶음 (시리즈 2~3개). 누르면 그 달을 고름 */
export default function FlowBars({ data, selected, onSelect, height = 190 }: { data: FlowBar[]; selected: number; onSelect: (i: number) => void; height?: number }) {
  const [w, setW] = useState(0);
  const left = 40;
  const top = 8;
  const bottom = 24;
  const plotH = height - top - bottom;
  const max = niceMax(Math.max(1, ...data.flatMap((d) => d.values)));
  const ticks = [0, max / 2, max];
  const band = data.length ? (w - left) / data.length : 0;
  const nSeries = data[0]?.values.length ?? 1;
  const barW = Math.min(24, Math.max(6, (band * 0.7 - 2 * (nSeries - 1)) / nSeries));
  const groupW = barW * nSeries + 2 * (nSeries - 1);
  const yOf = (v: number) => top + plotH - (v / max) * plotH;

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {ticks.map((t) => (
            <Line key={t} x1={left} x2={w} y1={yOf(t)} y2={yOf(t)} stroke={GRID} strokeWidth={1} />
          ))}
          {ticks.map((t) => (
            <SvgText key={`l${t}`} x={left - 6} y={yOf(t) + 4} fontSize={11} fill={AXIS_TEXT} textAnchor="end" fontFamily={font}>
              {t === 0 ? '0' : shortWon(t)}
            </SvgText>
          ))}
          {data.map((d, i) => {
            const gx = left + band * i + (band - groupW) / 2;
            const dim = i !== selected;
            return d.values.map((v, k) => (
              <Path key={`${i}-${k}`} d={barPath(gx + k * (barW + 2), yOf(v), barW, plotH + top - yOf(v))} fill={SERIES[k]} opacity={dim ? 0.35 : 1} />
            ));
          })}
          {data.map((d, i) => (
            <SvgText
              key={`x${i}`}
              x={left + band * i + band / 2}
              y={height - 6}
              fontSize={12}
              fill={i === selected ? '#191C22' : AXIS_TEXT}
              fontWeight={i === selected ? '700' : '500'}
              textAnchor="middle"
              fontFamily={font}
            >
              {d.label}
            </SvgText>
          ))}
        </Svg>
      )}
      {/* 누르는 영역 (막대보다 넓게) */}
      <View style={{ position: 'absolute', left, right: 0, top: 0, bottom: 0, flexDirection: 'row' }}>
        {data.map((d, i) => (
          <Pressable key={i} style={{ flex: 1 }} onPress={() => onSelect(i)} accessibilityLabel={`${d.label} 보기`} />
        ))}
      </View>
    </View>
  );
}

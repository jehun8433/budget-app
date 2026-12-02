import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { AXIS_TEXT, GRID, SERIES } from './palette';
import { font } from '../../theme';
import { shortWon } from '../../selectors';

export interface TrendPoint {
  key: number; // 연*12+월 (가로 위치)
  label: string;
  value: number;
}

/** 총자금 추이: 선 + 옅은 면, 목표선, 예측(점선). 점을 누르면 값 */
export default function TrendLine({
  points,
  target,
  targetLabel,
  forecast,
  selected,
  onSelect,
  height = 200,
}: {
  points: TrendPoint[];
  target: number | null;
  targetLabel?: string;
  forecast?: TrendPoint | null; // 예측 끝점 (점선으로 이음)
  selected: number;
  onSelect: (i: number) => void;
  height?: number;
}) {
  const [w, setW] = useState(0);
  const left = 44;
  const right = 14;
  const top = 18;
  const bottom = 22;
  const plotH = height - top - bottom;
  const all = [...points.map((p) => p.value), ...(target !== null ? [target] : []), ...(forecast ? [forecast.value] : [])];
  const lo0 = Math.min(...all);
  const hi0 = Math.max(...all);
  // 눈금은 딱 떨어지는 값으로 (예: 1억, 1.2억, 1.4억 …)
  const raw = ((hi0 - lo0) * 1.2 || hi0 * 0.1 || 1) / 3;
  const p10 = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * p10).find((x) => x >= raw) ?? 10 * p10;
  const lo = Math.max(0, Math.floor((lo0 - step * 0.2) / step) * step);
  const hi = Math.ceil((hi0 + step * 0.2) / step) * step;
  const k0 = points[0]?.key ?? 0;
  const k1 = Math.max(forecast?.key ?? 0, points[points.length - 1]?.key ?? 1, k0 + 1);
  const xOf = (k: number) => left + ((k - k0) / (k1 - k0)) * (w - left - right);
  const yOf = (v: number) => top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.key)},${yOf(p.value)}`).join(' ');
  const area = points.length ? `${line} L${xOf(points[points.length - 1].key)},${top + plotH} L${xOf(points[0].key)},${top + plotH} Z` : '';
  const last = points[points.length - 1];
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) ticks.push(t);

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 && points.length > 0 && (
        <Svg width={w} height={height}>
          {ticks.map((t, i) => (
            <Line key={i} x1={left} x2={w - right} y1={yOf(t)} y2={yOf(t)} stroke={GRID} strokeWidth={1} />
          ))}
          {ticks.map((t, i) => (
            <SvgText key={`t${i}`} x={left - 6} y={yOf(t) + 4} fontSize={11} fill={AXIS_TEXT} textAnchor="end" fontFamily={font}>
              {shortWon(t)}
            </SvgText>
          ))}
          {target !== null && (
            <>
              <Line x1={left} x2={w - right} y1={yOf(target)} y2={yOf(target)} stroke="#4B5563" strokeWidth={1} />
              <SvgText x={w - right} y={yOf(target) - 6} fontSize={11} fill="#4B5563" textAnchor="end" fontFamily={font} fontWeight="600">
                {targetLabel ?? '목표'} {shortWon(target)}
              </SvgText>
            </>
          )}
          <Path d={area} fill={SERIES[0]} opacity={0.1} />
          {forecast && last && (
            <Line x1={xOf(last.key)} y1={yOf(last.value)} x2={xOf(forecast.key)} y2={yOf(forecast.value)} stroke={SERIES[0]} strokeWidth={2} strokeDasharray="4 4" strokeLinecap="round" opacity={0.7} />
          )}
          <Path d={line} stroke={SERIES[0]} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <Circle key={p.key} cx={xOf(p.key)} cy={yOf(p.value)} r={i === selected ? 6 : 4} fill={SERIES[0]} stroke="#FFFFFF" strokeWidth={2} />
          ))}
          {points.map((p, i) =>
            i === 0 || i === points.length - 1 || i === selected ? (
              <SvgText key={`x${p.key}`} x={xOf(p.key)} y={height - 5} fontSize={11} fill={i === selected ? '#191C22' : AXIS_TEXT} textAnchor="middle" fontFamily={font}>
                {p.label}
              </SvgText>
            ) : null,
          )}
        </Svg>
      )}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}>
        {w > 0 &&
          points.map((p, i) => (
            <Pressable
              key={p.key}
              onPress={() => onSelect(i)}
              accessibilityLabel={`${p.label} 보기`}
              style={{ position: 'absolute', left: xOf(p.key) - 18, top: yOf(p.value) - 18, width: 36, height: 36 }}
            />
          ))}
      </View>
    </View>
  );
}

import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { glucoseBand, HIGH_MGDL, LOW_MGDL } from '../domain/glucose';
import { formatGlucose } from '../domain/units';
import type { GlucoseUnit } from '../domain/types';
import { useColors } from './theme';

export interface GlucosePoint {
  minutesAfterMeal: number;
  mgdl: number;
}

const W = 320;
const H = 120;
const PAD_X = 28;
const PAD_Y = 14;
const HOURS = 3;

/**
 * Glucose in the 3 hours after a meal. Today: manual points (before, ~2 h). Later: a CGM curve.
 * Time runs right-to-left to match Hebrew reading order. The target band is shaded.
 */
export function MealResponseChart({ points, unit, label }: { points: GlucosePoint[]; unit: GlucoseUnit; label: string }) {
  const c = useColors();
  const values = points.map((p) => p.mgdl);
  const yMin = Math.min(LOW_MGDL - 20, ...values) - 10;
  const yMax = Math.max(HIGH_MGDL + 20, ...values) + 10;
  const x = (min: number) => W - PAD_X - (min / (HOURS * 60)) * (W - 2 * PAD_X);
  const y = (v: number) => PAD_Y + (1 - (v - yMin) / (yMax - yMin)) * (H - 2 * PAD_Y);
  const sorted = [...points].sort((a, b) => a.minutesAfterMeal - b.minutesAfterMeal);
  const d = sorted.map((p, i) => `${i ? 'L' : 'M'}${x(p.minutesAfterMeal).toFixed(1)},${y(p.mgdl).toFixed(1)}`).join(' ');
  const color = (v: number) => {
    const b = glucoseBand(v);
    return b === 'in_range' ? c.inRange : b === 'high' ? c.high : c.low;
  };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Rect x={PAD_X} y={y(HIGH_MGDL)} width={W - 2 * PAD_X} height={y(LOW_MGDL) - y(HIGH_MGDL)} fill={c.rangeBand} />
        <Line x1={PAD_X} x2={W - PAD_X} y1={y(LOW_MGDL)} y2={y(LOW_MGDL)} stroke={c.low} strokeWidth={1} strokeDasharray="3 4" />
        {[0, 1, 2, 3].map((h) => (
          <SvgText key={h} x={x(h * 60)} y={H - 1} fontSize={10} fill={c.textSecondary} textAnchor="middle">
            {h === 0 ? 'ארוחה' : `${h} ש׳`}
          </SvgText>
        ))}
        {sorted.length > 1 ? <Path d={d} stroke={c.text} strokeOpacity={0.55} strokeWidth={2} fill="none" strokeDasharray={sorted.length === 2 ? '5 5' : undefined} /> : null}
        {sorted.map((p) => (
          <Circle key={p.minutesAfterMeal} cx={x(p.minutesAfterMeal)} cy={y(p.mgdl)} r={5} fill={color(p.mgdl)} />
        ))}
        {sorted.map((p) => (
          <SvgText key={`t${p.minutesAfterMeal}`} x={x(p.minutesAfterMeal)} y={y(p.mgdl) - 9} fontSize={11} fontWeight="600" fill={c.text} textAnchor="middle">
            {formatGlucose(p.mgdl, unit)}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}

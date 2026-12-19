import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { glucoseBand, HIGH_MGDL, LOW_MGDL } from '../domain/glucose';
import type { CurvePoint } from '../domain/glucoseCurve';
import { formatGlucose } from '../domain/units';
import type { GlucoseUnit } from '../domain/types';
import { bandRuns, smoothPath, type XY } from './curve';
import { useColors } from './theme';
import { fontFamily } from './tokens';

const HOURS = 3;

/**
 * Glucose from 15 min before a meal to 3 h after. Time runs right-to-left (Hebrew reading order).
 * The line is colored by range (also carried by the labels and the band), the peak is marked.
 */
export function ResponseChart({ points, unit, label, height = 132, compact }: { points: CurvePoint[]; unit: GlucoseUnit; label: string; height?: number; compact?: boolean }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const padX = 10;
  const padTop = 18;
  const padBottom = compact ? 6 : 20;
  const values = points.map((p) => p.mgdl);
  const yMin = Math.min(55, ...values) - 5;
  const yMax = Math.max(220, ...values) + 10;
  const x = (min: number) => w - padX - ((min + 15) / (HOURS * 60 + 15)) * (w - 2 * padX);
  const y = (v: number) => padTop + (1 - (v - yMin) / (yMax - yMin)) * (height - padTop - padBottom);
  const color = { low: c.low, in_range: c.inRange, high: c.high };
  const xy: XY[] = points.map((p) => ({ x: x(p.minutes), y: y(p.mgdl), v: p.mgdl }));
  const isCgm = points.length > 3;
  const after = points.filter((p) => p.minutes >= 0);
  const peak = after.reduce<CurvePoint | null>((m, p) => (!m || p.mgdl > m.mgdl ? p : m), null);

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, direction: 'ltr' }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Rect x={padX} y={y(HIGH_MGDL)} width={w - 2 * padX} height={y(LOW_MGDL) - y(HIGH_MGDL)} fill={c.rangeBand} rx={6} />
          <Line x1={x(0)} x2={x(0)} y1={padTop - 6} y2={height - padBottom} stroke={c.separator} strokeWidth={1} strokeDasharray="2 4" />
          {!compact
            ? [0, 1, 2, 3].map((h) => (
                <SvgText fontFamily={fontFamily} key={h} x={x(h * 60)} y={height - 4} fontSize={10} fill={c.textSecondary} textAnchor="middle">
                  {h === 0 ? 'ארוחה' : `${h} ש׳`}
                </SvgText>
              ))
            : null}
          {isCgm
            ? bandRuns(xy).map((r, i) => <Path key={i} d={smoothPath(r.pts)} stroke={color[r.band]} strokeWidth={2.5} fill="none" strokeLinecap="round" />)
            : xy.length > 1
              ? <Path d={smoothPath(xy)} stroke={c.textSecondary} strokeWidth={2} strokeDasharray="4 5" fill="none" />
              : null}
          {!isCgm
            ? xy.map((p, i) => <Circle key={i} cx={p.x} cy={p.y} r={5} fill={color[glucoseBand(p.v) === 'very_low' ? 'low' : (glucoseBand(p.v) as 'low' | 'in_range' | 'high')]} />)
            : null}
          {peak ? (
            <>
              <Circle cx={x(peak.minutes)} cy={y(peak.mgdl)} r={4.5} fill={c.surface} stroke={c.text} strokeWidth={2} />
              <SvgText fontFamily={fontFamily} x={x(peak.minutes)} y={y(peak.mgdl) - 8} fontSize={11} fontWeight="600" fill={c.text} textAnchor="middle">
                {formatGlucose(peak.mgdl, unit)}
              </SvgText>
            </>
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}

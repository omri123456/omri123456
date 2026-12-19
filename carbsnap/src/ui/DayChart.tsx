import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { HIGH_MGDL, LOW_MGDL } from '../domain/glucose';
import type { GlucoseReading, GlucoseUnit, Meal } from '../domain/types';
import { bandRuns, smoothPath, type XY } from './curve';
import { useColors } from './theme';
import { fontFamily } from './tokens';

/** Today's glucose from midnight, with a marker and carb count at each meal. Time runs right-to-left. */
export function DayChart({ readings, meals, dayStart, now, unit, height = 150 }: { readings: GlucoseReading[]; meals: Meal[]; dayStart: Date; now: Date; unit: GlucoseUnit; height?: number }) {
  const c = useColors();
  const [w, setW] = useState(0);
  const padX = 6;
  const padTop = 26;
  const padBottom = 20;
  const t0 = dayStart.getTime();
  const span = 24 * 3600 * 1000;
  const pts = readings.filter((r) => {
    const t = new Date(r.at).getTime();
    return t >= t0 && t <= now.getTime();
  });
  const yMin = 40;
  const yMax = Math.max(250, ...pts.map((p) => p.mgdl)) + 10;
  const x = (t: number) => w - padX - ((t - t0) / span) * (w - 2 * padX);
  const y = (v: number) => padTop + (1 - (v - yMin) / (yMax - yMin)) * (height - padTop - padBottom);
  const xy: XY[] = pts.map((r) => ({ x: x(new Date(r.at).getTime()), y: y(r.mgdl), v: r.mgdl }));
  const color = { low: c.low, in_range: c.inRange, high: c.high };
  const last = xy[xy.length - 1];
  const tir = pts.length ? Math.round((pts.filter((p) => p.mgdl >= LOW_MGDL && p.mgdl <= HIGH_MGDL).length / pts.length) * 100) : null;
  const label = `סוכר היום מחצות. ${tir != null ? `${tir}% מהזמן בטווח. ` : ''}${meals.length} ארוחות.`;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height, direction: 'ltr' }}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          <Rect x={padX} y={y(HIGH_MGDL)} width={w - 2 * padX} height={y(LOW_MGDL) - y(HIGH_MGDL)} fill={c.rangeBand} rx={6} />
          {[0, 6, 12, 18, 24].map((h) => (
            <G key={h}>
              <Line x1={x(t0 + h * 3600000)} x2={x(t0 + h * 3600000)} y1={padTop} y2={height - padBottom} stroke={c.separator} strokeWidth={0.5} />
              <SvgText fontFamily={fontFamily} x={x(t0 + h * 3600000)} y={height - 4} fontSize={10} fill={c.textSecondary} textAnchor={h === 0 ? 'end' : h === 24 ? 'start' : 'middle'}>
                {String(h % 24).padStart(2, '0')}:00
              </SvgText>
            </G>
          ))}
          <Line x1={x(now.getTime())} x2={x(now.getTime())} y1={padTop - 4} y2={height - padBottom} stroke={c.textSecondary} strokeWidth={1} strokeDasharray="2 3" />
          {bandRuns(xy).map((r, i) => (
            <Path key={i} d={smoothPath(r.pts)} stroke={color[r.band]} strokeWidth={2.5} fill="none" strokeLinecap="round" />
          ))}
          {last ? <Circle cx={last.x} cy={last.y} r={5} fill={color[bandRuns([last])[0].band]} stroke={c.surface} strokeWidth={2} /> : null}
          {meals.map((m) => {
            const mx = x(new Date(m.eatenAt).getTime());
            return (
              <G key={m.id}>
                <Line x1={mx} x2={mx} y1={padTop - 2} y2={height - padBottom} stroke={c.text} strokeOpacity={0.25} strokeWidth={1} />
                <Rect x={mx - 15} y={2} width={30} height={18} rx={9} fill={c.surfaceAlt} />
                <SvgText fontFamily={fontFamily} x={mx} y={15} fontSize={11} fontWeight="600" fill={c.text} textAnchor="middle">
                  {Math.round(m.totalCarbs)}
                </SvgText>
              </G>
            );
          })}
        </Svg>
      ) : null}
    </View>
  );
}

export function trendOf(readings: GlucoseReading[]): 'up' | 'down' | 'flat' | null {
  if (readings.length < 4) return null;
  const a = readings[readings.length - 4];
  const b = readings[readings.length - 1];
  const minutes = (new Date(b.at).getTime() - new Date(a.at).getTime()) / 60000;
  if (minutes <= 0 || minutes > 25) return null;
  const perMin = (b.mgdl - a.mgdl) / minutes;
  if (perMin > 1) return 'up';
  if (perMin < -1) return 'down';
  return 'flat';
}

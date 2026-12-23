import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import type { Daypart } from '../domain/daypart';
import { Drift } from './motion';
import { useSky } from './theme';

const LIGHTS = [
  { top: '-35%', left: '-25%', width: '95%' },
  { top: '-20%', left: '45%', width: '85%' },
  { top: '35%', left: '10%', width: '90%' },
] as const;

/** The light at this hour, behind everything else in its parent. The parent clips it. */
export function Sky({ part }: { part: Daypart }) {
  const id = useId().replace(/[^A-Za-z0-9]/g, '');
  const { tones } = useSky(part);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tones[0], overflow: 'hidden' }]}>
      {LIGHTS.map((l, i) => (
        <Drift key={i} turn={i as 0 | 1 | 2} style={{ position: 'absolute', top: l.top, left: l.left, width: l.width, aspectRatio: 1 }}>
          <Svg width="100%" height="100%" viewBox="0 0 100 100">
            <Defs>
              <RadialGradient id={`${id}${i}`} cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor={tones[i + 1]} stopOpacity={1} />
                <Stop offset="45%" stopColor={tones[i + 1]} stopOpacity={0.55} />
                <Stop offset="100%" stopColor={tones[i + 1]} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={50} cy={50} r={50} fill={`url(#${id}${i})`} />
          </Svg>
        </Drift>
      ))}
    </View>
  );
}

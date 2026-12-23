import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Text } from './Text';
import { Turn } from './motion';
import { brand } from './tokens';

/** The three arcs of the mark, as shares of the circle: a plate whose rim is divided by its carbs. */
export const ARCS = [
  { color: brand.yolk, share: 0.56 },
  { color: brand.cobalt, share: 0.26 },
  { color: brand.mint, share: 0.18 },
] as const;

const R = 38;
const W = 17;
const LEN = 2 * Math.PI * R;

/** `filled` lights that many arcs, for steps that fill the ring one by one. */
export function Mark({ size = 28, filled = 3, rest = 'rgba(128,142,184,0.28)' }: { size?: number; filled?: number; rest?: string }) {
  let from = 0;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityElementsHidden importantForAccessibility="no">
      {ARCS.map((a, i) => {
        const start = from;
        from += a.share * LEN;
        // Rounded ends stick out by half the stroke, so the gap makes room for both.
        const on = a.share * LEN - W - 5;
        return <Circle key={a.color} cx={50} cy={50} r={R} fill="none" stroke={i < filled ? a.color : rest} strokeWidth={W} strokeLinecap="round" strokeDasharray={`${on} ${LEN}`} strokeDashoffset={-(start + (W + 5) / 2)} transform="rotate(-90 50 50)" />;
      })}
    </Svg>
  );
}

export function Logo({ size = 20, color }: { size?: number; color?: string }) {
  return (
    <View accessible accessibilityLabel="CarbSnap" style={{ flexDirection: 'row', alignItems: 'center', gap: size * 0.4 }}>
      <Mark size={size * 1.25} />
      <Text style={{ fontSize: size, lineHeight: size * 1.3, fontWeight: '800', letterSpacing: -size * 0.03, writingDirection: 'ltr', ...(color ? { color } : null) }}>CarbSnap</Text>
    </View>
  );
}

/** The ring turns while something loads. */
export const Loader = ({ size = 72 }: { size?: number }) => (
  <Turn style={{ width: size, height: size }}><Mark size={size} /></Turn>
);

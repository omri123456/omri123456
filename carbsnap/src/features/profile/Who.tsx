import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useColors } from '../../ui/theme';
import { brand } from '../../ui/tokens';

/** Who keeps the diary, drawn from the ring of the logo: a large plate beside a small one, or one alone. */
export function Who({ two }: { two: boolean }) {
  const c = useColors();
  const person = (x: number, y: number, k: number, color: string) => (
    <>
      <Circle cx={x} cy={y - 13 * k} r={8 * k} fill={color} />
      <Path d={`M${x - 14 * k} ${y + 16 * k}a${14 * k} ${14 * k} 0 0 1 ${28 * k} 0z`} fill={color} />
    </>
  );
  return (
    <Svg width={84} height={84} viewBox="0 0 84 84" accessibilityElementsHidden importantForAccessibility="no">
      <Rect width={84} height={84} rx={24} fill={c.surfaceAlt} />
      {two ? <>{person(34, 42, 1.05, brand.cobalt)}{person(57, 48, 0.72, brand.yolk)}</> : person(42, 42, 1.05, brand.cobalt)}
      <Path d="M20 66h44" stroke={brand.mint} strokeWidth={6} strokeLinecap="round" />
    </Svg>
  );
}

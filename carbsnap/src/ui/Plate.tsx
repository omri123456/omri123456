import { Image, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { MealItem } from '../domain/types';
import { useDraw } from './motion';
import { usePhoto } from './Photo';
import { Text } from './Text';
import { lift, useColors } from './theme';

/** Foods with at least 1 g of carbs, richest first, with the wheat step each one gets on the plate. */
export function carbShares(items: Pick<MealItem, 'id' | 'grams' | 'carbsPer100g'>[]) {
  const withCarbs = items.map((i) => ({ id: i.id, carbs: (i.grams * i.carbsPer100g) / 100 })).filter((i) => i.carbs >= 1).sort((a, b) => b.carbs - a.carbs);
  const total = withCarbs.reduce((s, i) => s + i.carbs, 0);
  return withCarbs.map((i, k) => ({ ...i, share: i.carbs / total, step: Math.min(k, 3) }));
}

/**
 * Signature element: the meal as a plate. The rim is divided by how many carbs each food brings,
 * and the number in the middle is the total. When there is a photo it fills the plate, clear of any text, and the
 * number stands next to it instead. `bare` leaves the number out.
 */
export function Plate({ items, total, size, photoUri, label, bare }: { items: MealItem[]; total: number; size: number; photoUri?: string; label?: string; bare?: boolean }) {
  const c = useColors();
  const steps = [c.carb1, c.carb2, c.carb3, c.carb4];
  const rim = Math.max(4, size * (size > 300 ? 0.045 : 0.06));
  const r = (size - rim) / 2;
  const len = 2 * Math.PI * r;
  const shares = carbShares(items);
  // Rounded ends, like the logo, wherever every arc is long enough to have them.
  const round = size >= 110 && shares.length > 1 && shares.every((s) => s.share * len > rim * 2);
  const gap = shares.length > 1 ? (round ? rim * 1.4 : rim * 0.45) : 0;
  const drawn = useDraw(1000, size >= 110) * len;
  const src = usePhoto(photoUri);
  const inner = size - rim * 2 - Math.max(5, size * 0.035);
  const ceramic = Math.max(2, size * 0.022);
  const numSize = size * (total >= 100 ? 0.29 : 0.35);
  let offset = 0;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessible={!!label} accessibilityLabel={label}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.surfaceAlt} strokeWidth={rim} fill="none" />
        {shares.map((s) => {
          const start = offset;
          offset += s.share * len;
          return (
            <Circle key={s.id} cx={size / 2} cy={size / 2} r={r} stroke={steps[s.step]} strokeWidth={rim} fill="none"
              strokeLinecap={round ? 'round' : 'butt'} strokeDasharray={`${Math.max(0.01, Math.min(s.share * len - gap, (size >= 110 ? drawn : len) - start))} ${len}`} strokeDashoffset={-(start + (round ? gap / 2 : 0))} opacity={size < 110 || drawn > start ? 1 : 0} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          );
        })}
      </Svg>
      {src ? (
        <View style={[{ position: 'absolute', width: inner, height: inner, borderRadius: inner / 2, overflow: 'hidden', backgroundColor: '#FFFFFF', padding: ceramic }, size >= 110 && lift(c, 2)]}>
          <Image source={src} style={{ width: inner - 2 * ceramic, height: inner - 2 * ceramic, borderRadius: inner / 2 }} resizeMode="cover" accessibilityIgnoresInvertColors />
        </View>
      ) : bare ? (
        <View style={{ position: 'absolute', width: inner, height: inner, borderRadius: inner / 2, backgroundColor: c.surfaceAlt, opacity: 0.5 }} />
      ) : null}
      {src || bare ? null : <><Text numeric align="center" style={{ fontSize: numSize, lineHeight: numSize * 1.08, fontWeight: '600', letterSpacing: -numSize * 0.02, color: c.text }} maxFontSizeMultiplier={1.2}>
        {Math.round(total)}
      </Text>
      {size >= 120 ? <Text variant="footnote" align="center" tone="secondary">גרם פחמימות</Text> : null}</>}
    </View>
  );
}

/** What each colour on the rim stands for, with the carbs of every food. */
export function PlateLegend({ items, names }: { items: MealItem[]; names: (i: MealItem) => string }) {
  const c = useColors();
  const steps = [c.carb1, c.carb2, c.carb3, c.carb4];
  const step = new Map(carbShares(items).map((s) => [s.id, s.step]));
  const sorted = [...items].sort((a, b) => b.grams * b.carbsPer100g - a.grams * a.carbsPer100g);
  return (
    <View style={{ gap: 10 }}>
      {sorted.map((i) => (
        <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: step.has(i.id) ? steps[step.get(i.id)!] : c.surfaceAlt }} />
          <Text style={{ flex: 1 }} numberOfLines={1}>{names(i)}</Text>
          <Text variant="footnote" tone="secondary" numeric>{Math.round(i.grams)} ג׳</Text>
          <Text variant="headline" numeric align="left" style={{ minWidth: 28 }}>{Math.round((i.grams * i.carbsPer100g) / 100)}</Text>
        </View>
      ))}
    </View>
  );
}

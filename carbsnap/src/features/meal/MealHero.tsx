import { View } from 'react-native';
import type { MealItem } from '../../domain/types';
import { ltr } from '../../ui/bidi';
import { Plate } from '../../ui/Plate';
import { Text } from '../../ui/Text';

/** The plate, and the carbs in it: the one number everything else follows from. */
export function MealHero({ items, total, low, high, photoUri, size = 232 }: { items: MealItem[]; total: number; low: number; high: number; photoUri?: string; size?: number }) {
  const n = Math.round(total);
  const range = Math.round(low) !== Math.round(high) ? `${Math.round(low)}–${Math.round(high)}` : null;
  return (
    <View accessible accessibilityLabel={`${n} גרם פחמימות${range ? `, טווח ${Math.round(low)} עד ${Math.round(high)}` : ''}`} style={{ alignItems: 'center', gap: 10 }}>
      <Plate items={items} total={total} photoUri={photoUri} size={size} bare />
      <View>
        <Text variant="display" numeric align="center">{n}</Text>
        <Text variant="headline" align="center">גרם פחמימות</Text>
        {range ? <Text variant="subhead" tone="secondary" align="center" numeric>טווח {ltr(range)}</Text> : null}
      </View>
    </View>
  );
}

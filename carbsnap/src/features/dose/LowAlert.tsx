import { View } from 'react-native';
import type { GlucoseUnit } from '../../domain/types';
import { formatGlucose } from '../../domain/units';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

export function LowAlert({ mgdl, unit }: { mgdl: number | null; unit: GlucoseUnit }) {
  const c = useColors();
  return (
    <View accessibilityRole="alert" style={{ flexDirection: 'row', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.lowSurface }}>
      <Icon name="alert" size={26} color={c.lowText} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" tone="low">{mgdl == null ? 'סוכר נמוך' : `סוכר נמוך: ${formatGlucose(mgdl, unit)}`}</Text>
        <Text>קודם מטפלים בנמוך לפי ההנחיות שלכם. לא מזריקים עכשיו.</Text>
      </View>
    </View>
  );
}

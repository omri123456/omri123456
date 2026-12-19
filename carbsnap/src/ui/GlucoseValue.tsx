import { StyleSheet, View } from 'react-native';
import { glucoseBand, type GlucoseBand } from '../domain/glucose';
import { formatGlucose } from '../domain/units';
import type { GlucoseUnit } from '../domain/types';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { useColors } from './theme';
import { radius, space } from './tokens';

export const BAND_LABEL_HE: Record<GlucoseBand, string> = {
  very_low: 'נמוך מאוד',
  low: 'נמוך',
  in_range: 'בטווח',
  high: 'גבוה',
};

const BAND_ICON: Record<GlucoseBand, IconName> = { very_low: 'alert', low: 'alert', in_range: 'check', high: 'arrowUp' };

/** A glucose reading with its band shown as color, icon and word together. */
export function GlucoseValue({ mgdl, unit, label }: { mgdl: number | null; unit: GlucoseUnit; label: string }) {
  const c = useColors();
  if (mgdl == null) {
    return (
      <View style={styles.wrap} accessible accessibilityLabel={`${label}: לא הוזן`}>
        <Text variant="footnote" tone="secondary">{label}</Text>
        <Text variant="title2" tone="secondary">—</Text>
      </View>
    );
  }
  const band = glucoseBand(mgdl);
  const tone = band === 'in_range' ? 'inRange' : band === 'high' ? 'high' : 'low';
  const color = band === 'in_range' ? c.inRangeText : band === 'high' ? c.highText : c.lowText;
  const value = formatGlucose(mgdl, unit);
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`${label}: ${value} ${unit}, ${BAND_LABEL_HE[band]}`}>
      <Text variant="footnote" tone="secondary">{label}</Text>
      <View style={styles.row}>
        <Text variant="title2" numeric>{value}</Text>
        <View style={[styles.badge, band === 'low' || band === 'very_low' ? { backgroundColor: c.lowSurface } : null]}>
          <Icon name={BAND_ICON[band]} size={14} color={color} />
          <Text variant="caption" tone={tone}>{BAND_LABEL_HE[band]}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: space.xs, borderRadius: radius.sm },
});

import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { glucoseBand } from '../../domain/glucose';
import type { GlucoseReading, GlucoseUnit, Meal } from '../../domain/types';
import { formatGlucose } from '../../domain/units';
import { DayChart, trendOf } from '../../ui/DayChart';
import { BAND_LABEL_HE } from '../../ui/GlucoseValue';
import { Text } from '../../ui/Text';
import { lift, useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { timeLabel } from '../meal/mealView';

const TREND = { up: 'עולה', down: 'יורד', flat: 'יציב' } as const;

/** Glucose as a side note: one line, and the day's curve only on request. */
export function GlucoseStrip({ readings, meals, now, unit }: { readings: GlucoseReading[]; meals: Meal[]; now: Date; unit: GlucoseUnit }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const today = readings.filter((r) => new Date(r.at) >= dayStart && new Date(r.at) <= now);
  const latest = today[today.length - 1];
  if (!latest) return null;
  const trend = trendOf(today);
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.md }, lift(c)]}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 32 }}>
        <Text variant="subhead" tone="secondary" style={{ flex: 1 }} numeric>סוכר ב-{timeLabel(latest.at)}</Text>
        <Text variant="headline" numeric>{formatGlucose(latest.mgdl, unit)}</Text>
        <Text variant="subhead" tone="secondary">{BAND_LABEL_HE[glucoseBand(latest.mgdl)]}{trend ? `, ${TREND[trend]}` : ''}</Text>
        <Text variant="subhead" tone="action">{open ? 'סגירה' : 'גרף'}</Text>
      </Pressable>
      {open ? <DayChart readings={today} meals={meals} dayStart={dayStart} now={now} unit={unit} /> : null}
    </View>
  );
}

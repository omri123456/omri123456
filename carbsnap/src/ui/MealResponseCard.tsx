import { Image, Pressable, StyleSheet, View } from 'react-native';
import { formatCarbRange } from '../domain/carbMath';
import type { GlucoseUnit, Meal } from '../domain/types';
import { formatGlucose } from '../domain/units';
import { MealResponseChart, type GlucosePoint } from './MealResponseChart';
import { Text } from './Text';
import { useColors } from './theme';
import { radius, space } from './tokens';

export function mealPoints(meal: Meal): GlucosePoint[] {
  const pts: GlucosePoint[] = [];
  if (meal.bgBefore != null) pts.push({ minutesAfterMeal: 0, mgdl: meal.bgBefore });
  if (meal.bgAfter2h != null) {
    const mins = meal.bgAfterAt ? Math.round((new Date(meal.bgAfterAt).getTime() - new Date(meal.eatenAt).getTime()) / 60000) : 120;
    pts.push({ minutesAfterMeal: Math.min(180, Math.max(1, mins)), mgdl: meal.bgAfter2h });
  }
  return pts;
}

export function mealTitle(meal: Meal): string {
  return meal.items.map((i) => i.nameHe).join(', ') || 'ארוחה';
}

export function timeLabel(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Signature element: the meal photo above what glucose did after it. */
export function MealResponseCard({ meal, unit, onPress }: { meal: Meal; unit: GlucoseUnit; onPress?: () => void }) {
  const c = useColors();
  const range = formatCarbRange(meal.carbsLow, meal.carbsHigh);
  const pts = mealPoints(meal);
  const chartLabel =
    pts.length === 0
      ? 'אין עדיין ערכי סוכר לארוחה הזו'
      : `סוכר: ${pts.map((p) => `${p.minutesAfterMeal === 0 ? 'לפני' : `אחרי ${Math.round(p.minutesAfterMeal / 6) / 10} שעות`} ${formatGlucose(p.mgdl, unit)}`).join(', ')}`;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${timeLabel(meal.eatenAt)}, ${mealTitle(meal)}, ${Math.round(meal.totalCarbs)} גרם פחמימות`}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.85 : 1 }]}
    >
      <View style={styles.head}>
        {meal.photoUri ? (
          <Image source={{ uri: meal.photoUri }} style={styles.photo} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.photo, { backgroundColor: c.surfaceAlt }]} />
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="footnote" tone="secondary" numeric>{timeLabel(meal.eatenAt)}</Text>
          <Text variant="headline" numberOfLines={2}>{mealTitle(meal)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="title" numeric>{Math.round(meal.totalCarbs)}</Text>
          <Text variant="caption" tone="secondary" numeric>{range ? `${range} ג׳` : 'ג׳ פחמימות'}</Text>
        </View>
      </View>
      {pts.length > 0 ? (
        <MealResponseChart points={pts} unit={unit} label={chartLabel} />
      ) : (
        <Text variant="footnote" tone="secondary">עוד אין ערכי סוכר לארוחה הזו.</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  photo: { width: 64, height: 64, borderRadius: radius.md },
});

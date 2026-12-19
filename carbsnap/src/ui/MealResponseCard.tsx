import { Pressable, StyleSheet, View } from 'react-native';
import { formatCarbRange } from '../domain/carbMath';
import { formatDuration } from '../domain/glucoseCurve';
import type { GlucoseReading, GlucoseUnit, Meal } from '../domain/types';
import { formatGlucose } from '../domain/units';
import { mealCurve, mealStats, mealTitle, slotLabel, timeLabel } from '../features/meal/mealView';
import { ltr } from './bidi';
import { Icon } from './Icon';
import { photoSource } from '../demo/photos';
import { Photo } from './Photo';
import { ResponseChart } from './ResponseChart';
import { Text } from './Text';
import { useColors } from './theme';
import { radius, space } from './tokens';

export { mealTitle, timeLabel };

/** Signature element: the meal photo above what glucose did in the three hours after it. */
export function MealResponseCard({ meal, unit, readings, onPress }: { meal: Meal; unit: GlucoseUnit; readings: GlucoseReading[]; onPress?: () => void }) {
  const c = useColors();
  const range = formatCarbRange(meal.carbsLow, meal.carbsHigh);
  const pts = mealCurve(meal, readings);
  const stats = mealStats(meal, readings);
  const title = mealTitle(meal);
  const facts: string[] = [];
  if (stats) {
    if (stats.rise != null) facts.push(stats.rise >= 0 ? `עלייה של ${formatGlucose(stats.rise, unit)}` : `ירידה של ${formatGlucose(-stats.rise, unit)}`);
    facts.push(`שיא אחרי ${formatDuration(stats.peakMinutes)}`);
    if (stats.backInRangeMinutes != null) facts.push(`חזר לטווח אחרי ${formatDuration(stats.backInRangeMinutes)}`);
  }
  const chartLabel = stats
    ? `סוכר אחרי הארוחה: שיא ${formatGlucose(stats.peak, unit)} אחרי ${formatDuration(stats.peakMinutes)}${stats.partial ? ', העקומה עדיין מתעדכנת' : ''}`
    : 'אין עדיין ערכי סוכר לארוחה הזו';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${slotLabel(meal.eatenAt)}, ${timeLabel(meal.eatenAt)}, ${title}, ${Math.round(meal.totalCarbs)} גרם פחמימות`}
      style={({ pressed }) => [styles.card, { backgroundColor: c.surface, opacity: pressed ? 0.9 : 1 }]}
    >
      {photoSource(meal.photoUri) ? <Photo uri={meal.photoUri} style={styles.photo} /> : null}
      <View style={styles.body}>
        <View style={styles.head}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="footnote" tone="secondary" numeric>
              {slotLabel(meal.eatenAt)} · {timeLabel(meal.eatenAt)}
            </Text>
            <Text variant="title2" numberOfLines={2}>{title}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text variant="hero" numeric>{Math.round(meal.totalCarbs)}</Text>
            <Text variant="caption" tone="secondary" numeric>{range ? `${ltr(range)} ג׳ פחמ׳` : 'ג׳ פחמימות'}</Text>
          </View>
        </View>
        {pts.length > 0 ? (
          <ResponseChart points={pts} unit={unit} label={chartLabel} />
        ) : (
          <View style={[styles.empty, { backgroundColor: c.surfaceAlt }]}>
            <Icon name="trendFlat" size={18} color={c.textSecondary} />
            <Text variant="footnote" tone="secondary">העקומה תופיע כשיהיו ערכי סוכר אחרי הארוחה.</Text>
          </View>
        )}
        {facts.length ? (
          <Text variant="footnote" tone="secondary" numeric>
            {facts.join(' · ')}
            {stats?.partial ? ' · מתעדכן' : ''}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

/** Compact diary row: thumbnail, title, time, carbs and the glucose before → after. */
export function MealRow({ meal, unit, onPress }: { meal: Meal; unit: GlucoseUnit; onPress: () => void }) {
  const c = useColors();
  const title = mealTitle(meal);
  const bg = [meal.bgBefore, meal.bgAfter2h].map((v) => (v == null ? '—' : formatGlucose(v, unit)));
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`${timeLabel(meal.eatenAt)}, ${title}, ${Math.round(meal.totalCarbs)} גרם פחמימות, סוכר לפני ${bg[0]}, אחרי ${bg[1]}`}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}>
      {photoSource(meal.photoUri) ? <Photo uri={meal.photoUri} style={styles.thumb} /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" numberOfLines={1}>{title}</Text>
        <Text variant="footnote" tone="secondary" numeric numberOfLines={1}>
          {timeLabel(meal.eatenAt)} · סוכר {bg[0]} ← {bg[1]}
          {meal.mealInsulin != null ? ` · ${meal.mealInsulin}${meal.correctionInsulin ? `+${meal.correctionInsulin}` : ''} יח׳` : ''}
        </Text>
      </View>
      <Text variant="title2" numeric>{Math.round(meal.totalCarbs)}</Text>
      <Icon name="chevron" size={16} color={c.separator} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  photo: { width: '100%', aspectRatio: 16 / 9 },
  body: { padding: space.lg, gap: space.md },
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md },
  empty: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 64 },
  thumb: { width: 56, height: 56, borderRadius: radius.md },
});

import { router } from 'expo-router';
import { View } from 'react-native';
import { clinicDay, clinicPhase, completeness, mealsInWindow, parseLocalDate, type MissingField } from '../../domain/clinicWeek';
import type { ClinicVisit, Meal } from '../../domain/types';
import { Section } from '../../ui/Layout';
import { mealTitle, timeLabel } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

export const MISSING_HE: Record<MissingField, string> = {
  bgBefore: 'סוכר לפני',
  bgAfter2h: 'סוכר אחרי',
  mealInsulin: 'אינסולין לאוכל',
};

export function formatDateHe(ymd: string): string {
  return parseLocalDate(ymd).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
}

export function Meter({ ratio, label }: { ratio: number; label: string }) {
  const c = useColors();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={{ height: 8, borderRadius: radius.pill, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
      <View style={{ width: `${Math.round(ratio * 100)}%`, height: '100%', backgroundColor: c.inRange, borderRadius: radius.pill }} />
    </View>
  );
}

/** Clinic-week status: day N of 7, completeness meter, and what is still missing. */
export function ClinicCard({ visit, meals, now, showMissing = true }: { visit: ClinicVisit; meals: Meal[]; now: Date; showMissing?: boolean }) {
  const phase = clinicPhase(visit.visitDate, now);
  const inWindow = mealsInWindow(meals, visit.visitDate);
  const comp = completeness(inWindow, now);
  const day = clinicDay(visit.visitDate, now);
  const daysToStart = Math.ceil((parseLocalDate(visit.visitDate).getTime() - 7 * 86_400_000 - now.getTime()) / 86_400_000);

  if (phase === 'before') {
    return (
      <Section heading="ביקורת">
        <Text variant="headline">ביקורת ב{formatDateHe(visit.visitDate)}</Text>
        <Text tone="secondary">שבוע המעקב יתחיל בעוד {daysToStart} ימים. תקבלו תזכורת ביום הראשון.</Text>
      </Section>
    );
  }

  return (
    <Section heading={phase === 'active' ? `שבוע מעקב · יום ${day} מתוך 7` : 'שבוע המעקב הסתיים'}>
      <View style={{ gap: space.md }}>
        <Text variant="headline">ביקורת ב{formatDateHe(visit.visitDate)}</Text>
        <Meter ratio={comp.ratio} label={`${comp.complete} מתוך ${comp.meals} ארוחות מלאות`} />
        <Text tone="secondary" numeric>
          {comp.meals === 0 ? 'עוד לא נרשמו ארוחות בשבוע הזה.' : `${comp.complete} מתוך ${comp.meals} ארוחות מלאות`}
        </Text>
        {showMissing && comp.incomplete.length > 0 ? (
          <View style={{ gap: space.sm }}>
            {comp.incomplete.slice(0, 5).map(({ meal, missing }) => (
              <Text key={meal.id} tone="action" accessibilityRole="link" onPress={() => router.push(`/meal/${meal.id}`)}>
                {new Date(meal.eatenAt).toLocaleDateString('he-IL', { weekday: 'short' })} {timeLabel(meal.eatenAt)} · {mealTitle(meal)}: חסר {missing.map((m) => MISSING_HE[m]).join(', ')}
              </Text>
            ))}
          </View>
        ) : null}
      </View>
    </Section>
  );
}

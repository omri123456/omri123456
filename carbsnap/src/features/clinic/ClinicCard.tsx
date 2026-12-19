import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { clinicDay, clinicPhase, completeness, mealsInWindow, parseLocalDate, type MissingField } from '../../domain/clinicWeek';
import type { ClinicVisit, Meal } from '../../domain/types';
import { Icon } from '../../ui/Icon';
import { Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { mealTitle, timeLabel } from '../meal/mealView';

export const MISSING_HE: Record<MissingField, string> = {
  bgBefore: 'סוכר לפני',
  bgAfter2h: 'סוכר אחרי',
  mealInsulin: 'אינסולין לאוכל',
};

export function formatDateHe(ymd: string): string {
  return parseLocalDate(ymd).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Seven segments, one per day of the clinic week: done days filled, today outlined. */
export function WeekDots({ day }: { day: number }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessible accessibilityLabel={`יום ${day} מתוך 7`}>
      {Array.from({ length: 7 }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < day - 1 ? c.inRange : i === day - 1 ? c.action : c.surfaceAlt }} />
      ))}
    </View>
  );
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

/** Clinic-week status: which day of 7, how complete the diary is, and what is still missing. */
export function ClinicCard({ visit, meals, now, compact }: { visit: ClinicVisit; meals: Meal[]; now: Date; compact?: boolean }) {
  const c = useColors();
  const phase = clinicPhase(visit.visitDate, now);
  const inWindow = mealsInWindow(meals, visit.visitDate);
  const comp = completeness(inWindow, now);
  const day = clinicDay(visit.visitDate, now);
  const daysToStart = Math.ceil((parseLocalDate(visit.visitDate).getTime() - 7 * 86_400_000 - now.getTime()) / 86_400_000);

  if (phase === 'before') {
    return (
      <Section>
        <Text variant="footnote" tone="secondary">הביקורת הבאה</Text>
        <Text variant="headline">{formatDateHe(visit.visitDate)}</Text>
        <Text tone="secondary">שבוע המעקב מתחיל בעוד {daysToStart} ימים.</Text>
      </Section>
    );
  }

  const body = (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="footnote" tone="secondary">{phase === 'active' ? `שבוע מעקב · יום ${day} מתוך 7` : 'שבוע המעקב הסתיים'}</Text>
          <Text variant="headline">ביקורת ב{formatDateHe(visit.visitDate)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="title" numeric>{Math.round(comp.ratio * 100)}%</Text>
          <Text variant="caption" tone="secondary">היומן מלא</Text>
        </View>
      </View>
      {day ? <WeekDots day={day} /> : <Meter ratio={comp.ratio} label={`${comp.complete} מתוך ${comp.meals} ארוחות מלאות`} />}
      <Text variant="subhead" tone="secondary" numeric>
        {comp.meals === 0 ? 'עוד לא נרשמו ארוחות בשבוע הזה.' : `${comp.complete} מתוך ${comp.meals} ארוחות מלאות${comp.incomplete.length ? ` · ${comp.incomplete.length} חסרות ערך` : ''}`}
      </Text>
      {!compact && comp.incomplete.length > 0 ? (
        <View style={{ gap: space.xs }}>
          {comp.incomplete.slice(0, 6).map(({ meal, missing }) => (
            <Pressable key={meal.id} accessibilityRole="link" onPress={() => router.push(`/meal/${meal.id}`)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
              <View style={{ flex: 1 }}>
                <Text variant="subhead" numberOfLines={1}>{mealTitle(meal)}</Text>
                <Text variant="footnote" tone="secondary">
                  {new Date(meal.eatenAt).toLocaleDateString('he-IL', { weekday: 'short' })} {timeLabel(meal.eatenAt)} · חסר {missing.map((m) => MISSING_HE[m]).join(', ')}
                </Text>
              </View>
              <Text variant="subhead" tone="action">השלמה</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  if (compact) {
    return (
      <Pressable accessibilityRole="button" accessibilityHint="פותח את היומן" onPress={() => router.push('/log')}
        style={({ pressed }) => ({ backgroundColor: c.surface, borderRadius: radius.lg, padding: space.lg, opacity: pressed ? 0.85 : 1, gap: space.md })}>
        {body}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Text variant="subhead" tone="action">ליומן ולדוח לרופאה</Text>
          <Icon name="chevron" size={14} color={c.actionText} />
        </View>
      </Pressable>
    );
  }
  return <Section>{body}</Section>;
}

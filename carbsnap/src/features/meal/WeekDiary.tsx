import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { addDays, diaryWeek, parseLocalDate, toYmd } from '../../domain/clinicWeek';
import { formatCarbRange } from '../../domain/carbMath';
import { givenUnits } from '../../domain/dose';
import type { Meal } from '../../domain/types';
import { useCan } from '../../store/store';
import { ltr } from '../../ui/bidi';
import { Icon } from '../../ui/Icon';
import { Row, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { MealLine } from './MealLine';

const LETTERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const BAR = 56;

/** The week as seven columns of carbs, and under it the meals of the chosen day. No target line: carbs have no grade. */
export function WeekDiary({ meals, day, now, onDay }: { meals: Meal[]; day: string; now: Date; onDay: (ymd: string) => void }) {
  const c = useColors();
  const can = useCan();
  const today = toYmd(now);
  const chosen = parseLocalDate(day);
  const week = diaryWeek(meals, chosen);
  const most = Math.max(...week.map((d) => d.carbs), 1);
  const d = week.find((x) => x.ymd === day)!;
  const range = formatCarbRange(d.low, d.high);
  const units = Math.round(d.meals.reduce((s, m) => s + (givenUnits(m) ?? 0), 0) * 10) / 10;
  const isThisWeek = week.some((x) => x.ymd === today);
  const move = (by: number) => {
    const next = toYmd(addDays(chosen, by));
    onDay(next > today ? today : next);
  };
  const span = `${week[0].date.getDate()}.${week[0].date.getMonth() + 1} עד ${week[6].date.getDate()}.${week[6].date.getMonth() + 1}`;

  return (
    <>
      <View style={[styles.week, { backgroundColor: c.surface }]}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Pressable accessibilityRole="button" accessibilityLabel="השבוע הקודם" onPress={() => move(-7)} style={styles.arrow}><Icon name="back" size={20} color={c.actionText} /></Pressable>
          <Text variant="headline" numeric>{isThisWeek ? 'השבוע' : span}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="השבוע הבא" accessibilityState={{ disabled: isThisWeek }} disabled={isThisWeek} onPress={() => move(7)} style={[styles.arrow, { opacity: isThisWeek ? 0.25 : 1 }]}><Icon name="chevron" size={20} color={c.actionText} /></Pressable>
        </Row>
        <View style={{ flexDirection: 'row' }}>
          {week.map((x, i) => {
            const on = x.ymd === day;
            const later = x.ymd > today;
            return (
              <Pressable key={x.ymd} accessibilityRole="button" accessibilityState={{ selected: on, disabled: later }} disabled={later} onPress={() => onDay(x.ymd)}
                accessibilityLabel={`${x.date.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}, ${x.meals.length ? `${Math.round(x.carbs)} גרם פחמימות` : 'אין ארוחות'}`}
                style={[styles.day, { backgroundColor: on ? c.surfaceAlt : 'transparent', opacity: later ? 0.35 : 1 }]}>
                <View style={{ height: BAR, justifyContent: 'flex-end' }}>
                  <View style={{ width: 14, borderRadius: 5, height: x.carbs ? Math.max(6, (x.carbs / most) * BAR) : 3, backgroundColor: x.carbs ? (on ? c.carb1 : c.carb2) : c.separator }} />
                </View>
                <Text variant="caption" tone="secondary" align="center">{LETTERS[i]}</Text>
                <Text variant="headline" numeric align="center" style={{ color: on || x.ymd === today ? c.actionText : c.text }}>{x.date.getDate()}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Section>
        <View style={{ gap: 2, marginBottom: space.xs }}>
          <Text variant="title2" accessibilityRole="header">{day === today ? 'היום' : chosen.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
          {d.meals.length ? <Text variant="subhead" tone="secondary" numeric>{Math.round(d.carbs)} גרם פחמימות{range ? `, טווח ${ltr(range)}` : ''}{can('glucose.view') ? `. ${units} יח׳ אינסולין` : ''}</Text> : null}
        </View>
        {d.meals.length === 0 ? <Text tone="secondary">{meals.length ? 'לא נרשמו ארוחות ביום הזה.' : 'היומן ריק. ארוחות שנשמרות מופיעות כאן.'}</Text> : null}
        {d.meals.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <View style={{ height: 1, backgroundColor: c.surfaceAlt, marginRight: 72 }} /> : null}
            <MealLine meal={m} now={now} onPress={() => router.push(`/meal/${m.id}`)} />
          </View>
        ))}
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
  week: { borderRadius: radius.xl, padding: space.md, gap: space.sm },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  day: { flex: 1, alignItems: 'center', gap: 2, paddingTop: 10, paddingBottom: 8, borderRadius: radius.md },
});

import { Pressable, View } from 'react-native';
import { doseStatus, givenUnits } from '../../domain/dose';
import type { Meal } from '../../domain/types';
import { Icon } from '../../ui/Icon';
import { Plate } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';
import { mealTitle, slotLabel, timeLabel } from './mealView';

export function insulinLabel(meal: Meal, now: Date): { text: string; logged: boolean } {
  const units = givenUnits(meal);
  if (units != null) return { text: units === 0 ? 'בלי אינסולין' : `${units} יח׳`, logged: true };
  const recent = now.getTime() - new Date(meal.eatenAt).getTime() < 3 * 3600_000;
  return { text: !recent ? 'לא נרשם' : doseStatus(meal, now) === 'approved' ? 'אושר, טרם סומן' : 'מחכה לאישור', logged: false };
}

/** One meal: how many carbs (the plate) and how much insulin. */
export function MealLine({ meal, now, onPress }: { meal: Meal; now: Date; onPress: () => void }) {
  const c = useColors();
  const ins = insulinLabel(meal, now);
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`${slotLabel(meal.eatenAt)}, ${timeLabel(meal.eatenAt)}, ${mealTitle(meal)}, ${Math.round(meal.totalCarbs)} גרם פחמימות, אינסולין: ${ins.text}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, opacity: pressed ? 0.7 : 1 })}>
      <Plate items={meal.items} total={meal.totalCarbs} photoUri={meal.photoUri} size={64} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" numberOfLines={2}>{mealTitle(meal)}</Text>
        <Text variant="footnote" tone="secondary" numeric>{timeLabel(meal.eatenAt)}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        {ins.logged ? <Icon name="syringe" size={18} color={c.textSecondary} /> : null}
        <Text variant={ins.logged ? 'headline' : 'footnote'} tone={ins.logged ? 'primary' : 'secondary'} numeric>{ins.text}</Text>
      </View>
    </Pressable>
  );
}

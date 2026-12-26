import { Pressable, View } from 'react-native';
import { DOSE_VALID_MIN, doseStatus, givenUnits } from '../../domain/dose';
import type { Meal } from '../../domain/types';
import { useCan } from '../../store/store';
import { Plate } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';
import { mealTitle, slotLabel, timeLabel } from './mealView';

export function insulinLabel(meal: Meal, now: Date): string {
  const u = givenUnits(meal);
  if (u != null) return u === 0 ? 'בלי אינסולין' : `${u} יח׳`;
  if (doseStatus(meal, now) === 'approved') return 'אושר, טרם סומן';
  return now.getTime() - new Date(meal.eatenAt).getTime() >= DOSE_VALID_MIN * 60000 ? 'לא נרשם' : 'מחכה לאישור';
}

/** One meal: what it was, its carbs and its insulin. */
export function MealLine({ meal, now, onPress }: { meal: Meal; now: Date; onPress: () => void }) {
  const ins = useCan()('glucose.view') ? insulinLabel(meal, now) : null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button"
      accessibilityLabel={`${slotLabel(meal.eatenAt)}, ${timeLabel(meal.eatenAt)}, ${mealTitle(meal)}, ${Math.round(meal.totalCarbs)} גרם פחמימות${ins ? `, אינסולין: ${ins}` : ''}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingVertical: space.md, opacity: pressed ? 0.6 : 1 })}>
      <Plate items={meal.items} total={meal.totalCarbs} photoUri={meal.photoUri} size={64} bare />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="headline" numberOfLines={2}>{mealTitle(meal)}</Text>
        <Text variant="subhead" tone="secondary" numeric>{timeLabel(meal.eatenAt)}</Text>
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="headline" numeric align="left">{Math.round(meal.totalCarbs)} ג׳</Text>
        {ins ? <Text variant="subhead" tone="secondary" numeric align="left">{ins}</Text> : null}
      </View>
    </Pressable>
  );
}

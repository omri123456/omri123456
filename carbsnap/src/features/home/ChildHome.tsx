import { router } from 'expo-router';
import { View } from 'react-native';
import { doseStatus, givenUnits, openMeal } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { readingNear } from '../../domain/glucoseCurve';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Plate } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { ChildDose } from '../dose/ChildDose';
import { LowAlert } from '../dose/LowAlert';
import { mealTitle } from '../meal/mealView';

/** One big thing on the screen: take a photo, wait, inject, or done. */
export function ChildHome() {
  const c = useColors();
  const { state } = useStore();
  const now = new Date();
  const open = openMeal(state.meals, now);
  const justGiven = state.meals.find((m) => givenUnits(m) != null && m.insulinGivenAt && now.getTime() - new Date(m.insulinGivenAt).getTime() < 15 * 60000 && doseStatus(m, now) === 'given');
  const meal = open ?? justGiven ?? null;
  const fresh = readingNear(state.readings, now, 15);

  if (!meal) {
    return (
      <View style={{ gap: space.lg }}>
        {isLow(fresh?.mgdl ?? null) ? <LowAlert mgdl={fresh!.mgdl} unit={state.settings!.glucoseUnit} /> : null}
        <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.xl, alignItems: 'stretch' }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 200, height: 200, borderRadius: 100, borderWidth: 15, borderColor: c.surfaceAlt }} />
          </View>
          <Text variant="title" align="center">מה אוכלים?</Text>
          <Button large icon="camera" label="צילום הצלחת" onPress={() => router.push('/capture')} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.xl }}>
        <View style={{ alignItems: 'center', gap: space.md }}>
          <Plate items={meal.items} total={meal.totalCarbs} photoUri={meal.photoUri} size={176} label={`${Math.round(meal.totalCarbs)} גרם פחמימות`} />
          <Text variant="headline" align="center">{mealTitle(meal)}</Text>
          <Text variant="subhead" tone="secondary" align="center" numeric>בין {Math.round(meal.carbsLow)} ל-{Math.round(meal.carbsHigh)} גרם</Text>
        </View>
        <ChildDose meal={meal} />
      </View>
      <Button kind="secondary" large icon="camera" label="עוד אוכל" onPress={() => router.push('/capture')} />
    </View>
  );
}

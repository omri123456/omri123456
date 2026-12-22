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
import { MealHero } from '../meal/MealHero';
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
      <View style={{ gap: space.xl }}>
        {isLow(fresh?.mgdl ?? null) ? <LowAlert mgdl={fresh!.mgdl} unit={state.settings!.glucoseUnit} /> : null}
        <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, paddingVertical: 40, gap: space.xxl }}>
          <View style={{ alignItems: 'center' }}><Plate items={[]} total={0} size={220} bare /></View>
          <Text variant="hero" align="center">מה אוכלים?</Text>
          <Button large icon="camera" label="צילום הצלחת" onPress={() => router.push('/capture')} />
        </View>
      </View>
    );
  }
  const approved = doseStatus(meal, new Date()) === 'approved';
  const line = <View style={{ height: 1, backgroundColor: c.surfaceAlt }} />;
  return (
    <View style={{ gap: space.xl }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.xl }}>
        <Text variant="title2" align="center">{mealTitle(meal)}</Text>
        {/* Once there is an amount it comes first: it is what the child opened the app for. */}
        {approved ? <><ChildDose meal={meal} />{line}</> : null}
        <MealHero items={meal.items} total={meal.totalCarbs} low={meal.carbsLow} high={meal.carbsHigh} photoUri={meal.photoUri} size={200} />
        {approved ? null : <>{line}<ChildDose meal={meal} /></>}
      </View>
      <Button kind="secondary" large icon="camera" label="עוד אוכל" onPress={() => router.push('/capture')} />
    </View>
  );
}

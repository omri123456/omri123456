import { router } from 'expo-router';
import { View } from 'react-native';
import { DAYPART_PHOTOS_TALL } from '../../demo/photos';
import { daypart, NEXT_MEAL_HE } from '../../domain/daypart';
import { doseStatus, givenUnits, openMeal } from '../../domain/dose';
import { currentLow } from '../../domain/mealLoop';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Sky } from '../../ui/Sky';
import { SkyPlate } from '../../ui/SkyPlate';
import { Text } from '../../ui/Text';
import { lift, useColors, useSky, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { ChildDose } from '../dose/ChildDose';
import { LowAlert } from '../dose/LowAlert';
import { MealHero } from '../meal/MealHero';
import { mealTitle } from '../meal/mealView';

/** One big thing on the screen: take a photo, wait, inject, or done. */
export function ChildHome() {
  const c = useColors();
  const wide = useWide();
  const { state } = useStore();
  const now = new Date();
  const open = openMeal(state.meals, now);
  const justGiven = state.meals.find((m) => givenUnits(m) != null && m.insulinGivenAt && now.getTime() - new Date(m.insulinGivenAt).getTime() < 15 * 60000 && doseStatus(m, now) === 'given');
  const meal = open ?? justGiven ?? null;
  const part = daypart(now);
  const { c: onSky } = useSky(part);
  const low = currentLow(state.meals, state.readings, now);

  if (!meal) {
    return (
      <View style={{ gap: space.xl }}>
        {low != null ? <LowAlert mgdl={low} unit={state.settings!.glucoseUnit} /> : null}
        <View style={[{ borderRadius: radius.xl, overflow: 'hidden', padding: space.xl, paddingTop: 36, gap: 28 }, lift(c, 2)]}>
          <Sky part={part} />
          <Text variant="hero" align="center" accessibilityRole="header" style={{ fontSize: 38, lineHeight: 44, color: onSky.text }}>{NEXT_MEAL_HE[part]}</Text>
          <SkyPlate source={DAYPART_PHOTOS_TALL[part]} size={wide ? 340 : 264} style={{ alignSelf: 'center' }} />
          <Button large icon="camera" label="צילום הצלחת" onPress={() => router.push('/capture')} />
        </View>
        {state.link ? <Button kind="plain" center label="מי רואה את היומן שלי" onPress={() => router.push('/people')} /> : null}
      </View>
    );
  }
  const first = low != null || doseStatus(meal, now) === 'approved';
  const line = <View style={{ height: 1, backgroundColor: c.surfaceAlt }} />;
  return (
    <View style={{ gap: space.xl }}>
      {low != null && givenUnits(meal) != null ? <LowAlert mgdl={low} unit={state.settings!.glucoseUnit} /> : null}
      <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, padding: space.xl, gap: space.xl }, lift(c, 2)]}>
        <Text variant="title2" align="center">{mealTitle(meal)}</Text>
        {/* An amount or a low comes before the food: it is what the child must see. */}
        {first ? <><ChildDose meal={meal} />{line}</> : null}
        <MealHero items={meal.items} total={meal.totalCarbs} low={meal.carbsLow} high={meal.carbsHigh} photoUri={meal.photoUri} size={200} />
        {first ? null : <>{line}<ChildDose meal={meal} /></>}
      </View>
      <Button kind="secondary" large icon="camera" label="עוד אוכל" onPress={() => router.push('/capture')} />
    </View>
  );
}

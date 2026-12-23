import { useState } from 'react';
import { View } from 'react-native';
import { DOSE_VALID_MIN } from '../../domain/dose';
import { currentLow, type MealLoop } from '../../domain/mealLoop';
import type { Meal } from '../../domain/types';
import { useStore } from '../../store/store';
import { AdultDose } from '../dose/AdultDose';
import { AfterCheck } from './AfterCheck';
import { InsulinQuestion } from './InsulinQuestion';

/** What an adult can do about this meal now, or nothing when it is closed or only waiting for time to pass. */
export function mealNeedsAdult(loop: MealLoop, meal: Meal): boolean {
  const s = loop.insulin.state;
  return s === 'waiting' || s === 'approved' || s === 'ask' || loop.after.state === 'due' || (s === 'none' && meal.totalCarbs >= 1);
}

export function MealAction({ meal, loop, self }: { meal: Meal; loop: MealLoop; self: boolean }) {
  const [approving, setApproving] = useState(false);
  const { state } = useStore();
  const low = currentLow(state.meals, state.readings, new Date());
  const s = loop.insulin.state;
  // Approving stays possible only while the numbers behind it are still good.
  const young = Date.now() - new Date(meal.eatenAt).getTime() < DOSE_VALID_MIN * 60000;
  if (s === 'ask' && !(approving && young)) return <InsulinQuestion key={meal.id} meal={meal} onStillOpen={young ? () => setApproving(true) : undefined} />;
  // `none` with carbs means a low is being treated: AdultDose shows the alert and keeps approving closed.
  if (s !== 'given' && s !== 'unlogged' && meal.totalCarbs >= 1) return <AdultDose key={`${meal.id}-${meal.totalCarbs}-${low ?? ''}`} meal={meal} self={self} />;
  if (loop.after.state === 'due') return <AfterCheck key={meal.id} meal={meal} />;
  return <View />;
}

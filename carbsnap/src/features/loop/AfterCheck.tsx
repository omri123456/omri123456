import { useState } from 'react';
import { View } from 'react-native';
import { logAfter } from '../../domain/mealLoop';
import type { Meal } from '../../domain/types';
import { parseGlucose } from '../../domain/units';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { space } from '../../ui/tokens';

/** The last step of a meal: one number, measured now. */
export function AfterCheck({ meal }: { meal: Meal }) {
  const { state, saveMeal } = useStore();
  const unit = state.settings!.glucoseUnit;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = () => {
    const v = parseGlucose(text, unit);
    if (v == null || v < 20 || v > 600) return setError('ערך הסוכר לא נראה תקין. בודקים אותו שוב.');
    saveMeal(logAfter(meal, v, new Date()));
  };
  return (
    <View style={{ gap: space.md }}>
      <Field label="סוכר עכשיו" suffix={unit} keyboardType="decimal-pad" value={text} onChangeText={(v) => { setText(v); setError(null); }} error={error} />
      <Button large label="רישום" disabled={text.trim() === ''} onPress={save} />
    </View>
  );
}

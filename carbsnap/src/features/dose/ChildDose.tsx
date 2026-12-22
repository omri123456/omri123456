import { useState } from 'react';
import { View } from 'react-native';
import { doseStatus, givenUnits, markGiven } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { readingNear } from '../../domain/glucoseCurve';
import type { Meal } from '../../domain/types';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';
import { timeLabel } from '../meal/mealView';
import { LowAlert } from './LowAlert';

/** The child sees one thing at a time: wait, the amount a parent approved, or done. */
export function ChildDose({ meal }: { meal: Meal }) {
  const c = useColors();
  const { state, saveMeal } = useStore();
  const [sure, setSure] = useState(false);
  const now = new Date();
  const status = doseStatus(meal, now);
  const bg = readingNear(state.readings, now, 15)?.mgdl ?? meal.bgBefore;

  if (status === 'given') {
    return (
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Icon name="check" size={44} color={c.inRangeText} />
        <Text variant="title2" align="center" numeric>{givenUnits(meal) === 0 ? 'נרשם' : `נרשמו ${givenUnits(meal)} יחידות`}{meal.insulinGivenAt ? ` ב-${timeLabel(meal.insulinGivenAt)}` : ''}</Text>
      </View>
    );
  }
  if (isLow(bg)) return <LowAlert mgdl={bg!} unit={state.settings!.glucoseUnit} />;
  if (status === 'waiting') {
    return (
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="title2" align="center">מחכים לאישור של ההורים</Text>
        <Text tone="secondary" align="center">לא מזריקים עד שמופיעה כאן כמות.</Text>
      </View>
    );
  }
  const units = meal.dose!.units;
  return (
    <View style={{ gap: space.lg }}>
      <View accessible accessibilityLabel={`ההורים אישרו ${units} יחידות`}>
        <Text variant="headline" tone="secondary" align="center">ההורים אישרו</Text>
        <Text variant="display" numeric align="center" style={{ fontSize: 96, lineHeight: 104 }}>{units}</Text>
        <Text variant="title2" align="center">{units === 0 ? 'בלי אינסולין' : 'יחידות'}</Text>
      </View>
      {sure ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline" align="center">{units === 0 ? 'לסמן שאין צורך בהזרקה?' : `הוזרקו ${units} יחידות?`}</Text>
          <Button large haptic label="כן" onPress={() => saveMeal(markGiven(meal, new Date(), bg))} />
          <Button large kind="secondary" label="עוד לא" onPress={() => setSure(false)} />
        </View>
      ) : (
        <Button large label={units === 0 ? 'הבנתי' : 'הזרקתי'} onPress={() => setSure(true)} />
      )}
    </View>
  );
}

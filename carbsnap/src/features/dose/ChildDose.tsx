import { useState } from 'react';
import { View } from 'react-native';
import { DOSE_VALID_MIN, doseStatus, givenUnits, knownBg } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { readingNear } from '../../domain/glucoseCurve';
import { currentLow } from '../../domain/mealLoop';
import type { Meal } from '../../domain/types';
import { mealKey } from '../../cloud/rows';
import { useCan, useIsFresh, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { Pop } from '../../ui/motion';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';
import { timeLabel } from '../meal/mealView';
import { LowAlert } from './LowAlert';

/** One thing at a time: wait, the amount that was approved, or done. `helper`: a grandparent's or a teacher's phone, not the child's. */
export function ChildDose({ meal, helper }: { meal: Meal; helper?: boolean }) {
  const c = useColors();
  const { state, given } = useStore();
  const fresh = useIsFresh();
  const can = useCan();
  const [sure, setSure] = useState(false);
  const now = new Date();
  const status = doseStatus(meal, now);
  const bg = knownBg(meal, readingNear(state.readings, now, 15)?.mgdl ?? null, now);

  if (status === 'given') {
    return (
      <View style={{ alignItems: 'center', gap: space.sm }}>
        <Pop style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.inRange, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={40} color="#FFFFFF" /></Pop>
        <Text variant="title2" align="center" numeric>{givenUnits(meal) === 0 ? 'נרשם' : `נרשמו ${givenUnits(meal)} יחידות`}{meal.insulinGivenAt ? ` ב-${timeLabel(meal.insulinGivenAt)}` : ''}</Text>
        {state.outbox.some((o) => o.key === mealKey(meal.id)) ? <Text tone="secondary" align="center">שמור בטלפון. ההורים יראו את זה כשיחזור החיבור.</Text> : null}
      </View>
    );
  }
  // An adult patient decides alone. Whoever is near only sees what was written.
  if (helper && state.link?.kind === 'adult') return <Text variant="title2" align="center">עוד לא נרשם אינסולין לארוחה הזו</Text>;
  const low = isLow(bg) ? bg : currentLow(state.meals, state.readings, now);
  if (low != null) return <LowAlert mgdl={low} unit={state.settings!.glucoseUnit} />;
  if (status === 'waiting') {
    // Too late to approve: someone may already have injected, so this is for the parents to sort out.
    const late = now.getTime() - new Date(meal.eatenAt).getTime() >= DOSE_VALID_MIN * 60000;
    if (late) {
      return (
        <View style={{ alignItems: 'center', gap: space.xs }}>
          <Text variant="title2" align="center">מדברים עם ההורים על הארוחה הזו</Text>
          <Text tone="secondary" align="center">לא רשום אם כבר הוזרק אינסולין. לא מזריקים לבד.</Text>
        </View>
      );
    }
    return (
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="title2" align="center">מחכים לאישור של ההורים</Text>
        <Text tone="secondary" align="center">לא מזריקים עד שמופיעה כאן כמות.</Text>
      </View>
    );
  }
  // A parent may have cancelled since. Without a recent answer from the server the amount stays hidden.
  if (!fresh) {
    return (
      <View style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="title2" align="center">בודקים שהאישור עדיין בתוקף</Text>
        <Text tone="secondary" align="center">אם אין אינטרנט, מתקשרים להורים לפני שמזריקים.</Text>
      </View>
    );
  }
  const units = meal.dose!.units;
  return (
    <View style={{ gap: space.lg }}>
      <View accessible accessibilityLabel={`אושרו ${units} יחידות`}>
        <Text variant="headline" tone="secondary" align="center">אושרו</Text>
        <Text variant="display" numeric align="center" style={{ fontSize: 120, lineHeight: 124, letterSpacing: -5 }}>{units}</Text>
        <Text variant="title2" align="center">{units === 0 ? 'בלי אינסולין' : 'יחידות'}</Text>
      </View>
      {!can('care.log_given') ? null : sure ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline" align="center">{units === 0 ? 'לסמן שאין צורך בהזרקה?' : `הוזרקו ${units} יחידות?`}</Text>
          <Button large haptic label="כן" onPress={() => given(meal, bg)} />
          <Button large kind="secondary" label="עוד לא" onPress={() => setSure(false)} />
        </View>
      ) : (
        <Button large label={units === 0 ? 'הבנתי' : helper ? 'הוזרק' : 'הזרקתי'} onPress={() => setSure(true)} />
      )}
    </View>
  );
}

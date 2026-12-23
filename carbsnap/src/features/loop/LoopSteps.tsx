import { View } from 'react-native';
import { isLow } from '../../domain/glucose';
import type { MealLoop } from '../../domain/mealLoop';
import type { GlucoseUnit, Meal } from '../../domain/types';
import { formatGlucose } from '../../domain/units';
import { Icon, type IconName } from '../../ui/Icon';
import { Burst, justNow, Pop } from '../../ui/motion';
import { Text } from '../../ui/Text';
import { lift, useColors } from '../../ui/theme';
import { timeLabel } from '../meal/mealView';

type Mark = 'done' | 'low' | 'now' | 'later' | 'skipped';
interface Step { mark: Mark; icon: IconName; label: string; value: string }

/** Eaten, injected, glucose after. A filled circle is done, a ring is the step the meal is at, a dashed one comes later. */
export function LoopSteps({ meal, loop, unit, cheer }: { meal: Meal; loop: MealLoop; unit: GlucoseUnit; cheer?: boolean }) {
  const c = useColors();
  const { insulin, after } = loop;
  // The person finished writing this meal down. What the glucose turned out to be plays no part, except that a low is no time for it.
  const finished = loop.closed && (after.state === 'known' ? !isLow(after.mgdl) && justNow(meal.bgAfterAt) : insulin.state === 'given' && justNow(meal.insulinGivenAt));
  const steps: Step[] = [{ mark: 'done', icon: 'plate', label: 'נאכל', value: timeLabel(meal.eatenAt) }];
  steps.push(
    insulin.state === 'given' ? { mark: 'done', icon: 'syringe', label: insulin.units ? 'הוזרק' : 'בלי אינסולין', value: insulin.units ? `${insulin.units} יח׳, ${timeLabel(insulin.at)}` : timeLabel(insulin.at) }
    : insulin.state === 'none' ? { mark: 'skipped', icon: 'syringe', label: 'אינסולין', value: 'לא עכשיו' }
    : { mark: 'now', icon: 'syringe', label: 'אינסולין', value: insulin.state === 'approved' ? 'אושר' : insulin.state === 'waiting' ? 'מחכה' : 'לא נרשם' },
  );
  if (after.state !== 'off') {
    const known = after.state === 'known';
    steps.push({
      mark: known ? (isLow(after.mgdl) ? 'low' : 'done') : after.state === 'due' ? 'now' : after.state === 'early' ? 'later' : 'skipped', icon: 'clock', label: 'סוכר אחרי',
      value: known ? formatGlucose(after.mgdl, unit) : after.state === 'due' ? 'עכשיו' : after.state === 'early' ? `מ-${timeLabel(after.from.toISOString())}` : 'לא נרשם',
    });
  }
  return (
    <View accessible accessibilityLabel={steps.map((s) => `${s.label}: ${s.value}`).join('. ')} style={{ flexDirection: 'row' }}>
      <Burst on={cheer ?? finished} />
      {steps.map((s, i) => {
        const done = s.mark === 'done';
        return (
          <View key={s.label} style={{ flex: 1, alignItems: 'center', gap: 6 }}>
            {i > 0 ? <View style={{ position: 'absolute', top: 25, right: '-50%', width: '100%', paddingHorizontal: 34 }}><View style={{ height: 3, borderRadius: 2, backgroundColor: done ? c.inRange : c.separator }} /></View> : null}
            <Pop key={s.mark} delay={i * 90} style={{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, ...(done ? lift(c) : null),
              borderStyle: s.mark === 'later' || s.mark === 'skipped' ? 'dashed' : 'solid', borderColor: done ? c.inRange : s.mark === 'low' ? c.low : s.mark === 'now' ? c.action : c.separator, backgroundColor: done ? c.inRange : c.surface }}>
              <Icon name={done ? 'check' : s.mark === 'low' ? 'alert' : s.icon} size={25} accent={!done && s.mark === 'now'} color={done ? '#FFFFFF' : s.mark === 'low' ? c.lowText : s.mark === 'now' ? c.actionText : c.textSecondary} />
            </Pop>
            <View>
              <Text variant="subhead" align="center" style={{ fontWeight: '600' }}>{s.label}</Text>
              <Text variant="footnote" tone="secondary" numeric align="center">{s.value}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

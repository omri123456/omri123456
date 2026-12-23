import { useState } from 'react';
import { View } from 'react-native';
import { checkTypedDose } from '../../domain/dose';
import { logPast } from '../../domain/mealLoop';
import type { Meal } from '../../domain/types';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Text } from '../../ui/Text';
import { UnitsInput } from '../../ui/UnitsInput';
import { space } from '../../ui/tokens';
import { timeLabel } from '../meal/mealView';

/** The day of the meal at HH:MM, or null when that is not a time between the hour before the meal and now. */
export function timeOnDay(eatenAt: string, hhmm: string, now: Date): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  const meal = new Date(eatenAt);
  const from = meal.getTime() - 3600_000;
  // A dinner at 23:50 can have its injection logged at 00:10, so both days are tried.
  for (const day of [0, 1, -1]) {
    const t = new Date(meal.getFullYear(), meal.getMonth(), meal.getDate() + day, +m[1], +m[2]);
    if (t.getTime() >= from && t <= now) return t;
  }
  return null;
}

/**
 * Nothing is written down for a meal, and time has passed. It may have been given and forgotten, so the app asks and
 * never says "inject now": that could turn a missing note into a double dose.
 */
export function InsulinQuestion({ meal, onStillOpen }: { meal: Meal; onStillOpen?: () => void }) {
  const { state, saveMeal } = useStore();
  const settings = state.settings!;
  const [answer, setAnswer] = useState<'yes' | 'no' | 'unsure' | null>(null);
  const [units, setUnits] = useState(meal.dose ? String(meal.dose.units) : '');
  const [when, setWhen] = useState<'meal' | 'now' | 'other'>('meal');
  const [other, setOther] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const pump = settings.deliveryMethod === 'pump';
  const back = <Button kind="plain" center label="חזרה" onPress={() => { setAnswer(null); setError(null); setConfirming(null); }} />;

  if (answer === 'yes') {
    const save = () => {
      const now = new Date();
      const r = checkTypedDose(units, settings);
      if ('error' in r) return setError(r.error);
      const at = when === 'meal' ? new Date(meal.eatenAt) : when === 'now' ? now : timeOnDay(meal.eatenAt, other, now);
      if (!at) return setError('בוחרים שעה בין הארוחה לעכשיו');
      if (r.needsConfirm && confirming !== r.units) { setError(null); return setConfirming(r.units); }
      saveMeal(logPast(meal, r.units, at));
    };
    return (
      <View style={{ gap: space.xl }}>
        <Text variant="title2" align="center">כמה הוזרק?</Text>
        <UnitsInput value={units} onChange={(v) => { setUnits(v); setError(null); setConfirming(null); }} step={settings.doseStep ?? 0.5} max={settings.maxDose ?? 30} error={error} />
        <View style={{ gap: space.md }}>
          <Text variant="headline" align="center">מתי?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.sm }}>
            <Chip label={`עם הארוחה, ${timeLabel(meal.eatenAt)}`} selected={when === 'meal'} onPress={() => setWhen('meal')} />
            <Chip label="עכשיו" selected={when === 'now'} onPress={() => setWhen('now')} />
            <Chip label="בשעה אחרת" selected={when === 'other'} onPress={() => setWhen('other')} />
          </View>
          {when === 'other' ? <Field label="שעת ההזרקה" inputType="time" value={other} onChangeText={setOther} placeholder="13:45" /> : null}
        </View>
        {confirming != null ? <Text variant="headline" tone="low" align="center">{confirming} יחידות זו כמות גבוהה. ללחוץ שוב רק אם היא נכונה.</Text> : null}
        <View style={{ gap: space.md }}>
          <Button large haptic label={confirming != null ? `כן, ${confirming} יח׳` : 'רישום ביומן'} disabled={units.trim() === ''} onPress={save} />
          {back}
        </View>
      </View>
    );
  }

  if (answer === 'no') {
    return (
      <View style={{ gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <Text variant="title2" align="center">בודקים סוכר לפני שמחליטים</Text>
          <Text tone="secondary" align="center">לא משלימים לבד את הכמות של הארוחה. פועלים לפי ההנחיות שקיבלתם למנה שנשכחה, ואם אין כאלה, מתקשרים לצוות המטפל.</Text>
        </View>
        <View style={{ gap: space.md }}>
          {onStillOpen ? <Button large label="לאישור הכמות" onPress={onStillOpen} /> : null}
          <Button kind="secondary" large label="לרשום: בלי אינסולין" onPress={() => saveMeal(logPast(meal, 0, new Date()))} />
          {back}
        </View>
      </View>
    );
  }

  if (answer === 'unsure') {
    return (
      <View style={{ gap: space.xl }}>
        <View style={{ gap: space.sm }}>
          <Text variant="title2" align="center">לא מזריקים שוב עד שיודעים</Text>
          <Text tone="secondary" align="center">
            {pump ? 'בודקים את היסטוריית הבולוסים במשאבה' : 'אם יש בעט זיכרון, בודקים בו את ההזרקה האחרונה'}, ושואלים את מי שהיה ליד הארוחה. אם אין תשובה, בודקים סוכר ומתקשרים לצוות המטפל.
          </Text>
        </View>
        <View style={{ gap: space.md }}>
          <Button large label="מצאנו, הוזרק" onPress={() => setAnswer('yes')} />
          {back}
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      <Button large label="כן, הוזרק" onPress={() => setAnswer('yes')} />
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <View style={{ flex: 1 }}><Button kind="secondary" large label="לא הוזרק" onPress={() => setAnswer('no')} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" large label="לא בטוחים" onPress={() => setAnswer('unsure')} /></View>
      </View>
    </View>
  );
}

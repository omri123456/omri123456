import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { approveDose, calculateDose, checkTypedDose, doseStatus, givenUnits, lastInsulin, markGiven, type DoseBlock } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { formatDuration, readingNear } from '../../domain/glucoseCurve';
import type { Meal } from '../../domain/types';
import { formatGlucose, parseGlucose } from '../../domain/units';
import { useStore } from '../../store/store';
import { ltr } from '../../ui/bidi';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { timeLabel } from '../meal/mealView';
import { LowAlert } from './LowAlert';

const WHY: Partial<Record<DoseBlock, string>> = {
  bad_bg: 'ערך הסוכר לא נראה תקין. בודקים אותו שוב.',
  need_bg: 'כדי לחשב, מזינים סוכר או מסמנים שהוא לא נמוך.',
  need_max: 'כדי לראות חישוב, מגדירים מינון מרבי בהגדרות.',
  review_items: 'יש מאכל שהזיהוי לא בטוח לגביו. בודקים אותו בעריכת הארוחה, ואז יופיע חישוב.',
  no_carbs: 'אין בארוחה פחמימות לחישוב.',
  too_old: 'עברה יותר משעה מהארוחה, והחישוב כבר לא מתאים.',
  over_max: 'החישוב יצא מעל המינון המרבי שהגדרתם. בודקים שוב את הכמויות ואת היחס.',
  bad_settings: 'חסר ערך בהגדרות.',
};

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>{label}</Text>
      <Text variant="subhead" numeric align="left">{ltr(value)}</Text>
    </View>
  );
}

/** For a parent (approves, the child then marks it as given) or an adult patient (logs their own dose). */
export function AdultDose({ meal, self }: { meal: Meal; self: boolean }) {
  const c = useColors();
  const { state, saveMeal } = useStore();
  const settings = state.settings!;
  const unit = settings.glucoseUnit;
  const now = new Date();
  const fresh = readingNear(state.readings, now, 15);
  const known = fresh?.mgdl ?? meal.bgBefore;
  const [bgText, setBgText] = useState(known == null ? '' : formatGlucose(known, unit));
  const [notLow, setNotLow] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [showHow, setShowHow] = useState(false);

  const status = doseStatus(meal, now);
  if (status === 'given') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Icon name="check" color={c.inRangeText} />
        <Text variant="headline" numeric>
          {givenUnits(meal) === 0 ? 'נרשם בלי אינסולין' : `ניתנו ${givenUnits(meal)} יח׳`}{meal.insulinGivenAt ? ` ב-${timeLabel(meal.insulinGivenAt)}` : ''}
        </Text>
      </View>
    );
  }

  const bg = parseGlucose(bgText, unit);
  const badBg = bgText.trim() !== '' && bg == null;
  const calc = badBg ? ({ status: 'blocked', reason: 'bad_bg' } as const) : calculateDose({ meal, meals: state.meals, settings, bg, confirmedNotLow: notLow, now });
  const low = isLow(bg) ? bg : isLow(fresh?.mgdl ?? null) ? fresh!.mgdl : null;
  const last = lastInsulin(state.meals, now, meal.id);
  const calculated = calc.status === 'ok' ? calc.units : null;

  const accept = (units: number) => {
    const withBg = bg == null ? meal : { ...meal, bgBefore: bg };
    const approved = approveDose(withBg, units, calculated, new Date());
    saveMeal(self ? markGiven(approved, new Date(), bg) : approved);
    setTyping(false);
    setConfirming(null);
  };
  const submitTyped = () => {
    const r = checkTypedDose(typed, settings);
    if ('error' in r) return setError(r.error);
    setError(null);
    if (r.needsConfirm && confirming !== r.units) return setConfirming(r.units);
    accept(r.units);
  };

  if (status === 'approved') {
    return (
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
          <Text variant="hero" numeric>{meal.dose!.units}</Text>
          <Text variant="headline" tone="secondary" style={{ paddingBottom: 6 }}>יח׳ אושרו ב-{timeLabel(meal.dose!.approvedAt)}</Text>
        </View>
        <Text tone="secondary">עוד לא סומן שהאינסולין הוזרק.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <Button kind="secondary" label="כבר הוזרק" onPress={() => saveMeal(markGiven(meal, new Date(), fresh?.mgdl ?? null))} />
          <Button kind="plain" label="ביטול האישור" onPress={() => saveMeal({ ...meal, dose: null })} />
        </View>
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      {low != null ? <LowAlert mgdl={low} unit={unit} /> : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, flexWrap: 'wrap' }}>
        <Field compact label="סוכר עכשיו (לא חובה)" suffix={unit} keyboardType="decimal-pad" value={bgText} onChangeText={setBgText} />
        {bgText.trim() === '' ? <Chip label="הסוכר לא נמוך" selected={notLow} onPress={() => setNotLow(!notLow)} /> : null}
      </View>

      {low != null ? null : calc.status === 'ok' ? (
        <View style={{ gap: space.md }}>
          <View accessible accessibilityLabel={`החישוב: ${calc.units} יחידות`}>
            <Text variant="footnote" tone="secondary">{calc.foodOnly ? 'החישוב לאוכל בלבד' : 'החישוב לפי ההגדרות שלכם'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
              <Text variant="display" numeric>{calc.units}</Text>
              <View style={{ paddingBottom: 10 }}>
                <Text variant="headline">יחידות</Text>
                {calc.low !== calc.high ? <Text variant="footnote" tone="secondary" numeric>טווח {ltr(`${calc.low}–${calc.high}`)}</Text> : null}
              </View>
            </View>
          </View>
          {calc.foodOnly ? (
            <Text variant="subhead" tone="secondary">מזינים {Math.round(meal.totalCarbs)} גרם במשאבה ומשווים. המשאבה מכירה את האינסולין הפעיל והתיקונים שלה, והאפליקציה לא.</Text>
          ) : null}
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: showHow }} onPress={() => setShowHow(!showHow)} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text variant="subhead" tone="action">{showHow ? 'הסתרת החישוב' : 'איך זה חושב?'}</Text>
          </Pressable>
          {showHow ? (
            <View style={{ gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: c.surfaceAlt }}>
              <Line label={`אוכל: ${Math.round(meal.totalCarbs)} ג׳, יחידה לכל ${calc.icr} ג׳`} value={`${calc.carbPart}`} />
              {calc.correctionPart != null ? <Line label={`תיקון ליעד ${formatGlucose(settings.targetBg, unit)}`} value={`${calc.correctionPart > 0 ? '+' : ''}${calc.correctionPart}`} /> : null}
              {calc.activeInsulin ? <Line label="פחות אינסולין שעוד פעיל, מתוך התיקון" value={`-${calc.activeInsulin}`} /> : null}
              <Line label="אחרי עיגול כלפי מטה" value={`${calc.units}`} />
            </View>
          ) : null}
        </View>
      ) : WHY[calc.reason] ? (
        <Text tone="secondary">{WHY[calc.reason]}</Text>
      ) : null}

      {last && last.minutesAgo < settings.insulinDurationHours * 60 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <Icon name="clock" size={18} color={c.textSecondary} />
          <Text variant="subhead" numeric style={{ flex: 1 }}>האינסולין הקודם: {last.units} יח׳, {last.minutesAgo < 1 ? 'ממש עכשיו' : `לפני ${formatDuration(last.minutesAgo)}`}</Text>
        </View>
      ) : null}

      {low != null ? null : (
        <>
          {calc.status === 'ok' && !typing ? (
            <Button haptic large label={calc.units === 0 ? 'אישור בלי אינסולין' : `${self ? 'הזרקתי' : 'אישור'} ${calc.units} יח׳`} onPress={() => accept(calc.units)} />
          ) : null}
          {typing ? (
            <View style={{ gap: space.md }}>
              <Field label="כמות אחרת" suffix="יח׳" keyboardType="decimal-pad" value={typed} onChangeText={(v) => { setTyped(v); setConfirming(null); setError(null); }} error={error} />
              {confirming != null ? <Text variant="headline" tone="low">{confirming} יחידות זו כמות גבוהה. ללחוץ שוב רק אם היא נכונה.</Text> : null}
              <Button haptic label={confirming != null ? `כן, ${confirming} יח׳` : self ? 'רישום הכמות' : 'אישור הכמות'} onPress={submitTyped} />
            </View>
          ) : (
            <Button kind="secondary" label={calc.status === 'ok' ? 'כמות אחרת' : self ? 'רישום כמות ידנית' : 'קביעת כמות ידנית'} onPress={() => setTyping(true)} />
          )}
        </>
      )}
    </View>
  );
}

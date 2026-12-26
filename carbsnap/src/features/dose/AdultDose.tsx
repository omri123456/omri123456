import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { DOSE_CALCULATION_FOR_ADULTS as CALC } from '../../domain/bolus/featureFlags';
import { calculateDose, checkTypedDose, doseStatus, givenUnits, lastInsulin, type DoseBlock, knownBg } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { formatDuration, readingNear } from '../../domain/glucoseCurve';
import { currentLow, logPast } from '../../domain/mealLoop';
import type { Meal } from '../../domain/types';
import { formatGlucose, parseGlucose } from '../../domain/units';
import { useStore } from '../../store/store';
import { ltr } from '../../ui/bidi';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { UnitsInput } from '../../ui/UnitsInput';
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
  const { state, approve, revoke, given, saveMeal } = useStore();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const settings = state.settings!;
  const unit = settings.glucoseUnit;
  const now = new Date();
  const fresh = readingNear(state.readings, now, 15);
  // A low written with another meal counts here too. MealAction starts this afresh when a new one appears.
  const standing = currentLow(state.meals, state.readings, now);
  const known = standing ?? knownBg(meal, fresh?.mgdl ?? null, now);
  const [bgText, setBgText] = useState(known == null ? '' : formatGlucose(known, unit));
  const [notLow, setNotLow] = useState(false);
  const [typing, setTyping] = useState(!CALC);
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
  // Only a new, higher value clears a typed low. Emptying the field does not.
  const low = isLow(bg) ? bg : isLow(fresh?.mgdl ?? null) ? fresh!.mgdl : bg == null ? standing : null;
  const again = low != null ? <Text variant="subhead" tone="secondary">אחרי שמטפלים ובודקים שוב, מעדכנים כאן את הערך.</Text> : null;
  const last = lastInsulin(state.meals, now, meal.id);
  const calculated = calc.status === 'ok' ? calc.units : null;

  const wait = async (work: Promise<string | null>) => {
    setBusy(true);
    setProblem(null);
    setProblem(await work);
    setBusy(false);
    setConfirming(null);
  };
  const accept = (units: number) => wait(approve(meal, units, calculated, bg, self, standing != null && bg != null && !isLow(bg)));
  const submitTyped = () => {
    const r = checkTypedDose(typed, settings);
    if ('error' in r) return setError(r.error);
    setError(null);
    if (r.needsConfirm && confirming !== r.units) return setConfirming(r.units);
    accept(r.units);
  };

  /** Shown before any amount is approved: the plainest guard against giving the same dose twice. */
  const previous = last && last.minutesAgo < (settings.insulinDurationHours || 4) * 60 ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <Icon name="clock" size={18} color={c.textSecondary} />
      <Text variant="subhead" numeric style={{ flex: 1 }}>האינסולין הקודם: {last.units} יח׳, {last.minutesAgo < 1 ? 'ממש עכשיו' : `לפני ${formatDuration(last.minutesAgo)}`}</Text>
    </View>
  ) : null;

  const trouble = problem ? <Text variant="subhead" tone="low" align="center" accessibilityLiveRegion="polite">{problem}</Text> : null;

  if (status === 'approved') {
    return (
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        {standing != null ? <View style={{ alignSelf: 'stretch' }}><LowAlert mgdl={standing} unit={unit} /></View> : null}
        <View>
          <Text variant="display" numeric align="center">{meal.dose!.units}</Text>
          <Text variant="headline" align="center">יחידות אושרו ב-{timeLabel(meal.dose!.approvedAt)}</Text>
          <Text tone="secondary" align="center">עוד לא סומן שהאינסולין הוזרק.</Text>
        </View>
        {trouble}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.xl }}>
          <Button kind="secondary" label="כבר הוזרק" disabled={busy} 
            // Already injected is a fact to keep, also when glucose is low by now.
            onPress={() => (standing != null ? saveMeal(logPast(meal, meal.dose!.units, new Date())) : given(meal, fresh?.mgdl ?? null))} />
          <Button kind="plain" label="ביטול האישור" disabled={busy} onPress={() => wait(revoke(meal))} />
        </View>
      </View>
    );
  }

  if (!CALC) {
    const n = Number(typed.trim().replace(',', '.'));
    const amount = typed.trim() === '' || !Number.isFinite(n) ? null : n;
    return (
      <View style={{ gap: space.xl }}>
        {low != null ? <LowAlert mgdl={low} unit={unit} /> : (
          <View style={{ gap: space.md }}>
            <UnitsInput value={typed} onChange={(v) => { setTyped(v); setConfirming(null); setError(null); }} step={settings.doseStep ?? 0.5} max={settings.maxDose ?? 30} error={error} />
            <Text variant="subhead" tone="secondary" align="center">{settings.deliveryMethod === 'pump' ? `מזינים ${Math.round(meal.totalCarbs)} גרם במשאבה, ורושמים כאן את הכמות שהיא חישבה.` : 'לפי היחס או המחשבון שקיבלתם מהצוות המטפל.'}</Text>
          </View>
        )}
        <Field label="סוכר עכשיו (לא חובה)" suffix={unit} keyboardType="decimal-pad" value={bgText} onChangeText={setBgText} error={badBg ? WHY.bad_bg : null} />
        {again}
        {low != null ? null : (
          <View style={{ gap: space.md }}>
            {previous}
            {confirming != null ? <Text variant="headline" tone="low" align="center">{confirming} יחידות זו כמות גבוהה. ללחוץ שוב רק אם היא נכונה.</Text> : null}
            {trouble}
            <Button haptic large disabled={busy || amount == null || badBg} onPress={submitTyped}
              label={busy ? 'שולחים…' : confirming != null ? `כן, ${confirming} יח׳` : amount == null ? (self ? 'רישום הכמות' : 'אישור הכמות') : amount === 0 ? 'אישור בלי אינסולין' : self ? `הזרקתי ${amount} יח׳` : `אישור ${amount} יח׳`} />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      {trouble}
      {low != null ? <LowAlert mgdl={low} unit={unit} /> : null}

      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.md, flexWrap: 'wrap' }}>
        <Field compact label="סוכר עכשיו (לא חובה)" suffix={unit} keyboardType="decimal-pad" value={bgText} onChangeText={setBgText} />
        {bgText.trim() === '' ? <Chip label="הסוכר לא נמוך" selected={notLow} onPress={() => setNotLow(!notLow)} /> : null}
      </View>
      {again}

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

      {previous}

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

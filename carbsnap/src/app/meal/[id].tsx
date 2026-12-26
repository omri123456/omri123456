import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SOURCE_LABEL_HE } from '../../data/catalog';
import { TAG_LABELS_HE } from '../../domain/clinicExport';
import { givenUnits } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { currentLow, mealLoop } from '../../domain/mealLoop';
import { formatDuration } from '../../domain/glucoseCurve';
import { formatGlucose } from '../../domain/units';
import { MealHero } from '../../features/meal/MealHero';
import { MealEditor } from '../../features/meal/MealEditor';
import { mealCurve, mealStats, mealTitle, shortName, slotLabel, timeLabel } from '../../features/meal/mealView';
import { canDeleteMeal, canEditMeal } from '../../domain/access';
import { useAudience, useCan, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { GlucoseValue } from '../../ui/GlucoseValue';
import { Divider, Row, Screen, Section } from '../../ui/Layout';
import { LoopSteps } from '../../features/loop/LoopSteps';
import { changeLine, lateText, loggedBy, loopText } from '../../features/loop/loopText';
import { MealAction, mealNeedsAdult } from '../../features/loop/MealAction';
import { useLoopContext } from '../../features/loop/useLoop';
import { ChildDose } from '../../features/dose/ChildDose';
import { LowAlert } from '../../features/dose/LowAlert';
import { PlateLegend } from '../../ui/Plate';
import { ResponseChart } from '../../ui/ResponseChart';
import { Text } from '../../ui/Text';
import { lift, useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function MealScreen() {
  const c = useColors();
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const { state, deleteMeal } = useStore();
  const meal = state.meals.find((m) => m.id === id);
  const audience = useAudience();
  const can = useCan();
  const [editing, setEditing] = useState(edit === '1');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ctx = useLoopContext(new Date());

  if (!meal) {
    return (
      <Screen title="הארוחה לא נמצאה">
        <Button label="חזרה" onPress={back} />
      </Screen>
    );
  }
  const unit = state.settings!.glucoseUnit;

  const mayEdit = canEditMeal(state.link, meal) && !(audience === 'child' && givenUnits(meal) != null);
  if (editing && mayEdit) {
    return (
      <Screen title="עריכת ארוחה" trailing={<Button kind="plain" label="ביטול" onPress={() => (edit === '1' ? back() : setEditing(false))} />}>
        <MealEditor initial={meal} onSaved={() => (edit === '1' ? back() : setEditing(false))} onDelete={canDeleteMeal(state.link, meal) ? () => { setEditing(false); setConfirmDelete(true); } : undefined} />
      </Screen>
    );
  }

  const loop = mealLoop(meal, ctx);
  const child = state.profile?.displayName?.trim() || 'הילד/ה';
  const words = loopText(loop, { name: child, self: audience === 'adult' }, unit);
  const late = lateText(loop);
  const standing = currentLow(state.meals, state.readings, ctx.now);
  // An old meal in the diary is not the place for it.
  const low = loop.insulin.state === 'given' || loop.insulin.state === 'unlogged' ? null : standing;
  const by = loggedBy(meal, state.members, state.link?.userId, child);
  const health = can('glucose.view');
  const showGlucose = health && state.profile?.showGlucose !== false;
  const pts = mealCurve(meal, state.readings);
  const stats = mealStats(meal, state.readings);
  const date = new Date(meal.eatenAt).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

  const line = <View style={{ height: 1, backgroundColor: c.surfaceAlt }} />;
  const helping = audience === 'care' && loop.insulin.state !== 'given' && loop.insulin.state !== 'unlogged';
  const action = !health ? null : audience === 'child' || helping ? <ChildDose meal={meal} helper={helping} /> : (
    <View style={{ gap: space.xl }}>
      <View style={{ gap: 4 }}>
        <Text variant="title" align="center" accessibilityRole="header">{words.title}</Text>
        {[words.text, by, late].filter(Boolean).map((t) => <Text key={t} tone="secondary" align="center" numeric>{t}</Text>)}
      </View>
      {low != null && loop.insulin.state === 'ask' ? <LowAlert mgdl={low} unit={unit} /> : null}
      <LoopSteps meal={meal} loop={loop} unit={unit} />
      {mealNeedsAdult(loop, meal) ? <MealAction meal={meal} loop={loop} self={audience === 'adult'} /> : null}
    </View>
  );

  return (
    <Screen overline={`${slotLabel(meal.eatenAt)}, ${date}, ${timeLabel(meal.eatenAt)}`} title={mealTitle(meal)} trailing={<Button kind="plain" icon="back" label="חזרה" onPress={back} />}>
          <View style={[styles.card, { backgroundColor: c.surface }, lift(c, 2)]}>
            {/* A low comes before the food: it is the first thing to read. */}
            {low != null ? <>{action}{line}</> : null}
            <MealHero items={meal.items} total={meal.totalCarbs} low={meal.carbsLow} high={meal.carbsHigh} photoUri={meal.photoUri} size={280} />
            <PlateLegend items={meal.items} names={(i) => shortName(i.nameHe)} />
            {low != null || !action ? null : <>{line}{action}</>}
          </View>

          {showGlucose && pts.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface }, lift(c, 2)]}>
            {pts.length > 0 ? (
              <>
                <Text variant="headline">הסוכר ב-3 השעות שאחרי</Text>
                <ResponseChart points={pts} unit={unit} height={170}
                  label={stats ? `שיא ${formatGlucose(stats.peak, unit)} אחרי ${formatDuration(stats.peakMinutes)}` : 'ערכי סוכר לפני ואחרי'} />
                {stats ? (
                  <Row style={{ justifyContent: 'space-around' }}>
                    {[
                      ['עלייה', stats.rise == null ? '—' : formatGlucose(Math.max(0, stats.rise), unit)],
                      ['שיא', `${formatGlucose(stats.peak, unit)}`],
                      ['זמן לשיא', formatDuration(stats.peakMinutes)],
                      ['חזר לטווח', stats.backInRangeMinutes == null ? '—' : formatDuration(stats.backInRangeMinutes)],
                    ].map(([k, v]) => (
                      <View key={k} style={{ alignItems: 'center' }} accessible accessibilityLabel={`${k}: ${v}`}>
                        <Text variant="headline" numeric align="center">{v}</Text>
                        <Text variant="caption" tone="secondary" align="center">{k}</Text>
                      </View>
                    ))}
                  </Row>
                ) : null}
              </>
            ) : null}
          </View>
          ) : null}

          {health || meal.tags.length || meal.note ? <Section heading="ביומן">
            <View style={{ gap: space.md }}>
              {health ? <>
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}><GlucoseValue label="סוכר לפני" mgdl={meal.bgBefore} unit={unit} /></View>
                <View style={{ flex: 1 }}><GlucoseValue label="סוכר כשעתיים אחרי" mgdl={meal.bgAfter2h} unit={unit} /></View>
              </Row>
              <Divider />
              <Row>
                <View style={{ flex: 1 }}>
                  <Text variant="footnote" tone="secondary">אינסולין לאוכל</Text>
                  <Text variant="title2" numeric tone={meal.mealInsulin == null ? 'secondary' : 'primary'}>{meal.mealInsulin == null ? '—' : `${meal.mealInsulin} יח׳`}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="footnote" tone="secondary">אינסולין לתיקון</Text>
                  <Text variant="title2" numeric tone={meal.correctionInsulin == null ? 'secondary' : 'primary'}>{meal.correctionInsulin == null ? '—' : `${meal.correctionInsulin} יח׳`}</Text>
                </View>
              </Row>
              </> : null}
              {meal.changes?.length ? (
                <>
                  <Divider />
                  <View style={{ gap: 4 }}>
                    <Text variant="footnote" tone="secondary">מה היה רשום קודם</Text>
                    {meal.changes.map((x, i) => <Text key={i} variant="subhead" numeric>{changeLine(x, unit, child, state.members, state.link?.userId)}</Text>)}
                  </View>
                </>
              ) : null}
              {meal.tags.length || meal.note ? (
                <>
                  {health ? <Divider /> : null}
                  <Text>{[...meal.tags.map((t) => TAG_LABELS_HE[t]), meal.note].filter(Boolean).join(' · ')}</Text>
                </>
              ) : null}
            </View>
          </Section> : null}

          <Section heading="מאיפה המספרים">
            {meal.items.map((it, i) => (
              <View key={it.id}>
                {i > 0 ? <Divider /> : null}
                <Row style={{ alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="headline">{shortName(it.nameHe)}</Text>
                    <Text variant="footnote" tone="secondary" numeric>
                      {Math.round(it.grams)} ג׳{it.portionLabel ? ` (${it.portionLabel})` : ''} · {it.carbsPer100g} ג׳ ל-100 ג׳{it.highFatOrProtein ? ' · עשיר בשומן' : ''}
                    </Text>
                    <Text variant="caption" tone="secondary">{it.nameHe} · {SOURCE_LABEL_HE[it.source === 'tzameret' ? 'tzameret' : it.source === 'label' ? 'label' : 'user']}</Text>
                  </View>
                  <Text variant="title2" numeric>{Math.round((it.grams * it.carbsPer100g) / 100)}</Text>
                </Row>
              </View>
            ))}
          </Section>

          {!mayEdit ? null : <Button kind="secondary" large label={meal.bgAfter2h == null ? 'השלמת ערכים ועריכה' : 'עריכה'} onPress={() => setEditing(true)} />}
          {confirmDelete ? (
            <View style={{ gap: space.sm }}>
              <Text>למחוק את הארוחה מהיומן? אי אפשר לבטל.{state.link && (givenUnits(meal) != null || meal.dose || meal.changes?.length || isLow(meal.bgBefore) || isLow(meal.bgAfter2h)) ? ' מה שנרשם בה על אינסולין וסוכר נשמר בשרת עד שמוחקים את היומן כולו.' : ''}</Text>
              <Button label="מחיקה" onPress={() => { deleteMeal(meal.id); back(); }} />
              <Button kind="secondary" label="ביטול" onPress={() => setConfirmDelete(false)} />
            </View>
          ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, padding: space.xl, gap: space.xl },
});

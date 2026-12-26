import { router } from 'expo-router';
import { Image, Pressable, View } from 'react-native';
import { clinicDay, clinicPhase, completeness, mealsInWindow } from '../../domain/clinicWeek';
import { DAYPART_PHOTOS } from '../../demo/photos';
import { canEditMeal } from '../../domain/access';
import { daypart, NEXT_MEAL_HE } from '../../domain/daypart';
import { givenUnits } from '../../domain/dose';
import { readingNear } from '../../domain/glucoseCurve';
import { currentLow, mealInFocus } from '../../domain/mealLoop';
import { useAudience, useCan, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Layout';
import { usePhoto } from '../../ui/Photo';
import { PlateLegend } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { lift, useColors, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { LowAlert } from '../dose/LowAlert';
import { LoopSteps } from '../loop/LoopSteps';
import { lateText, loggedBy, loopText } from '../loop/loopText';
import { MealAction, mealNeedsAdult } from '../loop/MealAction';
import { useLoopContext } from '../loop/useLoop';
import { MealHero } from '../meal/MealHero';
import { MealLine } from '../meal/MealLine';
import { mealTitle, shortName, timeLabel } from '../meal/mealView';
import { GlucoseStrip } from './GlucoseStrip';

/** One question answered at the top: is anything waiting for me? Below it, what was eaten and what was given. */
export function ParentHome({ self }: { self: boolean }) {
  const c = useColors();
  const wide = useWide();
  const { state } = useStore();
  const can = useCan();
  const care = useAudience() === 'care';
  const health = can('glucose.view');
  const now = new Date();
  const ctx = useLoopContext(now);
  const settings = state.settings!;
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todays = state.meals.filter((m) => new Date(m.eatenAt) >= dayStart).sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
  // Someone who sees only the food has no meal to act on: a missing entry would look like something undone.
  const focus = health ? mealInFocus(state.meals, ctx) : null;
  const name = state.profile?.displayName?.trim() || 'הילד/ה';
  const fresh = readingNear(state.readings, now, 15);
  const units = Math.round(todays.reduce((s, m) => s + (givenUnits(m) ?? 0), 0) * 10) / 10;
  const visit = state.clinicVisit;
  const clinic = visit && clinicPhase(visit.visitDate, now) === 'active' ? completeness(mealsInWindow(state.meals, visit.visitDate), now) : null;
  const part = daypart(now);

  // Until insulin is written down, a helper's screen gets its headline from the dose itself.
  const helping = care && focus != null && focus.loop.insulin.state !== 'given' && focus.loop.insulin.state !== 'unlogged';
  const words = focus ? loopText(focus.loop, { name, self }, settings.glucoseUnit) : null;
  const act = focus != null && mealNeedsAdult(focus.loop, focus.meal);
  // Approving needs every food and its grams in view. The later steps only need to know which meal it was.
  const approving = focus != null && ['waiting', 'approved', 'none'].includes(focus.loop.insulin.state) && act;
  const low = currentLow(state.meals, state.readings, now);
  const picture = usePhoto(focus?.meal.photoUri);
  const by = focus ? loggedBy(focus.meal, state.members, state.link?.userId, name) : null;
  const late = focus ? lateText(focus.loop) : null;
  const details = focus && words ? (
    <View style={{ gap: 4 }}>
      <Text variant="title" align="center" accessibilityRole="header">{helping ? mealTitle(focus.meal) : words.title}</Text>
      <Text tone="secondary" align="center" numeric>{helping ? '' : `${mealTitle(focus.meal)}, `}{timeLabel(focus.meal.eatenAt)}</Text>
      {(helping ? [] : [words.text, by, late]).filter(Boolean).map((t) => <Text key={t} tone="secondary" align="center" numeric>{t}</Text>)}
    </View>
  ) : null;

  return (
    <>
      {low != null && !approving ? <LowAlert mgdl={low} unit={settings.glucoseUnit} /> : null}

      {!focus ? (
        <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, padding: wide ? 40 : space.xl, gap: space.xl }, lift(c, 2)]}>
          <Text variant="title" align="center" accessibilityRole="header">{care ? (todays.length ? 'אין ארוחה פתוחה כרגע' : 'עוד לא נרשמו ארוחות היום') : NEXT_MEAL_HE[part]}</Text>
          {can('meals.add') ? <Button large kind={care ? 'secondary' : 'primary'} icon="camera" label="צילום ארוחה" onPress={() => router.push('/capture')} /> : null}
        </View>
      ) : approving ? (
        <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, padding: wide ? 40 : space.xl, gap: space.xxl }, lift(c, 2)]}>
          {details}
          {/* A low, or an amount that is ready to give, comes before the food: it is the first thing to read. */}
          <View style={wide ? { flexDirection: 'row', gap: 56 } : { flexDirection: low != null || (helping && focus.loop.insulin.state === 'approved') ? 'column-reverse' : 'column', gap: space.xxl }}>
            <View style={{ flex: wide ? 1 : undefined, gap: space.xl }}>
              <MealHero items={focus.meal.items} total={focus.meal.totalCarbs} low={focus.meal.carbsLow} high={focus.meal.carbsHigh} photoUri={focus.meal.photoUri} size={wide ? 300 : 240} />
              <View style={{ gap: space.sm }}>
                <PlateLegend items={focus.meal.items} names={(i) => shortName(i.nameHe)} />
                {canEditMeal(state.link, focus.meal) ? <Pressable accessibilityRole="button" onPress={() => router.push(`/meal/${focus.meal.id}?edit=1`)} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text tone="action">משהו לא נכון? תיקון הארוחה</Text>
                </Pressable> : null}
              </View>
            </View>
            <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center' }}>
              <MealAction meal={focus.meal} loop={focus.loop} self={self} />
            </View>
          </View>
        </View>
      ) : (
        <View style={[{ backgroundColor: c.surface, borderRadius: radius.xl, overflow: 'hidden', flexDirection: wide ? 'row' : 'column' }, lift(c, 2)]}>
          <Image source={picture ?? DAYPART_PHOTOS[part]} resizeMode="cover" accessibilityIgnoresInvertColors accessibilityLabel={picture ? mealTitle(focus.meal) : undefined}
            style={wide ? { width: '44%', height: 'auto', minHeight: 460 } : { width: '100%', height: 260 }} />
          <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center', padding: wide ? 40 : space.xl, gap: space.xl }}>
            {details}
            <LoopSteps meal={focus.meal} loop={focus.loop} unit={settings.glucoseUnit} />
            {act ? <MealAction meal={focus.meal} loop={focus.loop} self={self} /> : self ? <Button large icon="camera" label="צילום ארוחה" onPress={() => router.push('/capture')} /> : null}
          </View>
        </View>
      )}

      {todays.length ? (
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <Text variant="title2" accessibilityRole="header">היום</Text>
            <Text variant="subhead" tone="secondary" numeric>{Math.round(todays.reduce((s, m) => s + m.totalCarbs, 0))} ג׳ פחמימות{health ? `, ${units} יח׳` : ''}</Text>
          </View>
          {todays.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <View style={{ height: 1, backgroundColor: c.surfaceAlt, marginRight: 72 }} /> : null}
              <MealLine meal={m} now={now} onPress={() => router.push(`/meal/${m.id}`)} />
            </View>
          ))}
        </Section>
      ) : null}

      {health && state.profile?.showGlucose !== false ? <GlucoseStrip readings={state.readings} meals={todays} now={now} unit={state.settings!.glucoseUnit} /> : null}

      {clinic && visit ? (
        <Pressable accessibilityRole="button" onPress={() => router.push('/log?view=clinic')} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, minHeight: 44 }}>
          <Text variant="subhead" tone="secondary" numeric style={{ flex: 1 }}>
            שבוע לפני ביקורת, יום {clinicDay(visit.visitDate, now)} מתוך 7. {clinic.incomplete.length ? `ב-${clinic.incomplete.length} ארוחות חסר ערך` : 'היומן מלא'}
          </Text>
          <Text variant="subhead" tone="action">ליומן</Text>
        </Pressable>
      ) : null}
    </>
  );
}

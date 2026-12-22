import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { clinicDay, clinicPhase, completeness, mealsInWindow } from '../../domain/clinicWeek';
import { doseStatus, givenUnits, openMeal } from '../../domain/dose';
import { isLow } from '../../domain/glucose';
import { readingNear } from '../../domain/glucoseCurve';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Section } from '../../ui/Layout';
import { PlateLegend } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { useColors, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { AdultDose } from '../dose/AdultDose';
import { LowAlert } from '../dose/LowAlert';
import { MealHero } from '../meal/MealHero';
import { MealLine } from '../meal/MealLine';
import { mealTitle, shortName, timeLabel } from '../meal/mealView';
import { GlucoseStrip } from './GlucoseStrip';

/** One question answered at the top: is anything waiting for me? Below it, what was eaten and what was given. */
export function ParentHome({ self }: { self: boolean }) {
  const c = useColors();
  const wide = useWide();
  const { state } = useStore();
  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todays = state.meals.filter((m) => new Date(m.eatenAt) >= dayStart).sort((a, b) => a.eatenAt.localeCompare(b.eatenAt));
  const open = openMeal(state.meals, now);
  const latest = todays[todays.length - 1];
  const unlogged = todays.filter((m) => givenUnits(m) == null && m.id !== open?.id);
  const name = state.profile?.displayName?.trim() || 'הילד/ה';
  const fresh = readingNear(state.readings, now, 15);
  const units = Math.round(todays.reduce((s, m) => s + (givenUnits(m) ?? 0), 0) * 10) / 10;
  const visit = state.clinicVisit;
  const clinic = visit && clinicPhase(visit.visitDate, now) === 'active' ? completeness(mealsInWindow(state.meals, visit.visitDate), now) : null;

  return (
    <>
      {isLow(fresh?.mgdl ?? null) && !open ? <LowAlert mgdl={fresh!.mgdl} unit={state.settings!.glucoseUnit} /> : null}

      {open ? (
        <View style={{ backgroundColor: c.surface, borderRadius: radius.xl, padding: wide ? 40 : space.xl, gap: space.xxl }}>
          <View style={{ gap: 4 }}>
            <Text variant="title" align="center" accessibilityRole="header">
              {doseStatus(open, now) === 'approved' ? 'מחכים להזרקה' : self ? 'כמה להזריק?' : `${name} מחכה לאישור`}
            </Text>
            <Text tone="secondary" align="center" numeric>{mealTitle(open)}, {timeLabel(open.eatenAt)}</Text>
          </View>
          <View style={wide ? { flexDirection: 'row', gap: 56 } : { gap: space.xxl }}>
            <View style={{ flex: wide ? 1 : undefined, gap: space.xl }}>
              <MealHero items={open.items} total={open.totalCarbs} low={open.carbsLow} high={open.carbsHigh} photoUri={open.photoUri} size={wide ? 300 : 240} />
              <View style={{ gap: space.sm }}>
                <PlateLegend items={open.items} names={(i) => shortName(i.nameHe)} />
                <Pressable accessibilityRole="button" onPress={() => router.push(`/meal/${open.id}?edit=1`)} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text tone="action">משהו לא נכון? תיקון הארוחה</Text>
                </Pressable>
              </View>
            </View>
            <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center' }}>
              <AdultDose key={`${open.id}-${open.totalCarbs}`} meal={open} self={self} />
            </View>
          </View>
        </View>
      ) : (
        <View style={{ gap: space.sm, backgroundColor: c.surface, borderRadius: radius.xl, padding: wide ? 40 : space.xl }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {latest && !unlogged.length ? <Icon name="check" size={28} color={c.inRangeText} /> : null}
            <Text variant="title" accessibilityRole="header">{!latest ? 'עוד לא נרשמה ארוחה היום' : unlogged.length ? 'חסר רישום אינסולין' : 'הכול רשום'}</Text>
          </View>
          {latest ? (
            <Text tone="secondary" numeric>
              {unlogged.length
                ? `${mealTitle(unlogged[0])}, ${timeLabel(unlogged[0].eatenAt)}`
                : `הארוחה האחרונה: ${mealTitle(latest)}, ${timeLabel(latest.eatenAt)}. ${givenUnits(latest) ? `ניתנו ${givenUnits(latest)} יח׳.` : 'נרשם בלי אינסולין.'}`}
            </Text>
          ) : null}
          {self || !latest ? <View style={{ paddingTop: space.md }}><Button large icon="camera" label="צילום ארוחה" onPress={() => router.push('/capture')} /></View> : null}
        </View>
      )}

      {todays.length ? (
        <Section>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <Text variant="title2" accessibilityRole="header">היום</Text>
            <Text variant="subhead" tone="secondary" numeric>{Math.round(todays.reduce((s, m) => s + m.totalCarbs, 0))} ג׳ פחמימות, {units} יח׳</Text>
          </View>
          {todays.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <View style={{ height: 1, backgroundColor: c.surfaceAlt, marginRight: 72 }} /> : null}
              <MealLine meal={m} now={now} onPress={() => router.push(`/meal/${m.id}`)} />
            </View>
          ))}
        </Section>
      ) : null}

      {state.profile?.showGlucose !== false ? <GlucoseStrip readings={state.readings} meals={todays} now={now} unit={state.settings!.glucoseUnit} /> : null}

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

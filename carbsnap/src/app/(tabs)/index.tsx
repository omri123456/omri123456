import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { glucoseBand } from '../../domain/glucose';
import { missingFields } from '../../domain/clinicWeek';
import { timeInRange } from '../../domain/glucoseCurve';
import { formatGlucose } from '../../domain/units';
import { ClinicCard } from '../../features/clinic/ClinicCard';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { mealTitle, timeLabel } from '../../features/meal/mealView';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { DayChart, trendOf } from '../../ui/DayChart';
import { BAND_LABEL_HE } from '../../ui/GlucoseValue';
import { Icon, type IconName } from '../../ui/Icon';
import { Screen, Section } from '../../ui/Layout';
import { MealResponseCard } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

const TREND: Record<'up' | 'down' | 'flat', { icon: IconName; label: string }> = {
  up: { icon: 'trendUpSlight', label: 'עולה' },
  down: { icon: 'trendDownSlight', label: 'יורד' },
  flat: { icon: 'trendFlat', label: 'יציב' },
};

export default function Today() {
  const c = useColors();
  const { state } = useStore();
  const now = new Date();
  const unit = state.settings!.glucoseUnit;
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todays = state.meals.filter((m) => new Date(m.eatenAt) >= dayStart);
  const carbsToday = todays.reduce((s, m) => s + m.totalCarbs, 0);
  const readingsToday = state.readings.filter((r) => new Date(r.at) >= dayStart && new Date(r.at) <= now);
  const latest = readingsToday[readingsToday.length - 1];
  const fresh = latest && now.getTime() - new Date(latest.at).getTime() < 20 * 60000 ? latest : null;
  const trend = trendOf(readingsToday);
  const tir = timeInRange(readingsToday);
  const pendingAfter = todays.filter((m) => missingFields(m, now).includes('bgAfter2h'));
  const band = fresh ? glucoseBand(fresh.mgdl) : null;
  const bandTone = band === 'in_range' ? 'inRange' : band === 'high' ? 'high' : 'low';
  const initial = state.profile?.displayName?.trim().charAt(0);

  return (
    <Screen
      overline={now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}
      title="היום"
      trailing={
        <Pressable accessibilityRole="button" accessibilityLabel="פרופיל והגדרות" onPress={() => router.push('/settings')}
          style={[styles.avatar, { backgroundColor: c.surfaceAlt }]}>
          {initial ? <Text variant="headline" align="center">{initial}</Text> : <Icon name="person" color={c.textSecondary} size={20} />}
        </Pressable>
      }
    >
      <DemoBanner />

      {state.readings.length > 0 ? (
        <View style={[styles.hero, { backgroundColor: c.surface }]}>
          <View style={styles.heroTop}>
            <View style={{ gap: 2 }}>
              <Text variant="footnote" tone="secondary">סוכר עכשיו</Text>
              {fresh && band ? (
                <View style={styles.now} accessible accessibilityLabel={`סוכר עכשיו ${formatGlucose(fresh.mgdl, unit)} ${unit}, ${BAND_LABEL_HE[band]}${trend ? `, ${TREND[trend].label}` : ''}`}>
                  <Text variant="display" numeric>{formatGlucose(fresh.mgdl, unit)}</Text>
                  <View style={{ gap: 2 }}>
                    {trend ? <Icon name={TREND[trend].icon} size={26} color={c.text} /> : null}
                    <Text variant="caption" tone="secondary">{unit}</Text>
                  </View>
                </View>
              ) : (
                <Text variant="title2" tone="secondary">אין ערך עדכני</Text>
              )}
              {fresh && band ? (
                <Text variant="subhead" tone={bandTone}>
                  {BAND_LABEL_HE[band]}{trend ? ` · ${TREND[trend].label}` : ''} · {timeLabel(fresh.at)}
                </Text>
              ) : null}
            </View>
            <View style={styles.stats}>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="title" numeric>{tir == null ? '—' : `${Math.round(tir * 100)}%`}</Text>
                <Text variant="caption" tone="secondary">בטווח היום</Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="title" numeric>{Math.round(carbsToday)}</Text>
                <Text variant="caption" tone="secondary">ג׳ פחמימות</Text>
              </View>
            </View>
          </View>
          <DayChart readings={readingsToday} meals={todays} dayStart={dayStart} now={now} unit={unit} />
        </View>
      ) : null}

      {pendingAfter.length > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(`/meal/${pendingAfter[0].id}`)}
          style={[styles.nudge, { backgroundColor: c.surface }]}>
          <Icon name="bolt" size={20} color={c.actionText} />
          <Text style={{ flex: 1 }}>
            מחכה לסוכר אחרי {mealTitle(pendingAfter[0])} ({timeLabel(pendingAfter[0].eatenAt)})
          </Text>
          <Text tone="action" style={{ fontWeight: '600' }}>הוספה</Text>
        </Pressable>
      ) : null}

      {state.clinicVisit ? <ClinicCard visit={state.clinicVisit} meals={state.meals} now={now} compact /> : null}

      {todays.length === 0 ? (
        <Section>
          <View style={{ gap: space.md, alignItems: 'center', paddingVertical: space.lg }}>
            <Icon name="plate" size={40} color={c.textSecondary} />
            <Text variant="title2" align="center">עוד לא נרשמה ארוחה היום</Text>
            <Text tone="secondary" align="center">מצלמים את הצלחת ומקבלים מספר פחמימות עם טווח.</Text>
            <Button icon="camera" label="צילום ארוחה" onPress={() => router.push('/capture')} />
          </View>
        </Section>
      ) : (
        <View style={{ gap: space.md }}>
          <Text variant="title2" accessibilityRole="header">ארוחות היום</Text>
          {[...todays].map((m) => (
            <MealResponseCard key={m.id} meal={m} unit={unit} readings={state.readings} onPress={() => router.push(`/meal/${m.id}`)} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  hero: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
  heroTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md },
  now: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  stats: { gap: space.md, paddingTop: space.xs },
  nudge: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, minHeight: 56 },
});

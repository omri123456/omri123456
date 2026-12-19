import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { missingFields } from '../../domain/clinicWeek';
import { ClinicCard, MISSING_HE } from '../../features/clinic/ClinicCard';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Screen, Section } from '../../ui/Layout';
import { MealResponseCard } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';

export default function Today() {
  const c = useColors();
  const { state } = useStore();
  const now = new Date();
  const unit = state.settings!.glucoseUnit;
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todays = state.meals.filter((m) => new Date(m.eatenAt) >= startOfDay);
  const totalToday = todays.reduce((s, m) => s + m.totalCarbs, 0);
  const pendingAfter = todays.filter((m) => missingFields(m, now).includes('bgAfter2h'));

  return (
    <Screen
      title="היום"
      trailing={
        <Pressable accessibilityRole="button" accessibilityLabel="הגדרות" onPress={() => router.push('/settings')} style={{ padding: space.sm }}>
          <Icon name="settings" color={c.actionText} />
        </Pressable>
      }
    >
      <View style={{ gap: 2 }}>
        <Text tone="secondary">{now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        {todays.length > 0 ? (
          <Text variant="headline" numeric>
            {todays.length} ארוחות · {Math.round(totalToday)} גרם פחמימות
          </Text>
        ) : null}
      </View>

      {state.clinicVisit ? <ClinicCard visit={state.clinicVisit} meals={state.meals} now={now} /> : null}

      {pendingAfter.length > 0 ? (
        <Section heading="מחכה לערך">
          <View style={{ gap: space.sm }}>
            {pendingAfter.map((m) => (
              <Text key={m.id} tone="action" accessibilityRole="link" onPress={() => router.push(`/meal/${m.id}`)}>
                {MISSING_HE.bgAfter2h} לארוחה של {new Date(m.eatenAt).toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}
              </Text>
            ))}
          </View>
        </Section>
      ) : null}

      {todays.length === 0 ? (
        <Section>
          <View style={{ gap: space.md, alignItems: 'center', paddingVertical: space.lg }}>
            <Text variant="title2" align="center">עוד לא נרשמה ארוחה היום</Text>
            <Text tone="secondary" align="center">מצלמים את הצלחת ומקבלים מספר פחמימות עם טווח.</Text>
            <Button icon="camera" label="ארוחה חדשה" onPress={() => router.push('/capture')} />
          </View>
        </Section>
      ) : (
        <View style={{ gap: space.md }}>
          {todays.map((m) => (
            <MealResponseCard key={m.id} meal={m} unit={unit} onPress={() => router.push(`/meal/${m.id}`)} />
          ))}
        </View>
      )}
    </Screen>
  );
}

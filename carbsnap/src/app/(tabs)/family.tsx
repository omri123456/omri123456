import { View } from 'react-native';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { useStore } from '../../store/store';
import { Icon } from '../../ui/Icon';
import { Screen, Section } from '../../ui/Layout';
import { MealResponseCard } from '../../ui/MealResponseCard';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { space } from '../../ui/tokens';

export default function Family() {
  const c = useColors();
  const { state } = useStore();
  const latest = state.meals[0];
  return (
    <Screen title="משפחה">
      <DemoBanner />
      <Section>
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="family" color={c.actionText} />
            <Text variant="headline">חיבור הורה וילד · בקרוב</Text>
          </View>
          <Text tone="secondary">
            ההורה יקבל התראה על כל ארוחה, עם התמונה ומספר הפחמימות, ויוכל לתקן רשומה מרחוק. בני נוער יבחרו מה משותף. כל ילד גלוי רק לעצמו ולהורים שלו.
          </Text>
        </View>
      </Section>
      {latest ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline">כך ההורה יראה ארוחה</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.action }} />
            <Text variant="footnote" tone="secondary">התראה: {state.profile?.displayName || 'הילד/ה'} רשם/ה ארוחה</Text>
          </View>
          <MealResponseCard meal={latest} unit={state.settings!.glucoseUnit} readings={state.readings} />
        </View>
      ) : null}
      <Section heading="בהמשך">
        <Text tone="secondary">מצב מטפל: גישה מוגבלת בזמן לסייעת, מורה או סבתא, עם הוראות קצרות שההורה כותב.</Text>
      </Section>
    </Screen>
  );
}

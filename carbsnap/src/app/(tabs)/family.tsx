import { View } from 'react-native';
import { Screen, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { space } from '../../ui/tokens';

export default function Family() {
  return (
    <Screen title="משפחה">
      <Section heading="בקרוב">
        <View style={{ gap: space.md }}>
          <Text variant="headline">חיבור הורה וילד</Text>
          <Text tone="secondary">
            ההורה יקבל התראה על כל ארוחה, עם התמונה ומספר הפחמימות, ויוכל לתקן רשומה מרחוק. בני נוער יבחרו מה משותף.
          </Text>
          <Text tone="secondary">
            זה דורש חשבונות ושרת מאובטח, כך שכל ילד גלוי רק לעצמו ולהורים שלו. השלב הזה מגיע אחרי שהאתר עצמו עובד טוב.
          </Text>
        </View>
      </Section>
      <Section heading="בהמשך">
        <Text tone="secondary">מצב מטפל: גישה מוגבלת בזמן לסייעת, מורה או סבתא, עם הוראות קצרות שההורה כותב.</Text>
      </Section>
    </Screen>
  );
}

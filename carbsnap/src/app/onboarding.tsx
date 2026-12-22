import { useState } from 'react';
import { View } from 'react-native';
import { loadTzameretRows } from '../data/catalog';
import { buildDemoWeek } from '../demo/demoWeek';
import type { Role } from '../domain/types';
import { SettingsForm } from '../features/profile/SettingsForm';
import { useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip, Field } from '../ui/Field';
import { Row, Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';

const ROLES: { role: Role; label: string }[] = [
  { role: 'adult', label: 'אני מבוגר/ת עם סוכרת' },
  { role: 'teen', label: 'אני נער/ה עם סוכרת' },
  { role: 'parent', label: 'אני הורה לילד/ה עם סוכרת' },
  { role: 'kid', label: 'מצב ילד (ההורה מגדיר)' },
];

export default function Onboarding() {
  const { completeOnboarding, loadDemo } = useStore();
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [consent, setConsent] = useState(false);
  const minor = role === 'kid' || role === 'teen' || role === 'parent';

  if (step === 2 && role) {
    return (
      <Screen title="הפרופיל הרפואי">
        <Text tone="secondary">
          {role === 'parent' ? `ההגדרות של ${name || 'הילד/ה'}, ` : ''}לפי מה שקבע הצוות המטפל. אפשר לשנות בכל זמן בהגדרות.
        </Text>
        <SettingsForm
          initial={null}
          submitLabel="סיום והתחלה"
          onSubmit={(settings) =>
            completeOnboarding({ role, displayName: name.trim(), disclaimerAcceptedAt: new Date().toISOString() }, settings)
          }
        />
      </Screen>
    );
  }

  return (
    <Screen overline="CarbSnap" title="ברוכים הבאים">
      <Text variant="title2">מצלמים את הצלחת, רואים כמה פחמימות יש בה, ומאשרים כמה להזריק.</Text>
      <Text tone="secondary">
        ערכי הפחמימות מגיעים ממאגר התזונה הלאומי של משרד הבריאות (צמרת), עם טווח במקום מספר אחד. היומן לפני הביקורת מתמלא תוך כדי. בגרסה הזו הנתונים נשמרים רק במכשיר הזה.
      </Text>

      <Section>
        <View style={{ gap: space.sm }}>
          <Text variant="headline">רוצים לראות איך זה נראה?</Text>
          <Text tone="secondary">שבוע לדוגמה: ילד לדוגמה עם ארוחה שמחכה לאישור. המאכלים אמיתיים מהמאגר, הסוכר והאינסולין מדומים. אפשר למחוק בכל רגע.</Text>
          <Button kind="secondary" label={loadingDemo ? 'טוען…' : 'לנסות עם שבוע לדוגמה'} disabled={loadingDemo}
            onPress={async () => {
              setLoadingDemo(true);
              try {
                loadDemo(buildDemoWeek(await loadTzameretRows(), new Date()));
              } finally {
                setLoadingDemo(false);
              }
            }} />
        </View>
      </Section>

      <Text variant="title2" accessibilityRole="header">או להתחיל עם הנתונים שלי</Text>
      <Section heading="מי משתמש?">
        <View style={{ gap: space.sm }}>
          <Row style={{ flexWrap: 'wrap' }}>
            {ROLES.map((r) => (
              <Chip key={r.role} label={r.label} selected={role === r.role} onPress={() => setRole(r.role)} />
            ))}
          </Row>
          <Field label={role === 'parent' ? 'שם הילד/ה' : 'שם'} value={name} onChangeText={setName} />
        </View>
      </Section>

      <Section heading="חשוב לדעת">
        <View style={{ gap: space.md }}>
          <Text>
            האפליקציה אינה מכשיר רפואי. הפחמימות הן הערכה עם טווח. חישוב האינסולין משתמש רק בערכים שתזינו, ומבוגר בודק ומאשר כל כמות לפני שהיא מוצגת לילד.
          </Text>
          <Chip label="הבנתי. אאשר את ההגדרות מול הצוות המטפל" selected={accepted} onPress={() => setAccepted(!accepted)} />
          {minor ? (
            <Chip label="אני ההורה או האפוטרופוס ומסכים/ה לשמירת הנתונים" selected={consent} onPress={() => setConsent(!consent)} />
          ) : null}
        </View>
      </Section>

      <Button label="המשך" disabled={!role || !accepted || (minor && !consent)} onPress={() => setStep(2)} />
    </Screen>
  );
}

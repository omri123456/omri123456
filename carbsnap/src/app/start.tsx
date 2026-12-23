import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { cloud } from '../cloud/client';
import { DOSE_CALCULATION_FOR_ADULTS as CALC } from '../domain/bolus/featureFlags';
import type { Role } from '../domain/types';
import { Who } from '../features/profile/Who';
import { SettingsForm } from '../features/profile/SettingsForm';
import { useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip, Choice, Field } from '../ui/Field';
import { Screen, Section } from '../ui/Layout';
import { Mark } from '../ui/Logo';
import { Rise } from '../ui/motion';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';

export default function Start() {
  const { completeOnboarding } = useStore();
  const [step, setStep] = useState<1 | 2>(1);
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [consent, setConsent] = useState(false);

  const back = (to: () => void) => <Button kind="plain" icon="back" label="חזרה" onPress={to} />;
  /** The ring fills with every answer; the diary opens when it is whole. */
  const progress = (filled: number) => (
    <View accessible accessibilityLabel={`${filled} מתוך 3 חלקים מוכנים`} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Mark size={52} filled={filled} />
      <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>{filled === 0 ? 'שלושה דברים קצרים, והיומן נפתח.' : filled === 1 ? 'עוד שניים.' : 'נשאר רק האחרון.'}</Text>
    </View>
  );

  if (step === 2 && role) {
    return (
      <Screen key="medical" title="ההגדרות הרפואיות" trailing={back(() => setStep(1))}>
        {progress(2)}
        <Text tone="secondary">
          {role === 'parent' ? `ההגדרות של ${name.trim() || 'הילד/ה'}, ` : ''}לפי מה שקבע הצוות המטפל. אפשר לשנות בכל זמן.
        </Text>
        <SettingsForm initial={null} submitLabel="סיום" onSubmit={(settings) => {
          completeOnboarding({ role, displayName: name.trim(), disclaimerAcceptedAt: new Date().toISOString() }, settings);
          // The screens behind this one appear only once the profile exists.
          if (cloud) setTimeout(() => router.push('/account'), 0);
        }} />
      </Screen>
    );
  }

  return (
    <Screen key="who" title="מי מנהל את הסוכרת?" trailing={back(() => router.replace('/welcome'))}>
      {progress(!role ? 0 : accepted && consent ? 2 : 1)}
      <View style={{ gap: space.md }} accessibilityRole="radiogroup">
        <Choice picture={<Who two />} title="אני הורה" text="הילד או הילדה מצלמים, ואני מאשר/ת את הכמות." selected={role === 'parent'} onPress={() => setRole('parent')} />
        <Choice picture={<Who two={false} />} title="אני, לעצמי" text="מגיל 18. מצלמים, רושמים, ורואים הכול במקום אחד." selected={role === 'adult'} onPress={() => setRole('adult')} />
      </View>
      {role ? (
        <Rise style={{ gap: space.xl }}>
          <Field label={role === 'parent' ? 'השם של הילד או הילדה' : 'השם שלך (לא חובה)'} value={name} onChangeText={setName} />
          <Section heading="לפני שמתחילים">
            <View style={{ gap: space.lg, alignItems: 'flex-start' }}>
              <Text>
                CarbSnap אינה מכשיר רפואי. הפחמימות הן הערכה עם טווח, ולפעמים היא טועה.{' '}
                {CALC ? 'חישוב האינסולין משתמש רק בערכים שתזינו, ומבוגר בודק ומאשר כל כמות.' : 'האפליקציה לא ממליצה כמה אינסולין להזריק. את הכמות קובעים לפי המשאבה או התוכנית של הצוות המטפל.'}
              </Text>
              <Chip label="הבנתי" selected={accepted} onPress={() => setAccepted(!accepted)} />
              <Chip label={role === 'parent' ? 'אני ההורה או האפוטרופוס, ומסכים/ה לשמירת הנתונים' : 'מלאו לי 18, ואני מסכים/ה לשמירת הנתונים'} selected={consent} onPress={() => setConsent(!consent)} />
            </View>
          </Section>
          <Button large label="המשך" disabled={!accepted || !consent} onPress={() => setStep(2)} />
        </Rise>
      ) : null}
      <Text variant="footnote" tone="secondary">מתחת לגיל 18? הורה פותח את היומן, ונותן קוד לחיבור הטלפון שלך.</Text>
    </Screen>
  );
}

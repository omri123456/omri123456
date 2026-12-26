import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { problemText, rpc } from '../cloud/api';
import type { PatientSettings } from '../domain/types';
import { SettingsForm } from '../features/profile/SettingsForm';
import { CONSENT_VERSION, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip, Field } from '../ui/Field';
import { Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';

const back = () => (router.canGoBack() ? router.back() : router.replace('/family'));

/** Another child in the same family: a diary of their own, with its own settings and its own people. */
export default function AddChild() {
  const { state, switchTo } = useStore();
  const { link } = state;
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!link || (link.preset !== 'parent' && link.preset !== 'self')) return <Redirect href="/" />;

  const create = async (settings: PatientSettings) => {
    if (busy) return;
    if (!name.trim() || !consent) return setProblem(!name.trim() ? 'כותבים את השם של הילד או הילדה.' : 'צריך את ההסכמה שלכם לשמירת הנתונים.');
    setBusy(true);
    setProblem(null);
    try {
      const id = await rpc<string>('create_patient', { p_name: name.trim(), p_role: 'guardian', p_settings: settings, p_consent: CONSENT_VERSION, p_family: link.familyId });
      const p = await switchTo(id);
      if (p) return setProblem(`היומן נפתח, אבל לא עברנו אליו. ${p}`);
      setTimeout(() => router.dismissTo('/family'), 0);
    } catch (e) {
      setProblem(problemText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen title="הוספת ילד או ילדה" trailing={<Button kind="plain" label="ביטול" onPress={back} />}>
      <Text tone="secondary">לכל ילד יומן נפרד. מי שרואה את היומן שפתוח עכשיו לא רואה את החדש, עד שמזמינים גם אליו.</Text>
      <Section>
        <View style={{ gap: space.lg, alignItems: 'stretch' }}>
          <Field label="השם של הילד או הילדה" value={name} onChangeText={setName} />
          <Chip label="אני ההורה או האפוטרופוס, ומסכים/ה לשמירת הנתונים" selected={consent} onPress={() => setConsent(!consent)} />
        </View>
      </Section>
      <Text variant="title2" accessibilityRole="header">ההגדרות הרפואיות</Text>
      <SettingsForm initial={null} submitLabel={busy ? 'פותחים…' : 'פתיחת היומן'} onSubmit={create} />
      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
    </Screen>
  );
}

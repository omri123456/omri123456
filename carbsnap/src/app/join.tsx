import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ensurePhoneSession, join, problemText, whoAmI, CloudError, type Offer } from '../cloud/api';
import { cloud } from '../cloud/client';
import { PERMISSION_HE, presetHe } from '../domain/access';
import { untilText } from '../features/family/names';
import { CONSENT_VERSION, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip, Field } from '../ui/Field';
import { Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { space } from '../ui/tokens';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Connects this phone to a diary with a code from a parent. A child needs no account; an adult signs in, sees what the code opens, and agrees. */
export default function Join() {
  const { state, openDiary, switchTo } = useStore();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [agreed, setAgreed] = useState(false);
  // Runs again on the way back from signing in.
  useFocusEffect(useCallback(() => {
    whoAmI().then((me) => {
      if (me && !me.anonymous) {
        setNeedsAccount(false);
        setProblem(null);
      }
    });
  }, []));
  const hasLocal = !!state.profile && !state.isDemo && !state.link;

  const connect = async () => {
    setBusy(true);
    setProblem(null);
    setNeedsAccount(false);
    try {
      await ensurePhoneSession();
      const r = await join(code, name.trim(), offer ? CONSENT_VERSION : null);
      if ('offer' in r) setOffer(r.offer);
      else {
        // The diary that is open here stays in the list next to the new one.
        const p = state.link ? await switchTo(r.patientId) : await openDiary(r.patientId);
        if (p) setProblem(`הגישה נפתחה, אבל לא עברנו ליומן. ${p}`);
        else setTimeout(() => router.dismissTo('/'), 0);
      }
    } catch (e) {
      setNeedsAccount(e instanceof CloudError && e.code === 'sign_in_first');
      setProblem(problemText(e));
    }
    setBusy(false);
  };

  if (offer) {
    const people = offer.people.map((p) => p.name || 'בלי שם').join(', ');
    return (
      <Screen key="offer" title={`היומן של ${people}`} trailing={<Button kind="plain" label="ביטול" onPress={leave} />}>
        <Section heading="מה נפתח לך">
          <View style={{ gap: space.sm }}>
            <Text variant="headline" numeric>{[presetHe(offer.preset, offer.people[0]?.kind), untilText(offer.until)].filter(Boolean).join(', ')}</Text>
            {offer.permissions.filter((p) => p !== 'alerts.receive').map((p) => <Text key={p}>{PERMISSION_HE[p]}</Text>)}
          </View>
        </Section>
        <Text tone="secondary">זה מידע רפואי{offer.people[0]?.kind === 'adult' ? '' : ' על ילד או ילדה'}. מי שהזמין אותך רואה מתי נכנסת, ויכול לשנות או לסיים את הגישה. השם שלך ומה שתרשמו ביומן נשמרים בשרת.</Text>
        <Field label="איך לקרוא לך ביומן?" placeholder="למשל: אבא, סבתא" value={name} onChangeText={setName} />
        {hasLocal ? <Text>מה שנרשם עד עכשיו במכשיר הזה יימחק ויוחלף ביומן המשותף.</Text> : null}
        <View style={{ alignItems: 'flex-start' }}><Chip label="מסכים/ה, ואשמור על הפרטיות של היומן" selected={agreed} onPress={() => setAgreed(!agreed)} /></View>
        {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
        <Button large label={busy ? 'פותחים…' : 'פתיחת היומן'} disabled={busy || !agreed || !name.trim()} onPress={connect} />
      </Screen>
    );
  }
  return (
    <Screen key="code" title="חיבור עם קוד" trailing={<Button kind="plain" label="ביטול" onPress={leave} />}>
      {!cloud ? <Text>הגרסה הזו לא מחוברת לשרת, ולכן אי אפשר לחבר טלפונים.</Text> : (
        <>
          <Text tone="secondary">את הקוד מקבלים ממי שמנהל את היומן: בטלפון שלו, בלשונית משפחה.</Text>
          <Section>
            <Field label="קוד בן 8 תווים" value={code} code autoFocus error={problem}
              onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} />
          </Section>
          {hasLocal ? <Text>מה שנרשם עד עכשיו במכשיר הזה יימחק ויוחלף ביומן המשותף.</Text> : null}
          {needsAccount ? <Button kind="secondary" large label="התחברות עם מייל" onPress={() => router.push('/account?join=1')} /> : null}
          <Button large label={busy ? 'מחברים…' : 'חיבור הטלפון'} disabled={busy || code.length < 8} onPress={connect} />
        </>
      )}
    </Screen>
  );
}

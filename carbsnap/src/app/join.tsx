import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ensurePhoneSession, join, problemText, whoAmI, CloudError } from '../cloud/api';
import { cloud } from '../cloud/client';
import { useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Connects this phone to a diary with a code from a parent. A child needs no account; another parent signs in first. */
export default function Join() {
  const { state, openDiary } = useStore();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  // Runs again on the way back from signing in.
  useFocusEffect(useCallback(() => {
    whoAmI().then((me) => {
      setSignedIn(!!me && !me.anonymous);
      if (me && !me.anonymous) {
        setNeedsAccount(false);
        setProblem(null);
      }
    });
  }, []));
  const hasLocal = !!state.profile && !state.isDemo;

  const connect = async () => {
    setBusy(true);
    setProblem(null);
    setNeedsAccount(false);
    try {
      await ensurePhoneSession();
      const { patientId, role } = await join(code, name.trim());
      await openDiary(patientId, role);
      setTimeout(() => router.dismissTo('/'), 0);
    } catch (e) {
      setNeedsAccount(e instanceof CloudError && e.code === 'sign_in_first');
      setProblem(problemText(e));
    }
    setBusy(false);
  };

  return (
    <Screen title="חיבור עם קוד" trailing={<Button kind="plain" label="ביטול" onPress={leave} />}>
      {!cloud ? <Text>הגרסה הזו לא מחוברת לשרת, ולכן אי אפשר לחבר טלפונים.</Text> : (
        <>
          <Text tone="secondary">את הקוד מקבלים מההורה: בטלפון שלו, בלשונית משפחה.</Text>
          <Section>
            <Field label="קוד בן 8 תווים" value={code} code autoFocus error={problem}
              onChangeText={(v) => setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))} />
          </Section>
          {signedIn ? <Field label="איך לקרוא לך ביומן?" placeholder="למשל: אבא, סבתא" value={name} onChangeText={setName} /> : null}
          {hasLocal ? <Text>מה שנרשם עד עכשיו במכשיר הזה יימחק ויוחלף ביומן המשותף.</Text> : null}
          {needsAccount ? <Button kind="secondary" large label="התחברות עם מייל" onPress={() => router.push('/account?join=1')} /> : null}
          <Button large label={busy ? 'מחברים…' : 'חיבור הטלפון'} disabled={busy || code.length < 8} onPress={connect} />
        </>
      )}
    </Screen>
  );
}

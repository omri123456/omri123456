import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { confirmCode, fetchProfiles, problemText, sendCode, signOut, whoAmI } from '../cloud/api';
import { cloud } from '../cloud/client';
import { useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { useColors } from '../ui/theme';
import { space } from '../ui/tokens';

type Stage = 'checking' | 'email' | 'code' | 'conflict' | 'other';
/** Goes back to a screen that is already open, so there are never two copies of it. */
const go = (href: Href) => router.dismissTo(href);
const leave = () => (router.canGoBack() ? router.back() : go('/'));

/** Email, then the code from it. After that the diary on this phone becomes a shared one, or the account's diary opens here. */
export default function Account() {
  const c = useColors();
  const { join } = useLocalSearchParams<{ join?: string }>();
  const { state, shareDiary, openDiary, refresh } = useStore();
  const [stage, setStage] = useState<Stage>('checking');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [found, setFound] = useState<string | null>(null);
  const local = !!state.profile && !!state.settings && !state.isDemo;

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (e) {
      setProblem(problemText(e));
    }
    setBusy(false);
  };

  /** Signed in: decide what this phone should show. */
  const settle = async () => {
    const me = await whoAmI();
    if (state.link) {
      if (me?.id !== state.link.userId) return setStage('other');
      await refresh();
      return go('/');
    }
    if (join) return go('/join');
    // One that needs a look comes first.
    const diaries = await fetchProfiles();
    const diary = (diaries.find((p) => p.low != null) ?? diaries.find((p) => p.waiting) ?? diaries[0])?.id;
    if (diary && local) {
      setFound(diary);
      return setStage('conflict');
    }
    if (diary) {
      await openDiary(diary);
      setTimeout(() => go('/'), 0);
      return;
    }
    if (!local) return router.replace('/start');
    await shareDiary();
    go('/family');
  };

  useEffect(() => {
    if (!cloud) return;
    whoAmI().then((me) => {
      if (!me || me.anonymous) return setStage('email');
      setEmail(me.email ?? '');
      run(settle).then(() => setStage((s) => (s === 'checking' ? 'email' : s)));
    });
  }, []);

  const back = <Button kind="plain" label={local && !state.link ? 'לא עכשיו' : 'ביטול'} onPress={leave} />;

  if (!cloud) {
    return (
      <Screen title="חשבון" trailing={back}>
        <Text>הגרסה הזו לא מחוברת לשרת. הכול נשמר רק במכשיר הזה.</Text>
      </Screen>
    );
  }
  if (stage === 'checking') {
    return <Screen title="רגע אחד"><ActivityIndicator color={c.action} /></Screen>;
  }
  if (stage === 'conflict') {
    return (
      <Screen title="לחשבון הזה כבר יש יומן">
        <Text>אפשר לפתוח אותו כאן. מה שנרשם עד עכשיו במכשיר הזה יימחק, ואי אפשר לשחזר אותו.</Text>
        {problem ? <Text tone="low">{problem}</Text> : null}
        <Button large label="פתיחת היומן מהחשבון" disabled={busy} onPress={() => run(async () => {
          await openDiary(found!);
          setTimeout(() => go('/'), 0);
        })} />
        <Button kind="secondary" large label="להישאר עם מה שבמכשיר" disabled={busy} onPress={() => run(async () => { await signOut(); leave(); })} />
      </Screen>
    );
  }
  if (stage === 'other') {
    return (
      <Screen title="זה חשבון אחר">
        <Text>היומן שבטלפון הזה שייך לכתובת מייל אחרת. מתחברים עם הכתובת שאיתה נפתח כאן היומן.</Text>
        <Button large label="ניסיון נוסף" onPress={() => run(async () => { await signOut(); setEmail(''); setCode(''); setStage('email'); })} />
      </Screen>
    );
  }
  if (stage === 'code') {
    return (
      <Screen key="code" title="הקוד מהמייל" trailing={back}>
        <Text tone="secondary">שלחנו קוד בן 6 ספרות אל {email}.</Text>
        <Section>
          <Field label="קוד" value={code} onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" error={problem} code autoFocus />
        </Section>
        <Button large label={busy ? 'בודקים…' : 'כניסה'} disabled={busy || code.length < 6} onPress={() => run(async () => { await confirmCode(email, code); await settle(); })} />
        <Button kind="plain" label="כתובת אחרת, או קוד חדש" onPress={() => { setCode(''); setProblem(null); setStage('email'); }} />
      </Screen>
    );
  }
  return (
    <Screen key="email" title={state.link ? 'התחברות מחדש' : local ? 'לשמור גם בחשבון' : 'התחברות'} trailing={back}>
      <Text tone="secondary">
        {local && !state.link ? 'עם חשבון היומן נשמר גם אם הטלפון אובד, ואפשר לחבר טלפון נוסף. בלי חשבון הכול נשאר במכשיר הזה.' : 'בלי סיסמה. שולחים קוד למייל.'}
      </Text>
      <Section>
        <Field label="מייל" value={email} onChangeText={setEmail} keyboardType="email-address" error={problem} ltr />
      </Section>
      <View style={{ gap: space.md }}>
        <Button large label={busy ? 'שולחים…' : 'שליחת קוד'} disabled={busy || !/^\S+@\S+\.\S+$/.test(email.trim())}
          onPress={() => run(async () => { setEmail(email.trim()); await sendCode(email.trim()); setStage('code'); })} />
        {local && !state.link ? <Text variant="footnote" tone="secondary">היומן, ההגדרות הרפואיות ותמונות האוכל יישמרו בשרת. רק מי שהזמנתם רואה אותם, כל אחד לפי מה שבחרתם, ואפשר למחוק הכול מההגדרות.</Text> : null}
      </View>
    </Screen>
  );
}

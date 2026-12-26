import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { problemText, rpc, signOutOthers, whoAmI } from '../cloud/api';
import { cloud } from '../cloud/client';
import { downloadText } from '../features/clinic/exportFile';
import { ReadOnlySettings } from '../features/profile/ReadOnlySettings';
import { CLAUDE_PAGE } from '../features/recognize/claudePage';
import { SettingsForm } from '../features/profile/SettingsForm';
import { useAudience, useCan, useStore } from '../store/store';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { Divider, Row, Screen, Section } from '../ui/Layout';
import { Text } from '../ui/Text';
import { useColors } from '../ui/theme';
import { space } from '../ui/tokens';

const SOURCE_HE = { label: 'מתווית', user: 'הוזן ידנית', tzameret: 'צמרת', usda: 'USDA' } as const;

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function Settings() {
  const c = useColors();
  const { state, updateProfile, updateSettings, removeFood, removeSavedMeal, resetAll, allowPhotos, closeDiary } = useStore();
  const can = useCan();
  const audience = useAudience();
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<'out' | 'delete' | 'diary' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    if (state.link) whoAmI().then((me) => setEmail(me?.email ?? null));
  }, [state.link]);
  const run = async (work: () => Promise<string | void>) => {
    setProblem(null);
    setDone(null);
    try {
      setDone((await work()) || null);
    } catch (e) {
      setProblem(problemText(e));
    }
  };
  const deleteAccount = () => run(async () => {
    await rpc('delete_my_account');
    resetAll();
  });
  const deleteDiary = () => run(async () => {
    await rpc('delete_patient', { p_patient: state.link!.patientId });
    await closeDiary();
    setTimeout(() => router.dismissTo('/'), 0);
  });
  const downloadAll = () => run(async () => {
    const data = await rpc('export_profile', { p_patient: state.link!.patientId });
    return (await downloadText('carbsnap-data.json', JSON.stringify(data, null, 2), 'application/json')) ? 'הקובץ ירד למכשיר.' : undefined;
  });
  const own = state.link?.owner;
  const name = state.profile?.displayName?.trim();

  if (audience === 'child' && state.link && !can('settings.view')) return <Redirect href="/" />;
  return (
    <Screen title="הגדרות" trailing={<Button kind="plain" icon="back" label="חזרה" onPress={back} />}>
      {!can('settings.edit') ? (can('settings.view') ? <ReadOnlySettings settings={state.settings!} /> : null) : <SettingsForm key={state.link?.patientId} initial={state.settings} submitLabel="שמירת ההגדרות" onSubmit={(s) => { updateSettings(s); setSaved(true); }} />}
      {saved ? <Text tone="inRange" accessibilityLiveRegion="polite">ההגדרות נשמרו.</Text> : null}

      {can('glucose.view') ? <Section heading="סוכר על המסך" footer="אפשר להשתמש באפליקציה בלי סוכר בכלל. התראה על סוכר נמוך מופיעה גם כשהגרפים מוסתרים.">
        <Row><Chip label="להציג סוכר וגרפים" selected={state.profile?.showGlucose !== false}
          onPress={() => state.profile && updateProfile({ ...state.profile, showGlucose: state.profile.showGlucose === false })} /></Row>
      </Section> : null}

      {!CLAUDE_PAGE && audience !== 'child' && can('settings.edit') ? (
        <Section heading="זיהוי אוכל מתמונות" footer="כשהזיהוי פעיל, תמונות האוכל ומה שכותבים עליו נשלחים לשירות הזיהוי של Anthropic. השם, היומן ונתוני הסוכר מהיומן לא נשלחים.">
          <Row><Chip label="לזהות אוכל מתמונות" selected={state.photosAllowed} onPress={() => run(async () => { const p = await allowPhotos(!state.photosAllowed); if (p) setProblem(p); })} /></Row>
        </Section>
      ) : null}

      {can('meals.edit_all') ? <>
      <Section heading="המאכלים שלי" footer="ערכי פחמימות ל-100 גרם, כפי שהוזנו.">
        {state.foods.length === 0 ? (
          <Text tone="secondary">עוד אין מאכלים. מוסיפים אותם במסך הצילום.</Text>
        ) : (
          state.foods.map((f, i) => (
            <View key={f.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Text style={{ flex: 1 }}>{f.nameHe}</Text>
                <Text variant="footnote" tone="secondary" numeric>{f.carbsPer100g} ג׳ · {SOURCE_HE[f.source]}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`מחיקת ${f.nameHe}`} onPress={() => removeFood(f.id)} style={{ padding: space.sm }}>
                  <Icon name="close" size={18} color={c.textSecondary} />
                </Pressable>
              </Row>
            </View>
          ))
        )}
      </Section>

      <Section heading="הארוחות הקבועות שלי">
        {state.savedMeals.length === 0 ? (
          <Text tone="secondary">שומרים ארוחה כקבועה במסך הצילום.</Text>
        ) : (
          state.savedMeals.map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Text style={{ flex: 1 }}>{m.name}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`מחיקת ${m.name}`} onPress={() => removeSavedMeal(m.id)} style={{ padding: space.sm }}>
                  <Icon name="close" size={18} color={c.textSecondary} />
                </Pressable>
              </Row>
            </View>
          ))
        )}
      </Section>
      </> : null}

      {state.link && audience === 'child' ? null : state.link ? (<>
        {own || can('report.export') ? (
        <Section heading={name ? `היומן של ${name}` : 'היומן'}>
          <View style={{ gap: space.md }}>
            {leaving === 'diary' ? (
              <>
                <Text>היומן יימחק לתמיד, אצל כל מי שרואה אותו, עם כל הארוחות וההיסטוריה. אי אפשר לשחזר. כדאי להוריד קודם את הנתונים.</Text>
                <Row style={{ flexWrap: 'wrap' }}>
                  <Button label="מחיקת היומן לתמיד" onPress={deleteDiary} />
                  <Button kind="secondary" label="ביטול" onPress={() => setLeaving(null)} />
                </Row>
              </>
            ) : (
              <Row style={{ flexWrap: 'wrap', gap: space.xl }}>
                {can('report.export') ? <Button kind="secondary" label="הורדת כל הנתונים" onPress={downloadAll} /> : null}
                {own ? <Button kind="plain" label="מחיקת היומן" onPress={() => setLeaving('diary')} /> : null}
              </Row>
            )}
          </View>
        </Section>
        ) : null}
        <Section heading="חשבון">
          <View style={{ gap: space.md }}>
            {email ? <Text>{email}</Text> : null}
            <Text tone="secondary">היומן נשמר בשרת, ורואים אותו רק מי שבלשונית משפחה.</Text>
            {leaving === 'out' ? (
              <>
                <Text>{state.outbox.length ? 'יש רישומים שעוד לא נשלחו ליומן המשותף. אם מתנתקים עכשיו הם יימחקו.' : 'היומן יוסר מהטלפון הזה. הוא נשאר בחשבון, ואפשר להתחבר שוב.'}</Text>
                <Row style={{ flexWrap: 'wrap' }}>
                  <Button label="התנתקות" onPress={resetAll} />
                  <Button kind="secondary" label="ביטול" onPress={() => setLeaving(null)} />
                </Row>
              </>
            ) : leaving === 'delete' ? (
              <>
                <Text>{state.profiles.some((p) => p.owner) ? 'החשבון וכל היומנים שפתחתם בו יימחקו לתמיד, גם מכל הטלפונים המחוברים. אי אפשר לשחזר.' : 'החשבון יימחק לתמיד. היומן נשאר אצל מי שפתח אותו.'}</Text>
                <Row style={{ flexWrap: 'wrap' }}>
                  <Button label="מחיקה לתמיד" onPress={deleteAccount} />
                  <Button kind="secondary" label="ביטול" onPress={() => setLeaving(null)} />
                </Row>
              </>
            ) : (
              <Row style={{ flexWrap: 'wrap', gap: space.xl }}>
                <Button kind="secondary" label="התנתקות מהטלפון הזה" onPress={() => setLeaving('out')} />
                <Button kind="plain" label="יציאה מכל המכשירים האחרים שלי" onPress={() => run(async () => { await signOutOthers(); return 'המכשירים האחרים שלך ינותקו תוך שעה.'; })} />
                <Button kind="plain" label="מחיקת החשבון" onPress={() => setLeaving('delete')} />
              </Row>
            )}
          </View>
        </Section>
        {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
        {done ? <Text tone="inRange" accessibilityLiveRegion="polite">{done}</Text> : null}
      </>) : (
      <Section heading="נתונים" footer="הכול נשמר רק במכשיר הזה. ניקוי נתוני הדפדפן מוחק את היומן.">
        {cloud && !state.isDemo && !confirmReset ? <View style={{ marginBottom: space.md }}><Button kind="secondary" label="שמירה גם בחשבון" onPress={() => router.push('/account')} /></View> : null}
        {confirmReset ? (
          <View style={{ gap: space.sm }}>
            <Text>למחוק את כל הנתונים מהמכשיר? אי אפשר לבטל.</Text>
            <Button label="מחיקת הכול" onPress={resetAll} />
            <Button kind="secondary" label="ביטול" onPress={() => setConfirmReset(false)} />
          </View>
        ) : (
          <Button kind="secondary" label="מחיקת כל הנתונים" onPress={() => setConfirmReset(true)} />
        )}
      </Section>
      )}
    </Screen>
  );
}

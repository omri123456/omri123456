import { Redirect, router, useNavigation } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { daypart } from '../../domain/daypart';
import { openMeal } from '../../domain/dose';
import type { Meal } from '../../domain/types';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { MealEditor } from '../../features/meal/MealEditor';
import { pickMealPhoto } from '../../features/meal/photo';
import { CLAUDE_PAGE } from '../../features/recognize/claudePage';
import { recognitionAvailable, type Recognized } from '../../features/recognize/recognize';
import { Composer } from '../../features/talk/Composer';
import { MealTalk, type TalkStart } from '../../features/talk/MealTalk';
import { newId, useAudience, useCan, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Row, Screen } from '../../ui/Layout';
import { Mark } from '../../ui/Logo';
import { Turn, usePress } from '../../ui/motion';
import { Sky } from '../../ui/Sky';
import { Text } from '../../ui/Text';
import { lift, useColors, useSky } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** Asked where it is needed, before the first photo leaves the phone. */
function PhotoConsent() {
  const c = useColors();
  const { allowPhotos } = useStore();
  const can = useCan();
  const child = useAudience() === 'child';
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mayDecide = can('settings.edit') && !child;
  if (!mayDecide) return <Text tone="secondary">זיהוי האוכל מהתמונה כבוי. את הזיהוי מפעיל הורה, מהטלפון שלו. בינתיים אפשר לצלם ולהוסיף את האוכל מהמאגר.</Text>;
  return (
    <View style={[{ backgroundColor: c.surface, borderRadius: radius.lg, padding: 20, gap: space.md }, lift(c)]}>
      <Text variant="headline">לזהות את האוכל מהתמונה?</Text>
      <Text>תמונות האוכל ומה שכותבים עליו יישלחו לשירות הזיהוי של Anthropic. השם, היומן ונתוני הסוכר מהיומן לא נשלחים. אפשר לבטל בהגדרות.</Text>
      {problem ? <Text tone="low">{problem}</Text> : null}
      <Button label="מסכים/ה, להפעיל זיהוי" disabled={busy} onPress={async () => { setBusy(true); setProblem(await allowPhotos(true)); setBusy(false); }} />
    </View>
  );
}

type Stage = { at: 'shoot' } | { at: 'talk'; start: TalkStart } | { at: 'edit'; photo?: string; from?: Recognized; note?: string };

/** Take a photo or write what is on the plate, talk about it until it is right, and save. The full editor is always one tap away. */
export default function Capture() {
  const c = useColors();
  const { state } = useStore();
  const audience = useAudience();
  const can = useCan();
  // The page on claude.ai asks for this itself, in Claude's own words.
  const agreed = CLAUDE_PAGE || state.photosAllowed;
  const navigation = useNavigation();
  const part = daypart(new Date());
  const { c: onSky } = useSky(part);
  const shutter = usePress(0.88);
  const [stage, setStage] = useState<Stage>({ at: 'shoot' });
  const [available, setAvailable] = useState<boolean | null>(null);
  const [key, setKey] = useState(0);
  useEffect(() => {
    recognitionAvailable().then(setAvailable);
  }, []);
  const talking = stage.at === 'talk';
  useEffect(() => {
    navigation.setOptions({ tabBarStyle: talking ? { display: 'none' } : undefined });
  }, [navigation, talking]);

  const pick = (source: 'camera' | 'library') => pickMealPhoto(Platform.OS === 'web' ? 'library' : source);
  const reset = () => {
    setKey((k) => k + 1);
    setStage({ at: 'shoot' });
  };
  const saved = (m: Meal) => {
    reset();
    if (openMeal([m], new Date())) router.replace('/');
    else router.push(`/meal/${m.id}`);
  };
  const shoot = async (source: 'camera' | 'library') => {
    const photo = await pick(source);
    if (!photo) return;
    // The check for recognition can still be running when the photo arrives.
    const on = agreed && (available ?? (await recognitionAvailable()));
    setStage(on ? { at: 'talk', start: { photo, text: '' } } : { at: 'edit', photo: photo.keep, note: `${available && !agreed ? 'זיהוי מהתמונה כבוי.' : 'זיהוי מהתמונה לא מחובר כאן.'} מוסיפים את האוכל מהמאגר, והתמונה נשמרת ביומן.` });
  };

  if (!can('meals.add')) return <Redirect href="/" />;
  if (stage.at === 'talk') {
    return <MealTalk key={key} start={stage.start} pickPhoto={() => pick('camera')} onSaved={saved} onClose={reset} onEdit={(d, photo) => setStage({ at: 'edit', photo, from: { ...d, question: '' } })} />;
  }

  if (stage.at === 'edit') {
    return (
      <Screen title="ארוחה חדשה" trailing={<Button kind="plain" label="ביטול" onPress={reset} />}>
        {stage.note ? (
          <View style={[styles.note, { backgroundColor: c.surface }]}>
            <Icon name="search" size={18} color={c.textSecondary} />
            <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>{stage.note}</Text>
          </View>
        ) : null}
        <MealEditor key={key} initialPhoto={stage.photo} recognized={stage.from} onSaved={saved} />
      </Screen>
    );
  }

  return (
    <Screen title="מה אוכלים?">
      <DemoBanner />
      {available && !agreed ? <PhotoConsent /> : null}
      <View style={[styles.finder, lift(c, 2)]}>
        <Sky part={part} />
        {/* The place for the plate: the ring that will hold the answer, still empty. */}
        <View style={styles.ring}>
          <Turn slow style={StyleSheet.absoluteFill as object}>
            <Svg width="100%" height="100%" viewBox="0 0 100 100"><Circle cx={50} cy={50} r={48} fill="none" stroke={onSky.text} strokeOpacity={0.55} strokeWidth={0.9} strokeDasharray="3.2 2.8" strokeLinecap="round" /></Svg>
          </Turn>
          <Text variant="title2" align="center" style={{ color: onSky.text }}>מצלמים את הצלחת{'\n'}מלמעלה</Text>
          <Text variant="subhead" align="center" style={{ color: onSky.text }}>כל הצלחת בתוך העיגול, באור טוב</Text>
        </View>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="בחירה מהגלריה" onPress={() => shoot('library')} style={[styles.side, { backgroundColor: c.surface }, lift(c)]}>
            <Icon name="gallery" size={26} color={c.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="צילום הצלחת" onPress={() => shoot('camera')} onPressIn={shutter.onPressIn} onPressOut={shutter.onPressOut}>
            <Animated.View style={[styles.shutter, { backgroundColor: c.surface, transform: [{ scale: shutter.value }] }, lift(c, 2)]}>
              <Mark size={96} />
              <View style={styles.shutterIcon}><Icon name="camera" size={30} color={c.text} /></View>
            </Animated.View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="בלי תמונה" onPress={() => setStage({ at: 'edit' })} style={[styles.side, { backgroundColor: c.surface }, lift(c)]}>
            <Icon name="search" size={26} color={c.text} />
          </Pressable>
        </View>
      </View>
      {available && agreed ? (
        <View style={{ gap: space.sm }}>
          <Composer placeholder="או כותבים: פיתה עם חומוס" onSend={(text) => setStage({ at: 'talk', start: { text } })} />
          <Text variant="footnote" tone="secondary">{CLAUDE_PAGE ? 'התמונות וההודעות נשלחות ל-Claude דרך חשבון Claude שלך.' : 'התמונות וההודעות נשלחות לשירות הזיהוי של Anthropic.'} השם, היומן ונתוני הסוכר מהיומן לא נשלחים.</Text>
        </View>
      ) : null}
      {audience !== 'child' && state.savedMeals.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline">הארוחות הקבועות שלי</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {state.savedMeals.map((m) => (
              <Chip key={m.id} label={m.name} selected={false} onPress={() => setStage({ at: 'edit', from: { title: m.name, question: '', unmatched: [], items: m.items.map((i) => ({ ...i, id: newId() })) } })} />
            ))}
          </Row>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  finder: { borderRadius: radius.xl, alignItems: 'center', gap: 28, padding: space.xl, paddingTop: 28, overflow: 'hidden' },
  ring: { width: '100%', maxWidth: 290, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: 36 },
  controls: { alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  side: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  shutterIcon: { position: 'absolute' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});

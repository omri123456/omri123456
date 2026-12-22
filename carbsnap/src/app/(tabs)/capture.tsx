import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { openMeal } from '../../domain/dose';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { MealEditor } from '../../features/meal/MealEditor';
import { pickMealPhoto } from '../../features/meal/photo';
import { CLAUDE_PAGE } from '../../features/recognize/claudePage';
import { recognitionAvailable, recognizeErrorText, recognizeMeal, type Recognized } from '../../features/recognize/recognize';
import { newId, useAudience, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Row, Screen } from '../../ui/Layout';
import { Photo } from '../../ui/Photo';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** Step 1: take the photo (or skip). Step 2: review items and save. */
export default function Capture() {
  const c = useColors();
  const { state } = useStore();
  const [stage, setStage] = useState<'shoot' | 'looking' | 'review'>('shoot');
  const audience = useAudience();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [recognized, setRecognized] = useState<Recognized | undefined>();
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    recognitionAvailable().then(setAvailable);
  }, []);

  const running = useRef<AbortController | null>(null);

  const reset = () => {
    running.current?.abort();
    running.current = null;
    setStage('shoot');
    setPhoto(undefined);
    setRecognized(undefined);
    setProblem(null);
  };
  const [photo, setPhoto] = useState<string | undefined>();
  const [key, setKey] = useState(0);

  const shoot = async (source: 'camera' | 'library') => {
    const picked = await pickMealPhoto(Platform.OS === 'web' ? 'library' : source);
    if (!picked) return;
    setPhoto(picked.keep);
    if (available === false) return setStage('review');
    const run = new AbortController();
    running.current = run;
    setStage('looking');
    // The check for recognition can still be running when the photo arrives.
    const on = available ?? (await recognitionAvailable());
    if (run.signal.aborted) return;
    if (!on) return setStage('review');
    try {
      const r = await recognizeMeal(picked.send, run.signal);
      if (run.signal.aborted) return;
      setRecognized(r);
      if (!r.items.length && !r.unmatched.length) setProblem('לא זוהה אוכל בתמונה. אפשר להוסיף מהמאגר או לצלם שוב.');
    } catch (e) {
      if (run.signal.aborted) return;
      setProblem(`${recognizeErrorText(e instanceof Error ? e.message : '')} אפשר להוסיף את האוכל מהמאגר.`);
    }
    setStage('review');
  };

  if (stage === 'looking') {
    return (
      <Screen title="מזהים את האוכל" trailing={<Button kind="plain" label="ביטול" onPress={reset} />}>
        {photo ? <Photo uri={photo} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.xl }} label="התמונה שצולמה" /> : null}
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <ActivityIndicator color={c.action} />
          <Text style={{ flex: 1 }}>בודקים מה בצלחת וכמה, ומחפשים את הפחמימות במאגר של משרד הבריאות. זה יכול לקחת עד שתי דקות.</Text>
        </View>
      </Screen>
    );
  }

  if (stage === 'review') {
    return (
      <Screen title="ארוחה חדשה" trailing={<Button kind="plain" label="ביטול" onPress={reset} />}>
        {photo && (problem || !available || recognized) ? (
          <View style={[styles.note, { backgroundColor: c.surface }]}>
            <Icon name="search" size={18} color={c.textSecondary} />
            <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {problem ?? (recognized ? 'זו הערכה מהתמונה. בודקים את המאכלים והכמויות לפני השמירה.' : 'זיהוי מהתמונה לא מחובר כאן. מוסיפים את האוכל מהמאגר, והתמונה נשמרת ביומן.')}
            </Text>
          </View>
        ) : null}
        <MealEditor
          key={key}
          initialPhoto={photo}
          recognized={recognized}
          onSaved={(m) => {
            setKey((k) => k + 1);
            reset();
            if (openMeal([m], new Date())) router.replace('/');
            else router.push(`/meal/${m.id}`);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title="צילום">
      <DemoBanner />
      <View style={[styles.finder, { backgroundColor: '#111113' }]}>
        {(['tr', 'tl', 'br', 'bl'] as const).map((k) => (
          <View key={k} style={[styles.corner, styles[k]]} />
        ))}
        <Text variant="title2" align="center" style={{ color: '#FFFFFF' }}>מצלמים את הצלחת מלמעלה</Text>
        <Text variant="subhead" align="center" style={{ color: 'rgba(255,255,255,0.7)' }}>כל הצלחת בתוך המסגרת, באור טוב</Text>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="בחירה מהגלריה" onPress={() => shoot('library')} style={styles.side}>
            <Icon name="gallery" size={26} color="#FFFFFF" />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="צילום הצלחת" onPress={() => shoot('camera')} style={styles.shutter}>
            <View style={styles.shutterInner} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="בלי תמונה" onPress={() => setStage('review')} style={styles.side}>
            <Text variant="caption" style={{ color: '#FFFFFF' }} align="center">בלי{'\n'}תמונה</Text>
          </Pressable>
        </View>
      </View>
      {available ? <Text variant="footnote" tone="secondary">{CLAUDE_PAGE ? 'התמונה נשלחת ל-Claude דרך חשבון Claude שלך. השם ונתוני הסוכר לא נשלחים.' : 'התמונה נשלחת לשירות הזיהוי של Anthropic בלי שם ובלי נתוני סוכר.'} מצלמים רק את האוכל.</Text> : null}
      {audience !== 'child' && state.savedMeals.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline">הארוחות הקבועות שלי</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {state.savedMeals.map((m) => (
              <Chip key={m.id} label={m.name} selected={false} onPress={() => { setRecognized({ title: m.name, question: '', unmatched: [], items: m.items.map((i) => ({ ...i, id: newId() })) }); setStage('review'); }} />
            ))}
          </Row>
        </View>
      ) : null}
    </Screen>
  );
}

const CORNER = 28;
const styles = StyleSheet.create({
  finder: { borderRadius: radius.xl, aspectRatio: 3 / 4, maxHeight: 560, alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.xl, overflow: 'hidden' },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: 'rgba(255,255,255,0.8)' },
  tr: { top: 24, right: 24, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 10 },
  tl: { top: 24, left: 24, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 10 },
  br: { bottom: 120, right: 24, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 10 },
  bl: { bottom: 120, left: 24, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 10 },
  controls: { position: 'absolute', bottom: 24, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  side: { width: 56, height: 56, borderRadius: 28, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' },
  shutter: { width: 76, height: 76, borderRadius: 38, borderWidth: 4, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#FFFFFF' },
  note: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});

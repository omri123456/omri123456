import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cloud } from '../cloud/client';
import { CLAUDE_PAGE } from '../features/recognize/claudePage';
import { loadTzameretRows } from '../data/catalog';
import { buildDemoWeek } from '../demo/demoWeek';
import { DAYPART_PHOTOS, DAYPART_PHOTOS_TALL, DEMO_PHOTOS, PHOTO_CREDITS } from '../demo/photos';
import { DOSE_CALCULATION_FOR_ADULTS as CALC } from '../domain/bolus/featureFlags';
import { summarize } from '../domain/carbMath';
import { daypart, GREETING_HE } from '../domain/daypart';
import type { Meal } from '../domain/types';
import { HERO_PLATE } from '../features/landing/plate';
import { LoopSteps } from '../features/loop/LoopSteps';
import { firstScreen, useStore } from '../store/store';
import { ltr } from '../ui/bidi';
import { Button } from '../ui/Button';
import { PhotoHero } from '../ui/PhotoHero';
import { Plate, PlateLegend } from '../ui/Plate';
import { Text } from '../ui/Text';
import { glass, useColors, useWide } from '../ui/theme';
import { radius, space } from '../ui/tokens';

const at = (h: number, m: number) => new Date(2026, 0, 1, h, m).toISOString();
/** A finished meal, to show the three steps with the app's own component. */
const LOOP_SAMPLE: Meal = {
  id: 'sample', eatenAt: at(13, 10), items: [], totalCarbs: 64, carbsLow: 55, carbsHigh: 73, mealInsulin: 5.5, correctionInsulin: null,
  insulinGivenAt: at(13, 12), bgBefore: null, bgAfter2h: 142, bgAfterAt: at(15, 10), tags: [], note: '',
};

const NAV = 52;
const WHITE = '#F5F5F7';
const GREY = '#A1A1A6';

/** Headline size follows the window, like the page itself. */
function useScale() {
  const { width } = useWindowDimensions();
  return (min: number, vw: number, max: number) => {
    const fontSize = Math.round(Math.min(max, Math.max(min, width * vw)));
    return { fontSize, lineHeight: Math.round(fontSize * 1.06), letterSpacing: -fontSize * 0.032 };
  };
}

function LinkText({ label, onPress, color }: { label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Text tone="action" align="center" style={[{ fontSize: 19, lineHeight: 26 }, color ? { color } : null]}>{label} ›</Text>
    </Pressable>
  );
}

/** A real screen of the app in a plain phone frame. */
function Phone({ source, label, width, style }: { source: ImageSourcePropType; label: string; width: number; style?: ViewStyle }) {
  const w = width - 2 * (width * 0.032 + 1);
  return (
    <View style={[{ width, borderRadius: width * 0.16, padding: width * 0.032, backgroundColor: '#1D1D1F', borderWidth: 1, borderColor: '#48484A' }, style]}>
      <Image source={source} accessibilityLabel={label} style={{ width: w, height: (w * 1688) / 780, borderRadius: width * 0.13 }} resizeMode="cover" />
    </View>
  );
}

function Tile({ children, bg, style }: { children: ReactNode; bg: string; style?: ViewStyle }) {
  return <View style={[{ backgroundColor: bg, borderRadius: radius.xl, overflow: 'hidden' }, style]}>{children}</View>;
}

export default function Welcome() {
  const c = useColors();
  const wide = useWide();
  const scale = useScale();
  const { width, height } = useWindowDimensions();
  const part = daypart(new Date());
  const insets = useSafeAreaInsets();
  const { loadDemo, notice, clearNotice } = useStore();
  const [loading, setLoading] = useState(false);
  const sum = summarize(HERO_PLATE);
  const plate = Math.min(wide ? 520 : 420, width - 48);
  const pad = wide ? 120 : 80;

  const demo = async () => {
    setLoading(true);
    try {
      loadDemo(buildDemoWeek(await loadTzameretRows(), new Date()));
    } finally {
      setLoading(false);
    }
  };
  const start = () => {
    firstScreen.path = '/';
    router.push('/start');
  };
  // Straight to the camera, on sample data: no form stands between a visitor and a photo of their own food.
  const tryPhoto = () => {
    firstScreen.path = '/capture';
    return demo();
  };

  const actions = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 28, rowGap: space.sm }}>
      {CLAUDE_PAGE ? <Button label={loading ? 'טוען' : 'לנסות עם תמונה'} onPress={tryPhoto} /> : null}
      {CLAUDE_PAGE ? <LinkText label="התחלה" onPress={start} /> : <Button label="התחלה" onPress={start} />}
      <LinkText label={loading ? 'טוען' : 'לראות הדגמה'} onPress={() => { firstScreen.path = '/'; void demo(); }} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: c.surface }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + NAV }}>
        {notice ? (
          <View style={{ backgroundColor: c.surfaceAlt, padding: space.lg, alignItems: 'center' }} accessibilityRole="alert">
            <Text variant="headline" align="center">{notice}</Text>
            <LinkText label="הבנתי" onPress={clearNotice} />
          </View>
        ) : null}

        <View style={{ padding: wide ? 24 : 10, backgroundColor: c.surface }}>
          <PhotoHero source={(wide ? DAYPART_PHOTOS : DAYPART_PHOTOS_TALL)[part]} height={Math.max(560, Math.min(height - NAV - 40, 820))}>
            <View style={{ gap: space.md, paddingVertical: space.sm }}>
              <Text variant="headline" align="center">{GREETING_HE[part]}</Text>
              <Text variant="poster" align="center" accessibilityRole="header" style={scale(42, 0.07, 88)}>כמה פחמימות{'\n'}יש בצלחת?</Text>
              <Text align="center" style={scale(20, 0.02, 25)}>מצלמים את האוכל, ורואים מספר.</Text>
            </View>
            {actions}
          </PhotoHero>
        </View>

        <View style={[styles.band, { paddingTop: wide ? 96 : 56, paddingBottom: pad, backgroundColor: c.surface }]}>
          <View style={{ gap: space.xl }}>
            <Text variant="poster" align="center" accessibilityRole="header" style={scale(44, 0.07, 84)}>כל מאכל בצלחת,{'\n'}והסכום שלו.</Text>
          </View>
          <View style={{ marginTop: wide ? 88 : 56, flexDirection: wide ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: wide ? 88 : 36 }}>
            <View accessible accessibilityLabel="צלחת ספגטי ברוטב עגבניות. סביבה טבעת שמחולקת לפי הפחמימות של כל מאכל.">
              <Plate items={HERO_PLATE} total={sum.total} photoUri="demo:pasta" size={plate} bare />
            </View>
            <View style={{ width: Math.min(340, width - 48), gap: space.xl }}>
              <View>
                <Text numeric align={wide ? 'right' : 'center'} style={{ ...scale(120, 0.14, 176), fontWeight: '700' }}>{Math.round(sum.total)}</Text>
                <Text variant="title" align={wide ? 'right' : 'center'}>גרם פחמימות</Text>
                <Text tone="secondary" numeric align={wide ? 'right' : 'center'} style={{ marginTop: 6 }}>הטווח: {ltr(`${Math.round(sum.low)}–${Math.round(sum.high)}`)}. תמונה היא הערכה.</Text>
              </View>
              <PlateLegend items={HERO_PLATE} names={(i) => i.nameHe} />
            </View>
          </View>
        </View>

        <View style={[styles.band, { backgroundColor: c.bg, paddingTop: pad }]}>
          <Text variant="poster" align="center" accessibilityRole="header" style={scale(44, 0.07, 84)}>לא מדויק?{'\n'}פשוט אומרים.</Text>
          <Text align="center" tone="secondary" style={[scale(20, 0.02, 24), { maxWidth: 620, marginTop: space.xl, lineHeight: 32 }]}>כותבים "שקלתי את הספגטי, 150 גרם", והמספר מתעדכן. את הפחמימות מחשבת האפליקציה לפי המאגר, לא השיחה.</Text>
          <View style={{ alignItems: 'center', marginTop: wide ? 88 : 56, height: Math.min(340, width - 72) * 2.05, overflow: 'hidden' }}>
            <Phone width={Math.min(340, width - 72)} source={require('../../assets/landing/talk.jpg')} label="שיחה על ארוחה: אחרי ששקלו את הספגטי, הסך הכול והטווח התעדכנו" />
          </View>
        </View>

        <View style={[styles.band, { backgroundColor: '#000000', paddingTop: pad }]}>
          <Text variant="poster" align="center" accessibilityRole="header" style={[scale(44, 0.07, 84), { color: WHITE }]}>הילד מצלם.{'\n'}ההורה מאשר.</Text>
          <Text align="center" style={[scale(20, 0.02, 24), { color: GREY, maxWidth: 620, marginTop: space.xl, lineHeight: 32 }]}>
            {cloud ? 'כל אחד בטלפון שלו. הכמות מופיעה אצל הילד רק אחרי שמבוגר אישר אותה.' : 'מסך להורה ומסך לילד. הכמות מופיעה אצל הילד רק אחרי שמבוגר אישר אותה.'}
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: wide ? 56 : 14, marginTop: wide ? 88 : 56, height: Math.min(300, (width - 62) / 2) * (wide ? 2.02 : 2.0), overflow: 'hidden' }}>
            <Phone width={Math.min(300, (width - 62) / 2)} source={require('../../assets/landing/child.jpg')} label="מסך הילד: הארוחה והכמות שאושרה" />
            <Phone width={Math.min(300, (width - 62) / 2)} source={require('../../assets/landing/parent.jpg')} label="מסך ההורה: הארוחה שמחכה לאישור" style={{ marginTop: wide ? 64 : 32 }} />
          </View>
        </View>

        <View style={[styles.band, { backgroundColor: c.surface, paddingVertical: pad }]}>
          <Text variant="poster" align="center" accessibilityRole="header" style={scale(44, 0.07, 84)}>נאכל. הוזרק.{'\n'}הארוחה נסגרה.</Text>
          <Text align="center" tone="secondary" style={[scale(20, 0.02, 24), { maxWidth: 620, marginTop: space.xl, lineHeight: 32 }]}>רואים מה כבר נעשה ומתי. אם לא נרשם אינסולין, האפליקציה שואלת אם הוזרק, ולא אומרת להזריק.</Text>
          <View style={{ width: '100%', maxWidth: 1080, marginTop: wide ? 80 : 48, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: c.bg, flexDirection: wide ? 'row' : 'column' }}>
            <Image source={DEMO_PHOTOS.schnitzel} accessibilityLabel="שניצל עוף עם פסטה" resizeMode="cover" style={wide ? { width: '50%', height: 480 } : { width: '100%', height: 300 }} />
            <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center', padding: wide ? 48 : 28, paddingVertical: 40, gap: 36 }}>
              <View style={{ gap: 4 }}>
                <Text variant="title" align="center">הארוחה נסגרה</Text>
                <Text tone="secondary" align="center">שניצל עוף עם פסטה, 13:10</Text>
              </View>
              <LoopSteps meal={LOOP_SAMPLE} loop={{ insulin: { state: 'given', units: 5.5, at: LOOP_SAMPLE.insulinGivenAt! }, after: { state: 'known', mgdl: 142, at: LOOP_SAMPLE.bgAfterAt! }, closed: true, late: null }} unit="mg/dL" />
            </View>
          </View>
        </View>

        <View style={[styles.band, { backgroundColor: c.bg, paddingVertical: pad }]}>
          <View style={{ width: '100%', maxWidth: 1080, gap: wide ? 24 : 16 }}>
            <Tile bg="#1D1D1F" style={{ height: wide ? 560 : 500, justifyContent: 'flex-end' }}>
              <Image source={require('../../assets/food/salad.jpg')} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="סלט ירקות" />
              <View style={{ backgroundColor: 'rgba(0,0,0,0.68)', padding: wide ? 40 : 24, gap: space.sm }}>
                <Text variant="hero" style={[scale(32, 0.042, 52), { color: '#FFFFFF' }]}>4,504 מאכלים, ממשרד הבריאות.</Text>
                <Text style={{ color: '#FFFFFF', fontSize: 19, lineHeight: 28 }}>ערכי הפחמימות מגיעים ממאגר התזונה הלאומי. אם מאכל לא נמצא בו, אומרים לכם ולא ממציאים.</Text>
              </View>
            </Tile>
            <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 24 : 16 }}>
              <Tile bg={c.surface} style={{ flex: wide ? 3 : undefined, padding: wide ? 48 : 28, paddingBottom: 0, height: wide ? 640 : 600, alignItems: 'center' }}>
                <Text variant="hero" align="center" style={scale(32, 0.038, 48)}>השבוע שלפני הביקורת{wide ? '\n' : ' '}כבר כתוב.</Text>
                <Text align="center" tone="secondary" style={{ fontSize: 19, lineHeight: 28, marginTop: space.md, marginBottom: 36 }}>כל ארוחה נכנסת ליומן. לרופאה מגיע דוח אחד.</Text>
                <Phone width={300} source={require('../../assets/landing/diary.jpg')} label="היומן: הארוחות של השבוע עם פחמימות ואינסולין" />
              </Tile>
              <View style={{ flex: wide ? 2 : undefined, gap: wide ? 24 : 16 }}>
                <Tile bg={c.surface} style={{ flex: wide ? 1 : undefined, padding: wide ? 40 : 28, justifyContent: 'center', gap: space.md }}>
                  <Text variant="title" style={scale(28, 0.028, 34)}>סוכר נמוך?{'\n'}קודם מטפלים.</Text>
                  <Text tone="secondary" style={{ fontSize: 19, lineHeight: 28 }}>כשהסוכר שנרשם נמוך, אי אפשר לאשר אינסולין, ומופיעה התראה ברורה.</Text>
                </Tile>
                <Tile bg="#0071E3" style={{ flex: wide ? 1 : undefined, padding: wide ? 40 : 28, justifyContent: 'center', gap: space.md }}>
                  <Text variant="title" style={[scale(28, 0.028, 34), { color: '#FFFFFF' }]}>{CALC ? 'ההחלטה נשארת אצלכם.' : 'את הכמות קובעים אתם.'}</Text>
                  <Text style={{ color: '#FFFFFF', fontSize: 19, lineHeight: 28 }}>{CALC ? 'החישוב מופיע רק אצל מבוגר, לפי ההגדרות שהזנתם.' : 'CarbSnap סופרת פחמימות. כמה להזריק קובעים לפי המשאבה או הצוות המטפל.'}</Text>
                </Tile>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.band, { backgroundColor: c.surface, paddingVertical: pad, gap: space.xl }]}>
          <Text variant="poster" align="center" accessibilityRole="header" style={scale(40, 0.06, 72)}>מתחילים בארוחה הבאה.</Text>
          {actions}
          {cloud ? <LinkText label="יש לי קוד מהורה" onPress={() => router.push('/join')} /> : null}
        </View>

        <View style={[styles.band, { backgroundColor: c.bg, paddingVertical: 40, paddingBottom: 40 + insets.bottom }]}>
          <View style={{ width: '100%', maxWidth: 980, gap: space.md }}>
            <Text variant="caption" tone="secondary">CarbSnap אינה מכשיר רפואי ואינה מחליפה את הצוות המטפל. כמות הפחמימות מתמונה היא הערכה, ולפעמים היא טועה. בודקים אותה לפני שמזריקים.</Text>
            <Text variant="caption" tone="secondary">ערכי התזונה: מאגר צמרת, משרד הבריאות. המסכים בעמוד מציגים נתונים לדוגמה.</Text>
            <Text variant="caption" tone="secondary">
              צילומי האוכל (נחתכו והוקטנו):{' '}
              {PHOTO_CREDITS.map((p, i) => (
                <Text key={p.url} variant="caption" tone="action" accessibilityRole="link" onPress={() => Linking.openURL(p.url)}>{p.name}{i < PHOTO_CREDITS.length - 1 ? ', ' : ''}</Text>
              ))}
              {'. '}
              <Text variant="caption" tone="action" accessibilityRole="link" onPress={() => Linking.openURL('https://creativecommons.org/licenses/by/2.0/')}>CC BY 2.0</Text>
              {'. תמונת הפתיחה: '}
              <Text variant="caption" tone="action" accessibilityRole="link" onPress={() => Linking.openURL('https://commons.wikimedia.org/wiki/Category:Images_from_Unsplash')}>Unsplash, CC0</Text>
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.nav, { paddingTop: insets.top, height: NAV + insets.top }, Platform.OS === 'web' ? glass(c) : { backgroundColor: c.surface }, { borderBottomColor: c.surfaceAlt }]}>
        <View style={styles.navInner}>
          <Text variant="headline" style={{ letterSpacing: -0.4, fontSize: 19, flex: 1 }}>CarbSnap</Text>
          {cloud ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/account')} style={{ minHeight: 44, justifyContent: 'center' }}><Text variant="subhead">התחברות</Text></Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={start} hitSlop={8} style={{ backgroundColor: c.action, borderRadius: radius.pill, paddingHorizontal: 14, minHeight: 32, justifyContent: 'center' }}>
            <Text variant="subhead" tone="onAction">התחלה</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  band: { alignItems: 'center', paddingHorizontal: 24 },
  nav: { position: 'absolute', top: 0, left: 0, right: 0, borderBottomWidth: 1 },
  navInner: { flex: 1, width: '100%', maxWidth: 1040, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: space.xl, paddingHorizontal: 24 },
});

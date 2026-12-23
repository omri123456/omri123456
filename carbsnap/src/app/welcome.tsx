import { router } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Image, Linking, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cloud } from '../cloud/client';
import { CLAUDE_PAGE } from '../features/recognize/claudePage';
import { loadTzameretRows } from '../data/catalog';
import { buildDemoWeek } from '../demo/demoWeek';
import { DEMO_PHOTOS, PHOTO_CREDITS } from '../demo/photos';
import { DOSE_CALCULATION_FOR_ADULTS as CALC } from '../domain/bolus/featureFlags';
import { summarize } from '../domain/carbMath';
import { daypart, GREETING_HE } from '../domain/daypart';
import type { MealLoop } from '../domain/mealLoop';
import type { Meal } from '../domain/types';
import { DISHES, PAIR, type Dish } from '../features/landing/plate';
import { LoopSteps } from '../features/loop/LoopSteps';
import { firstScreen, useStore } from '../store/store';
import { ltr } from '../ui/bidi';
import { Button } from '../ui/Button';
import { Logo, Mark } from '../ui/Logo';
import { Burst, Float, Pop, Reveal, useDraw, useMotion, usePress } from '../ui/motion';
import { Plate } from '../ui/Plate';
import { Sky } from '../ui/Sky';
import { Text } from '../ui/Text';
import { glass, lift, useColors, useSky, useWide } from '../ui/theme';
import { brand, palette, radius, space } from '../ui/tokens';

const at = (h: number, m: number) => new Date(2026, 0, 1, h, m).toISOString();
/** A finished meal, to show the three steps with the app's own component. */
const LOOP_SAMPLE: Meal = {
  id: 'sample', eatenAt: at(13, 10), items: [], totalCarbs: 64, carbsLow: 55, carbsHigh: 73, mealInsulin: 5.5, correctionInsulin: null,
  insulinGivenAt: at(13, 12), bgBefore: null, bgAfter2h: 142, bgAfterAt: at(15, 10), tags: [], note: '',
};

const NAV = 60;

/** Headline size follows the window, like the page itself. */
function useScale() {
  const { width } = useWindowDimensions();
  return (min: number, vw: number, max: number) => {
    const fontSize = Math.round(Math.min(max, Math.max(min, width * vw)));
    return { fontSize, lineHeight: Math.round(fontSize * 1.06), letterSpacing: -fontSize * 0.036 };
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
    <View style={[{ width, borderRadius: width * 0.16, padding: width * 0.032, backgroundColor: brand.ink, borderWidth: 1, borderColor: '#3A4A80', boxShadow: '0px 40px 80px -24px rgba(6,12,40,0.55)' }, style]}>
      <Image source={source} accessibilityLabel={label} style={{ width: w, height: (w * 1688) / 780, borderRadius: width * 0.13 }} resizeMode="cover" />
    </View>
  );
}

function Tile({ children, bg, style }: { children: ReactNode; bg: string; style?: ViewStyle }) {
  return <View style={[{ backgroundColor: bg, borderRadius: radius.xl, overflow: 'hidden' }, style]}>{children}</View>;
}

/** The opening plate: its ring draws itself, the foods name themselves and the total counts up to a real value. */
function Stage({ dish, size }: { dish: Dish; size: number }) {
  const c = useColors();
  const sum = summarize(dish.items);
  const shown = Math.round(sum.total * useDraw(1300));
  const spots: ViewStyle[] = [{ top: '6%', right: '-4%' }, { top: '40%', left: '-7%' }, { bottom: '20%', right: '-6%' }];
  const tag: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.pill, ...lift(c, 2) };
  return (
    <View accessible accessibilityLabel={`${dish.title}: ${Math.round(sum.total)} גרם פחמימות, טווח ${Math.round(sum.low)} עד ${Math.round(sum.high)}`} style={{ width: size, height: size * 1.12 }}>
      <Float><Plate items={dish.items} total={sum.total} photoUri={`demo:${dish.photo}`} size={size} bare /></Float>
      {dish.items.filter((i) => i.grams * i.carbsPer100g >= 100).map((i, k) => (
        <Pop key={i.id} delay={700 + k * 260} style={{ position: 'absolute', ...spots[k] }}>
          <View style={[tag, { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 9 }]}>
            <Text variant="headline">{i.nameHe}</Text>
            <Text variant="headline" numeric style={{ fontWeight: '800' }}>{Math.round((i.grams * i.carbsPer100g) / 100)}</Text>
          </View>
        </Pop>
      ))}
      <Pop delay={250} style={{ position: 'absolute', bottom: 0, alignSelf: 'center' }}>
        <View style={[tag, { borderRadius: radius.lg, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 22, paddingVertical: 10 }]}>
          <Text numeric style={{ fontSize: 60, lineHeight: 64, fontWeight: '800', letterSpacing: -2.4, minWidth: 68 }} align="center">{shown}</Text>
          <View>
            <Text variant="headline">גרם פחמימות</Text>
            <Text variant="subhead" tone="secondary" numeric>הטווח: {ltr(`${Math.round(sum.low)}–${Math.round(sum.high)}`)}</Text>
          </View>
        </View>
      </Pop>
    </View>
  );
}

function GuessPlate({ dish, size, open, onPress }: { dish: Dish; size: number; open: boolean; onPress: () => void }) {
  const press = usePress(0.94);
  const sum = summarize(dish.items);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={open ? `${dish.title}: ${Math.round(sum.total)} גרם פחמימות` : dish.title} onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} style={{ width: size, alignItems: 'center', gap: space.md }}>
      <Animated.View style={{ transform: [{ scale: press.value }] }}>
        {/* The ring is the answer, so it stays away until somebody has guessed. */}
        <Plate key={String(open)} items={open ? dish.items : []} total={sum.total} photoUri={`demo:${dish.photo}`} size={size} bare />
      </Animated.View>
      <Text variant="headline" align="center">{dish.title}</Text>
      <View style={{ height: 66, justifyContent: 'center' }}>
        {open ? <Pop><Text numeric align="center" style={{ fontSize: 56, lineHeight: 60, fontWeight: '800', letterSpacing: -2 }}>{Math.round(sum.total)}</Text></Pop> : <Mark size={36} filled={0} />}
      </View>
    </Pressable>
  );
}

/** A guess that almost everybody gets wrong, with values from the database. */
function Guess({ size, titleStyle }: { size: number; titleStyle: object }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Text variant="poster" align="center" accessibilityRole="header" style={titleStyle}>{open ? 'כמעט אותו מספר.' : 'איפה יש יותר\nפחמימות?'}</Text>
      <Text align="center" tone="secondary" accessibilityLiveRegion="polite" style={{ fontSize: 20, lineHeight: 30, maxWidth: 560, marginTop: space.lg }}>{open ? 'גרם פחמימות בכל ארוחה. בעין קשה לנחש, ולכן יש אפליקציה.' : 'לוחצים על הצלחת שנראית לכם.'}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: size * 0.12, marginTop: 44 }}>
        <Burst on={open} />
        {PAIR.map((d) => <GuessPlate key={d.photo} dish={d} size={size} open={open} onPress={() => setOpen(true)} />)}
      </View>
    </>
  );
}

const LOOP_STAGES: { title: string; loop: MealLoop }[] = [
  { title: 'נאכל.', loop: { insulin: { state: 'waiting' }, after: { state: 'early', from: new Date(2026, 0, 1, 15, 10) }, closed: false, late: null } },
  { title: 'הוזרק.', loop: { insulin: { state: 'given', units: 5.5, at: LOOP_SAMPLE.insulinGivenAt! }, after: { state: 'early', from: new Date(2026, 0, 1, 15, 10) }, closed: false, late: null } },
  { title: 'הארוחה נסגרה.', loop: { insulin: { state: 'given', units: 5.5, at: LOOP_SAMPLE.insulinGivenAt! }, after: { state: 'known', mgdl: 142, at: LOOP_SAMPLE.bgAfterAt! }, closed: true, late: null } },
];

/** One meal from the first bite to the last entry, played once when it scrolls into view. */
function LoopStory({ wide, titleStyle }: { wide: boolean; titleStyle: object }) {
  const c = useColors();
  const motion = useMotion();
  const [run, setRun] = useState(0);
  const [at, setAt] = useState(motion ? 0 : 2);
  useEffect(() => {
    if (!motion) return setAt(2);
    if (!run) return;
    setAt(0);
    const t = [setTimeout(() => setAt(1), 1100), setTimeout(() => setAt(2), 2300)];
    return () => t.forEach(clearTimeout);
  }, [run, motion]);
  const now = LOOP_STAGES[at];
  return (
    <Reveal onShow={() => setRun(1)}>
      <Text variant="poster" align="center" accessibilityRole="header" style={titleStyle}>{now.title}</Text>
      <Text align="center" tone="secondary" style={{ fontSize: 20, lineHeight: 31, maxWidth: 620, marginTop: space.lg }}>רואים מה כבר נעשה ומתי. אם לא נרשם אינסולין, האפליקציה שואלת אם הוזרק, ולא אומרת להזריק.</Text>
      <View style={[{ width: '100%', maxWidth: 1080, marginTop: wide ? 72 : 44, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: c.surface, flexDirection: wide ? 'row' : 'column' }, lift(c, 3)]}>
        <Image source={DEMO_PHOTOS.schnitzel} accessibilityLabel="שניצל עוף עם פסטה" resizeMode="cover" style={wide ? { width: '50%', height: 460 } : { width: '100%', height: 280 }} />
        <View style={{ flex: wide ? 1 : undefined, justifyContent: 'center', padding: wide ? 48 : 24, paddingVertical: 36, gap: 32 }}>
          <Text variant="title" align="center">שניצל עוף עם פסטה, 13:10</Text>
          <LoopSteps meal={LOOP_SAMPLE} loop={now.loop} unit="mg/dL" cheer={motion && at === 2} />
          {motion ? <Button kind="plain" center label="לראות שוב" onPress={() => setRun((n) => n + 1)} /> : null}
        </View>
      </View>
    </Reveal>
  );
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
  const plate = wide ? Math.min(500, width * 0.38, height - 250) : Math.min(340, width - 84);
  const pad = wide ? 132 : 88;
  const { c: onSky } = useSky(part);
  const motion = useMotion();
  const scroll = useRef(new Animated.Value(0)).current;
  const big = scale(46, 0.066, 88);
  // The plate leaves more slowly than the page, so it seems to hang above it.
  const away = (by: number) => (motion ? { transform: [{ translateY: scroll.interpolate({ inputRange: [0, 900], outputRange: [0, by], extrapolate: 'clamp' }) }] } : null);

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

  const first = CLAUDE_PAGE ? { label: loading ? 'טוען' : 'לנסות עם תמונה', go: tryPhoto } : { label: 'התחלה', go: start };
  const actions = (align: 'center' | 'flex-start', link: string) => (
    <View style={{ gap: space.md, alignItems: align, width: '100%' }}>
      <View style={{ width: '100%', maxWidth: 340 }}><Button large icon={CLAUDE_PAGE ? 'camera' : undefined} label={first.label} onPress={first.go} /></View>
      <View style={{ flexDirection: 'row', columnGap: 28, width: '100%', maxWidth: 340, justifyContent: 'center' }}>
        {CLAUDE_PAGE ? <LinkText label="התחלה" onPress={start} color={link} /> : null}
        <LinkText label={loading ? 'טוען' : 'לראות הדגמה'} onPress={() => { firstScreen.path = '/'; void demo(); }} color={link} />
      </View>
    </View>
  );
  const phone = Math.min(300, (width - 62) / 2);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: insets.top + NAV }} scrollEventThrottle={16} onScroll={motion ? Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: false }) : undefined}>
        {notice ? (
          <View style={{ backgroundColor: c.surfaceAlt, padding: space.lg, alignItems: 'center' }} accessibilityRole="alert">
            <Text variant="headline" align="center">{notice}</Text>
            <LinkText label="הבנתי" onPress={clearNotice} />
          </View>
        ) : null}

        <View style={{ overflow: 'hidden', marginTop: -NAV - insets.top, paddingTop: NAV + insets.top }}>
          <Sky part={part} />
          <View style={{ width: '100%', maxWidth: 1180, alignSelf: 'center', paddingHorizontal: wide ? 56 : 24, paddingTop: wide ? 40 : 28, paddingBottom: radius.xl + (wide ? 72 : 48), flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: wide ? 72 : 32, minHeight: wide ? Math.min(height - NAV, 860) : undefined }}>
            <View style={{ flex: wide ? 1 : undefined, width: wide ? undefined : '100%', gap: 28 }}>
              <View style={{ gap: 14 }}>
                <Text variant="headline" align={wide ? 'right' : 'center'} style={{ color: onSky.text }}>{GREETING_HE[part]}</Text>
                <Text variant="poster" align={wide ? 'right' : 'center'} accessibilityRole="header" style={[big, { color: onSky.text }]}>פחות חשבון.{'\n'}יותר בתיאבון.</Text>
                <Text align={wide ? 'right' : 'center'} style={{ fontSize: wide ? 23 : 19, lineHeight: wide ? 34 : 28, color: onSky.text }}>כמה פחמימות יש בצלחת? מצלמים, ורואים מספר.</Text>
              </View>
              {actions(wide ? 'flex-start' : 'center', onSky.text)}
            </View>
            <Animated.View style={away(110)}><Stage dish={DISHES[part]} size={plate} /></Animated.View>
          </View>
          <View style={{ height: radius.xl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: c.bg }} />
        </View>

        <View style={[styles.band, { paddingTop: wide ? 72 : 44, paddingBottom: pad }]}>
          <Reveal><Guess size={Math.min(wide ? 340 : 160, (width - 72) / 2)} titleStyle={big} /></Reveal>
        </View>

        <View style={[styles.band, { backgroundColor: c.surface, paddingTop: pad }]}>
          <Reveal>
            <Text variant="poster" align="center" accessibilityRole="header" style={big}>לא מדויק?{'\n'}פשוט אומרים.</Text>
            <Text align="center" tone="secondary" style={{ fontSize: 20, lineHeight: 31, maxWidth: 620, marginTop: space.lg }}>כותבים "שקלתי את הספגטי, 150 גרם", והמספר מתעדכן. את הפחמימות מחשבת האפליקציה לפי המאגר, לא השיחה.</Text>
          </Reveal>
          <Reveal by={120} style={{ marginTop: wide ? 80 : 48, height: Math.min(340, width - 72) * 1.95, overflow: 'hidden' }}>
            <Phone width={Math.min(340, width - 72)} source={require('../../assets/landing/talk.jpg')} label="שיחה על ארוחה: אחרי ששקלו את הספגטי, הסך הכול והטווח התעדכנו" />
          </Reveal>
        </View>

        <View style={[styles.band, { overflow: 'hidden', paddingTop: pad }]}>
          <Sky part="night" />
          <Reveal>
            <Text variant="poster" align="center" accessibilityRole="header" style={[big, { color: palette.dark.text }]}>הילד מצלם.{'\n'}ההורה מאשר.</Text>
            <Text align="center" style={{ fontSize: 20, lineHeight: 31, color: '#C9D3F2', maxWidth: 620, marginTop: space.lg }}>
              {cloud ? 'כל אחד בטלפון שלו. הכמות מופיעה אצל הילד רק אחרי שמבוגר אישר אותה.' : 'מסך להורה ומסך לילד. הכמות מופיעה אצל הילד רק אחרי שמבוגר אישר אותה.'}
            </Text>
          </Reveal>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: wide ? 56 : 14, marginTop: wide ? 80 : 48, height: phone * (wide ? 2.02 : 2.0), overflow: 'hidden' }}>
            <View style={{ width: phone }}><Reveal by={160}><Phone width={phone} source={require('../../assets/landing/child.jpg')} label="מסך הילד: הארוחה והכמות שאושרה" /></Reveal></View>
            <View style={{ width: phone, marginTop: wide ? 64 : 32 }}><Reveal by={220} delay={180}><Phone width={phone} source={require('../../assets/landing/parent.jpg')} label="מסך ההורה: הארוחה שמחכה לאישור" /></Reveal></View>
          </View>
        </View>

        <View style={[styles.band, { paddingVertical: pad }]}>
          <LoopStory wide={wide} titleStyle={big} />
        </View>

        <View style={[styles.band, { backgroundColor: c.surface, paddingVertical: pad }]}>
          <View style={{ width: '100%', maxWidth: 1080, gap: wide ? 24 : 16 }}>
            <Reveal style={{ alignItems: 'stretch' }}>
              <Tile bg={brand.ink} style={{ height: wide ? 540 : 480, justifyContent: 'flex-end' }}>
                <Image source={require('../../assets/food/salad.jpg')} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="סלט ירקות" />
                <View style={{ backgroundColor: 'rgba(11,20,51,0.78)', padding: wide ? 40 : 24, gap: space.sm }}>
                  <Text variant="hero" style={[scale(32, 0.042, 52), { color: '#FFFFFF' }]}>4,504 מאכלים, ממשרד הבריאות.</Text>
                  <Text style={{ color: '#FFFFFF', fontSize: 19, lineHeight: 28 }}>ערכי הפחמימות מגיעים ממאגר התזונה הלאומי. אם מאכל לא נמצא בו, אומרים לכם ולא ממציאים.</Text>
                </View>
              </Tile>
            </Reveal>
            <View style={{ flexDirection: wide ? 'row' : 'column', gap: wide ? 24 : 16 }}>
              <View style={{ flex: wide ? 3 : undefined }}>
                <Reveal style={{ alignItems: 'stretch' }}>
                  <Tile bg={c.surfaceAlt} style={{ padding: wide ? 48 : 28, paddingBottom: 0, height: wide ? 640 : 600, alignItems: 'center' }}>
                    <Text variant="hero" align="center" style={scale(32, 0.038, 48)}>השבוע שלפני הביקורת{wide ? '\n' : ' '}כבר כתוב.</Text>
                    <Text align="center" tone="secondary" style={{ fontSize: 19, lineHeight: 28, marginTop: space.md, marginBottom: 36 }}>כל ארוחה נכנסת ליומן. לרופאה מגיע דוח אחד.</Text>
                    <Phone width={300} source={require('../../assets/landing/diary.jpg')} label="היומן: הארוחות של השבוע עם פחמימות ואינסולין" />
                  </Tile>
                </Reveal>
              </View>
              <View style={{ flex: wide ? 2 : undefined, gap: wide ? 24 : 16 }}>
                <Tile bg={brand.yolk} style={{ flex: wide ? 1 : undefined, padding: wide ? 40 : 28, justifyContent: 'center', gap: space.md }}>
                  <Text variant="title" style={[scale(30, 0.03, 38), { color: brand.ink }]}>סוכר נמוך?{'\n'}קודם מטפלים.</Text>
                  <Text style={{ fontSize: 19, lineHeight: 28, color: brand.ink }}>כשהסוכר שנרשם נמוך, אי אפשר לאשר אינסולין, ומופיעה התראה ברורה.</Text>
                </Tile>
                <Tile bg={brand.cobalt} style={{ flex: wide ? 1 : undefined, padding: wide ? 40 : 28, justifyContent: 'center', gap: space.md }}>
                  <Text variant="title" style={[scale(30, 0.03, 38), { color: '#FFFFFF' }]}>{CALC ? 'ההחלטה נשארת אצלכם.' : 'את הכמות קובעים אתם.'}</Text>
                  <Text style={{ color: '#FFFFFF', fontSize: 19, lineHeight: 28 }}>{CALC ? 'החישוב מופיע רק אצל מבוגר, לפי ההגדרות שהזנתם.' : 'CarbSnap סופרת פחמימות. כמה להזריק קובעים לפי המשאבה או הצוות המטפל.'}</Text>
                </Tile>
              </View>
            </View>
          </View>
        </View>

        <View style={[styles.band, { overflow: 'hidden', paddingVertical: pad, gap: 36 }]}>
          <Sky part={part} />
          <Mark size={wide ? 120 : 88} />
          <Text variant="poster" align="center" accessibilityRole="header" style={[big, { color: onSky.text }]}>מתחילים{'\n'}בארוחה הבאה.</Text>
          {actions('center', onSky.text)}
          {cloud ? <LinkText label="יש לי קוד מהורה" onPress={() => router.push('/join')} color={onSky.text} /> : null}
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
              {'. הפיצה והאבוקדו: '}
              <Text variant="caption" tone="action" accessibilityRole="link" onPress={() => Linking.openURL('https://commons.wikimedia.org/wiki/Category:Images_from_Unsplash')}>Unsplash, CC0</Text>
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.nav, { paddingTop: insets.top, height: NAV + insets.top }, Platform.OS === 'web' ? glass(c) : { backgroundColor: c.surface }, { borderBottomColor: 'transparent' }]}>
        <View style={styles.navInner}>
          <View style={{ flex: 1, alignItems: 'flex-start' }}><Logo size={21} /></View>
          {cloud ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/account')} style={{ minHeight: 44, justifyContent: 'center' }}><Text variant="subhead">התחברות</Text></Pressable>
          ) : null}
          <Pressable accessibilityRole="button" onPress={start} hitSlop={8} style={{ backgroundColor: c.action, borderRadius: radius.pill, paddingHorizontal: 18, minHeight: 40, justifyContent: 'center' }}>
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

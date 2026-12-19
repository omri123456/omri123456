import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { MealEditor } from '../../features/meal/MealEditor';
import { pickMealPhoto } from '../../features/meal/photo';
import { useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Row, Screen } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** Step 1: take the photo (or skip). Step 2: review items and save. */
export default function Capture() {
  const c = useColors();
  const { state } = useStore();
  const [stage, setStage] = useState<'shoot' | 'review'>('shoot');
  const [photo, setPhoto] = useState<string | undefined>();
  const [key, setKey] = useState(0);

  const shoot = async (source: 'camera' | 'library') => {
    const uri = await pickMealPhoto(Platform.OS === 'web' ? 'library' : source);
    if (uri) {
      setPhoto(uri);
      setStage('review');
    }
  };

  if (stage === 'review') {
    return (
      <Screen title="ארוחה חדשה" trailing={<Button kind="plain" label="ביטול" onPress={() => { setStage('shoot'); setPhoto(undefined); }} />}>
        {photo ? (
          <View style={[styles.note, { backgroundColor: c.surface }]}>
            <Icon name="search" size={18} color={c.textSecondary} />
            <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
              זיהוי הרכיבים מהתמונה עוד לא מחובר. מוסיפים אותם מהמאגר, והתמונה נשמרת ביומן.
            </Text>
          </View>
        ) : null}
        <MealEditor
          key={key}
          initialPhoto={photo}
          onSaved={(m) => {
            setKey((k) => k + 1);
            setStage('shoot');
            setPhoto(undefined);
            router.push(`/meal/${m.id}`);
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
        <Icon name="plate" size={56} color="rgba(255,255,255,0.35)" />
        <Text variant="headline" align="center" style={{ color: '#FFFFFF' }}>מצלמים את הצלחת מלמעלה</Text>
        <Text variant="footnote" align="center" style={{ color: 'rgba(255,255,255,0.7)' }}>כל הצלחת בתוך המסגרת, באור טוב</Text>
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
      {state.savedMeals.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <Text variant="headline">הארוחות הקבועות שלי</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {state.savedMeals.map((m) => (
              <Chip key={m.id} label={m.name} selected={false} onPress={() => setStage('review')} />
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

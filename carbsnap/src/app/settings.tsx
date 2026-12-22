import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SettingsForm } from '../features/profile/SettingsForm';
import { useStore } from '../store/store';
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
  const { state, updateProfile, updateSettings, removeFood, removeSavedMeal, resetAll } = useStore();
  const [saved, setSaved] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <Screen title="הגדרות" trailing={<Button kind="plain" icon="back" label="חזרה" onPress={back} />}>
      <SettingsForm initial={state.settings} submitLabel="שמירת ההגדרות" onSubmit={(s) => { updateSettings(s); setSaved(true); }} />
      {saved ? <Text tone="inRange" accessibilityLiveRegion="polite">ההגדרות נשמרו.</Text> : null}

      <Section heading="סוכר על המסך" footer="אפשר להשתמש באפליקציה בלי סוכר בכלל. התראה על סוכר נמוך מופיעה גם כשהגרפים מוסתרים.">
        <Row><Chip label="להציג סוכר וגרפים" selected={state.profile?.showGlucose !== false}
          onPress={() => state.profile && updateProfile({ ...state.profile, showGlucose: state.profile.showGlucose === false })} /></Row>
      </Section>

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

      <Section heading="נתונים" footer="בגרסה הזו הכול נשמר רק בדפדפן הזה. ניקוי נתוני הדפדפן מוחק את היומן.">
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
    </Screen>
  );
}

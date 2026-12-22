import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { photoSource } from '../../demo/photos';
import { SOURCE_LABEL_HE } from '../../data/catalog';
import { formatCarbRange } from '../../domain/carbMath';
import { TAG_LABELS_HE } from '../../domain/clinicExport';
import { givenUnits, openMeal } from '../../domain/dose';
import { formatDuration } from '../../domain/glucoseCurve';
import { formatGlucose } from '../../domain/units';
import { MealEditor } from '../../features/meal/MealEditor';
import { mealCurve, mealStats, mealTitle, shortName, slotLabel, timeLabel } from '../../features/meal/mealView';
import { useAudience, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { ltr } from '../../ui/bidi';
import { GlucoseValue } from '../../ui/GlucoseValue';
import { Icon } from '../../ui/Icon';
import { Divider, Row, Screen, Section } from '../../ui/Layout';
import { AdultDose } from '../../features/dose/AdultDose';
import { ChildDose } from '../../features/dose/ChildDose';
import { Plate, PlateLegend } from '../../ui/Plate';
import { Photo } from '../../ui/Photo';
import { ResponseChart } from '../../ui/ResponseChart';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

function back() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function MealScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id, edit } = useLocalSearchParams<{ id: string; edit?: string }>();
  const { state, deleteMeal } = useStore();
  const meal = state.meals.find((m) => m.id === id);
  const audience = useAudience();
  const [editing, setEditing] = useState(edit === '1');
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!meal) {
    return (
      <Screen title="הארוחה לא נמצאה">
        <Button label="חזרה" onPress={back} />
      </Screen>
    );
  }
  const unit = state.settings!.glucoseUnit;

  if (editing) {
    return (
      <Screen title="עריכת ארוחה" trailing={<Button kind="plain" label="ביטול" onPress={() => (edit === '1' ? back() : setEditing(false))} />}>
        <MealEditor initial={meal} onSaved={() => (edit === '1' ? back() : setEditing(false))} onDelete={() => { setEditing(false); setConfirmDelete(true); }} />
      </Screen>
    );
  }

  const isOpen = openMeal([meal], new Date()) != null;
  const showGlucose = state.profile?.showGlucose !== false;
  const hasPhoto = !!photoSource(meal.photoUri);
  const pts = mealCurve(meal, state.readings);
  const stats = mealStats(meal, state.readings);
  const range = formatCarbRange(meal.carbsLow, meal.carbsHigh);
  const date = new Date(meal.eatenAt).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxl }}>
      <View style={styles.inner}>
        {hasPhoto ? (
          <View>
            <Photo uri={meal.photoUri} style={styles.hero} label={mealTitle(meal)} />
            <Pressable accessibilityRole="button" accessibilityLabel="חזרה" onPress={back}
              style={[styles.back, { top: insets.top + space.md, backgroundColor: 'rgba(0,0,0,0.45)' }]}>
              <Icon name="back" size={22} color="#FFFFFF" />
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.content, { backgroundColor: c.bg }, !hasPhoto && { marginTop: 0, paddingTop: insets.top + space.lg }]}>
          {!hasPhoto ? (
            <Pressable accessibilityRole="button" accessibilityLabel="חזרה" onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44 }}>
              <Icon name="back" size={20} color={c.actionText} />
              <Text tone="action">חזרה</Text>
            </Pressable>
          ) : null}
          <View style={{ gap: 2 }}>
            <Text variant="subhead" tone="secondary">{slotLabel(meal.eatenAt)} · {date} · {timeLabel(meal.eatenAt)}</Text>
            <Text variant="title" accessibilityRole="header">{mealTitle(meal)}</Text>
          </View>

          <View style={[styles.card, { backgroundColor: c.surface }]}>
            <View accessible accessibilityLabel={`${Math.round(meal.totalCarbs)} גרם פחמימות${range ? `, טווח ${range}` : ''}`} style={{ alignItems: 'center' }}>
              <Plate items={meal.items} total={meal.totalCarbs} size={176} />
              {range ? <Text variant="subhead" tone="secondary" align="center" numeric>טווח {ltr(range)} גרם</Text> : null}
            </View>
            <PlateLegend items={meal.items} names={(i) => shortName(i.nameHe)} />
            <Divider />
            {audience === 'child' ? <ChildDose meal={meal} /> : isOpen || givenUnits(meal) != null ? <AdultDose key={`${meal.id}-${meal.totalCarbs}`} meal={meal} self={audience === 'adult'} /> : <Text tone="secondary">לא נרשם אינסולין לארוחה הזו.</Text>}
          </View>

          {showGlucose && pts.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface }]}>
            {pts.length > 0 ? (
              <>
                <Text variant="headline">הסוכר ב-3 השעות שאחרי</Text>
                <ResponseChart points={pts} unit={unit} height={170}
                  label={stats ? `שיא ${formatGlucose(stats.peak, unit)} אחרי ${formatDuration(stats.peakMinutes)}` : 'ערכי סוכר לפני ואחרי'} />
                {stats ? (
                  <Row style={{ justifyContent: 'space-around' }}>
                    {[
                      ['עלייה', stats.rise == null ? '—' : formatGlucose(Math.max(0, stats.rise), unit)],
                      ['שיא', `${formatGlucose(stats.peak, unit)}`],
                      ['זמן לשיא', formatDuration(stats.peakMinutes)],
                      ['חזר לטווח', stats.backInRangeMinutes == null ? '—' : formatDuration(stats.backInRangeMinutes)],
                    ].map(([k, v]) => (
                      <View key={k} style={{ alignItems: 'center' }} accessible accessibilityLabel={`${k}: ${v}`}>
                        <Text variant="headline" numeric align="center">{v}</Text>
                        <Text variant="caption" tone="secondary" align="center">{k}</Text>
                      </View>
                    ))}
                  </Row>
                ) : null}
              </>
            ) : null}
          </View>
          ) : null}

          <Section heading="ביומן">
            <View style={{ gap: space.md }}>
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}><GlucoseValue label="סוכר לפני" mgdl={meal.bgBefore} unit={unit} /></View>
                <View style={{ flex: 1 }}><GlucoseValue label="סוכר כשעתיים אחרי" mgdl={meal.bgAfter2h} unit={unit} /></View>
              </Row>
              <Divider />
              <Row>
                <View style={{ flex: 1 }}>
                  <Text variant="footnote" tone="secondary">אינסולין לאוכל</Text>
                  <Text variant="title2" numeric tone={meal.mealInsulin == null ? 'secondary' : 'primary'}>{meal.mealInsulin == null ? '—' : `${meal.mealInsulin} יח׳`}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="footnote" tone="secondary">אינסולין לתיקון</Text>
                  <Text variant="title2" numeric tone={meal.correctionInsulin == null ? 'secondary' : 'primary'}>{meal.correctionInsulin == null ? '—' : `${meal.correctionInsulin} יח׳`}</Text>
                </View>
              </Row>
              {meal.tags.length || meal.note ? (
                <>
                  <Divider />
                  <Text>{[...meal.tags.map((t) => TAG_LABELS_HE[t]), meal.note].filter(Boolean).join(' · ')}</Text>
                </>
              ) : null}
            </View>
          </Section>

          <Section heading="מאיפה המספרים">
            {meal.items.map((it, i) => (
              <View key={it.id}>
                {i > 0 ? <Divider /> : null}
                <Row style={{ alignItems: 'flex-start' }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="headline">{shortName(it.nameHe)}</Text>
                    <Text variant="footnote" tone="secondary" numeric>
                      {Math.round(it.grams)} ג׳{it.portionLabel ? ` (${it.portionLabel})` : ''} · {it.carbsPer100g} ג׳ ל-100 ג׳{it.highFatOrProtein ? ' · עשיר בשומן' : ''}
                    </Text>
                    <Text variant="caption" tone="secondary">{it.nameHe} · {SOURCE_LABEL_HE[it.source === 'tzameret' ? 'tzameret' : it.source === 'label' ? 'label' : 'user']}</Text>
                  </View>
                  <Text variant="title2" numeric>{Math.round((it.grams * it.carbsPer100g) / 100)}</Text>
                </Row>
              </View>
            ))}
          </Section>

          <Button label={meal.bgAfter2h == null ? 'השלמת ערכים ועריכה' : 'עריכה'} onPress={() => setEditing(true)} />
          {confirmDelete ? (
            <View style={{ gap: space.sm }}>
              <Text>למחוק את הארוחה מהיומן? אי אפשר לבטל.</Text>
              <Button label="מחיקה" onPress={() => { deleteMeal(meal.id); back(); }} />
              <Button kind="secondary" label="ביטול" onPress={() => setConfirmDelete(false)} />
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  inner: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  hero: { width: '100%', aspectRatio: 4 / 3 },
  back: { position: 'absolute', right: space.lg, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  content: { padding: space.lg, gap: space.lg, marginTop: -space.xl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  card: { borderRadius: radius.lg, padding: space.lg, gap: space.md },
});

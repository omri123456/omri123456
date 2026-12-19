import { useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { defaultRange, exceedsCap, formatCarbRange, LOW_CONFIDENCE, summarize } from '../../domain/carbMath';
import { isLow } from '../../domain/glucose';
import { TAG_LABELS_HE } from '../../domain/clinicExport';
import type { Food, Meal, MealItem, MealTag } from '../../domain/types';
import { formatGlucose, parseGlucose } from '../../domain/units';
import { newId, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { Chip, Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Divider, Row, Section } from '../../ui/Layout';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { pickMealPhoto } from './photo';

const TAGS: MealTag[] = ['exercise', 'sick', 'stress', 'high_fat'];
const num = (s: string) => {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};
const p2 = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

interface ItemDraft {
  item: MealItem;
  gramsText: string;
  weighed: boolean;
}

function itemFromFood(f: Food, grams = 100): ItemDraft {
  const r = defaultRange(grams, false);
  return {
    gramsText: String(grams),
    weighed: false,
    item: { id: newId(), foodId: f.id, nameHe: f.nameHe, carbsPer100g: f.carbsPer100g, grams, gramsLow: r.low, gramsHigh: r.high, confidence: 0.8, highFatOrProtein: false, editedByUser: true },
  };
}

function withGrams(d: ItemDraft, text: string, weighed: boolean): ItemDraft {
  const g = num(text);
  const grams = g != null && !Number.isNaN(g) ? g : 0;
  const r = defaultRange(grams, weighed);
  return { gramsText: text, weighed, item: { ...d.item, grams, gramsLow: r.low, gramsHigh: r.high, confidence: weighed ? 1 : 0.8, editedByUser: true } };
}

export function MealEditor({ initial, onSaved, onDelete }: { initial?: Meal; onSaved: (m: Meal) => void; onDelete?: () => void }) {
  const c = useColors();
  const { state, saveMeal, addFood, addSavedMeal } = useStore();
  const unit = state.settings!.glucoseUnit;
  const isKid = state.profile?.role === 'kid';

  const [photo, setPhoto] = useState<string | undefined>(initial?.photoUri);
  const [items, setItems] = useState<ItemDraft[]>(
    () => initial?.items.map((item) => ({ item, gramsText: String(item.grams), weighed: item.gramsLow === item.gramsHigh })) ?? [],
  );
  const [eatenAt, setEatenAt] = useState(toLocalInput(initial?.eatenAt ?? new Date().toISOString()));
  const glucoseText = (v: number | null | undefined) => (v == null ? '' : formatGlucose(v, unit));
  const [bgBefore, setBgBefore] = useState(glucoseText(initial?.bgBefore));
  const [bgAfter, setBgAfter] = useState(glucoseText(initial?.bgAfter2h));
  const [mealIns, setMealIns] = useState(initial?.mealInsulin?.toString() ?? '');
  const [corrIns, setCorrIns] = useState(initial?.correctionInsulin?.toString() ?? '');
  const [tags, setTags] = useState<MealTag[]>(initial?.tags ?? []);
  const [note, setNote] = useState(initial?.note ?? '');
  const [query, setQuery] = useState('');
  const [newFood, setNewFood] = useState<{ carbs: string; fromLabel: boolean } | null>(null);
  const [capConfirmed, setCapConfirmed] = useState(false);
  const [saveAsName, setSaveAsName] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const summary = useMemo(() => summarize(items.map((d) => d.item)), [items]);
  const range = formatCarbRange(summary.low, summary.high);
  const overCap = exceedsCap(summary.high, isKid);
  const bgBeforeMgdl = parseGlucose(bgBefore, unit);
  const lowNow = isLow(bgBeforeMgdl);

  const q = query.trim().toLowerCase();
  const matches = q ? state.foods.filter((f) => f.nameHe.includes(query.trim()) || f.nameEn?.toLowerCase().includes(q)).slice(0, 8) : [];
  const savedMatches = q ? state.savedMeals.filter((m) => m.name.includes(query.trim())).slice(0, 4) : state.savedMeals.slice(0, 4);

  const addItem = (f: Food) => {
    setItems((xs) => [...xs, itemFromFood(f)]);
    setQuery('');
    setNewFood(null);
  };

  const createFood = () => {
    const carbs = num(newFood?.carbs ?? '');
    if (carbs == null || Number.isNaN(carbs) || carbs > 100) {
      setErrors({ newFood: 'מזינים גרם פחמימות ל-100 גרם, מספר בין 0 ל-100' });
      return;
    }
    setErrors({});
    addItem(addFood({ nameHe: query.trim(), carbsPer100g: carbs, source: newFood!.fromLabel ? 'label' : 'user' }));
  };

  const save = () => {
    const e: Record<string, string> = {};
    if (items.length === 0) e.items = 'מוסיפים לפחות רכיב אחד';
    if (items.some((d) => !(d.item.grams > 0))) e.items = 'לכל רכיב צריך כמות בגרמים';
    const bb = parseGlucose(bgBefore, unit);
    const ba = parseGlucose(bgAfter, unit);
    if (bgBefore.trim() && bb == null) e.bgBefore = 'ערך לא תקין';
    if (bgAfter.trim() && ba == null) e.bgAfter = 'ערך לא תקין';
    const mi = num(mealIns);
    const ci = num(corrIns);
    if (Number.isNaN(mi)) e.mealIns = 'מספר יחידות לא תקין';
    if (Number.isNaN(ci)) e.corrIns = 'מספר יחידות לא תקין';
    const when = new Date(eatenAt);
    if (Number.isNaN(when.getTime())) e.eatenAt = 'זמן לא תקין';
    if (overCap && !capConfirmed) e.cap = 'צריך לאשר את הכמות החריגה';
    setErrors(e);
    if (Object.keys(e).length) return;

    const meal: Meal = {
      id: initial?.id ?? newId(),
      photoUri: photo,
      eatenAt: when.toISOString(),
      items: items.map((d) => d.item),
      totalCarbs: summary.total,
      carbsLow: summary.low,
      carbsHigh: summary.high,
      mealInsulin: mi,
      correctionInsulin: ci,
      bgBefore: bb,
      bgAfter2h: ba,
      bgAfterAt: ba == null ? null : initial?.bgAfter2h === ba ? initial.bgAfterAt : null,
      tags,
      note: note.trim(),
    };
    saveMeal(meal);
    if (saveAsName?.trim()) addSavedMeal({ name: saveAsName.trim(), items: meal.items });
    onSaved(meal);
  };

  return (
    <View style={{ gap: space.xl }}>
      {/* Photo */}
      <Section>
        {photo ? (
          <View style={{ gap: space.md }}>
            <Image source={{ uri: photo }} style={styles.photo} accessibilityLabel="תמונת הארוחה" />
            <Button kind="plain" label="הסרת התמונה" onPress={() => setPhoto(undefined)} />
          </View>
        ) : (
          <View style={{ gap: space.md }}>
            <Button icon="camera" label="צילום הצלחת" large onPress={async () => setPhoto((await pickMealPhoto(Platform.OS === 'web' ? 'library' : 'camera')) ?? undefined)} />
            <Text variant="footnote" tone="secondary" align="center">
              זיהוי אוטומטי מהתמונה יתחבר בשלב הבא. בינתיים התמונה נשמרת ביומן, ואת הרכיבים מוסיפים כאן.
            </Text>
          </View>
        )}
      </Section>

      {/* Total, shown large like a clock */}
      <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`סך הכול ${Math.round(summary.total)} גרם פחמימות${range ? `, טווח ${range}` : ''}`} style={{ alignItems: 'center', gap: space.xs }}>
        <Text variant="display" numeric align="center">{Math.round(summary.total)}</Text>
        <Text variant="headline" tone="secondary" align="center" numeric>
          {range ? `גרם פחמימות · טווח ${range}` : 'גרם פחמימות'}
        </Text>
      </View>

      {/* Items */}
      <Section heading="מה בצלחת">
        <View style={{ gap: space.md }}>
          {items.map((d, i) => (
            <View key={d.item.id} style={{ gap: space.sm }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ justifyContent: 'space-between' }}>
                <Text variant="headline" style={{ flex: 1 }}>{d.item.nameHe}</Text>
                <Text variant="headline" numeric>
                  {Math.round((d.item.grams * d.item.carbsPer100g) / 100)} ג׳
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`הסרת ${d.item.nameHe}`} style={{ padding: space.sm }} onPress={() => setItems((xs) => xs.filter((x) => x.item.id !== d.item.id))}>
                  <Icon name="close" size={18} color={c.textSecondary} />
                </Pressable>
              </Row>
              <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Field compact label="כמות" suffix="גרם" keyboardType="decimal-pad" value={d.gramsText}
                  onChangeText={(v) => setItems((xs) => xs.map((x) => (x.item.id === d.item.id ? withGrams(x, v, x.weighed) : x)))} />
                <Chip label="שקלתי" selected={d.weighed} onPress={() => setItems((xs) => xs.map((x) => (x.item.id === d.item.id ? withGrams(x, x.gramsText, !x.weighed) : x)))} />
                <Chip label="שומני או עשיר בחלבון" selected={d.item.highFatOrProtein}
                  onPress={() => setItems((xs) => xs.map((x) => (x.item.id === d.item.id ? { ...x, item: { ...x.item, highFatOrProtein: !x.item.highFatOrProtein } } : x)))} />
              </Row>
              <Text variant="footnote" tone="secondary" numeric>
                {d.item.carbsPer100g} ג׳ פחמימות ל-100 ג׳{d.weighed ? '' : ` · הערכה ${d.item.gramsLow}–${d.item.gramsHigh} גרם`}
                {d.item.confidence < LOW_CONFIDENCE ? ' · כדאי לבדוק את הרכיב הזה' : ''}
              </Text>
            </View>
          ))}

          {items.length > 0 ? <Divider /> : null}
          <Field label="הוספת רכיב" value={query} onChangeText={(v) => { setQuery(v); setNewFood(null); }} placeholder="חיפוש: פיתה, אורז, תפוח…" />
          {matches.map((f) => (
            <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`הוספת ${f.nameHe}`} onPress={() => addItem(f)} style={[styles.result, { backgroundColor: c.surfaceAlt }]}>
              <Icon name="plus" size={18} color={c.actionText} />
              <Text style={{ flex: 1 }}>{f.nameHe}</Text>
              <Text variant="footnote" tone="secondary" numeric>{f.carbsPer100g} ג׳ ל-100 ג׳</Text>
            </Pressable>
          ))}
          {savedMatches.length > 0 ? (
            <Row style={{ flexWrap: 'wrap' }}>
              {savedMatches.map((m) => (
                <Chip key={m.id} label={m.name} selected={false}
                  onPress={() => { setItems((xs) => [...xs, ...m.items.map((it) => ({ item: { ...it, id: newId() }, gramsText: String(it.grams), weighed: it.gramsLow === it.gramsHigh }))]); setQuery(''); }} />
              ))}
            </Row>
          ) : null}
          {q && matches.length === 0 && !newFood ? (
            <Button kind="secondary" icon="plus" label={`"${query.trim()}" חדש ברשימה שלי`} onPress={() => setNewFood({ carbs: '', fromLabel: true })} />
          ) : null}
          {newFood ? (
            <View style={[styles.newFood, { borderColor: c.separator }]}>
              <Text variant="subhead">
                כמה פחמימות יש ב-100 גרם של {query.trim()}? מזינים מתווית המוצר או לפי הדיאטנית. האפליקציה לא מנחשת ערכים תזונתיים.
              </Text>
              <Field label="פחמימות ל-100 גרם" suffix="גרם" keyboardType="decimal-pad" value={newFood.carbs} error={errors.newFood}
                onChangeText={(v) => setNewFood({ ...newFood, carbs: v })} />
              <Row style={{ flexWrap: 'wrap' }}>
                <Chip label="מתווית המוצר" selected={newFood.fromLabel} onPress={() => setNewFood({ ...newFood, fromLabel: true })} />
                <Chip label="ממקור אחר" selected={!newFood.fromLabel} onPress={() => setNewFood({ ...newFood, fromLabel: false })} />
              </Row>
              <Button label="שמירה והוספה לצלחת" onPress={createFood} />
            </View>
          ) : null}
          {errors.items ? <Text variant="footnote" tone="low">{errors.items}</Text> : null}
        </View>
      </Section>

      {overCap ? (
        <Section style={{ backgroundColor: c.lowSurface }}>
          <View style={{ gap: space.sm }}>
            <Row><Icon name="alert" color={c.lowText} /><Text variant="headline" tone="low">כמות פחמימות גבוהה מהרגיל</Text></Row>
            <Text>עד {Math.round(summary.high)} גרם. כדאי לבדוק שוב את הכמויות לפני השמירה.</Text>
            <Chip label="בדקתי, הכמות נכונה" selected={capConfirmed} onPress={() => setCapConfirmed(!capConfirmed)} />
            {errors.cap ? <Text variant="footnote" tone="low">{errors.cap}</Text> : null}
          </View>
        </Section>
      ) : null}

      {/* Diary details */}
      <Section heading="ליומן">
        <View style={{ gap: space.md }}>
          <Field label="מתי" inputType="datetime-local" value={eatenAt} onChangeText={setEatenAt} error={errors.eatenAt} />
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Field compact label="סוכר לפני" suffix={unit} keyboardType="decimal-pad" value={bgBefore} onChangeText={setBgBefore} error={errors.bgBefore} />
            <Field compact label="סוכר כשעתיים אחרי" suffix={unit} keyboardType="decimal-pad" value={bgAfter} onChangeText={setBgAfter} error={errors.bgAfter} />
          </Row>
          {lowNow ? (
            <View style={[styles.alert, { backgroundColor: c.lowSurface }]} accessibilityRole="alert">
              <Icon name="alert" color={c.lowText} />
              <Text variant="headline" tone="low" style={{ flex: 1 }}>
                סוכר נמוך ({formatGlucose(bgBeforeMgdl!, unit)}). קודם מטפלים בנמוך לפי ההנחיות שלכם.
              </Text>
            </View>
          ) : null}
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Field compact label="אינסולין לאוכל" suffix="יח׳" keyboardType="decimal-pad" value={mealIns} onChangeText={setMealIns} error={errors.mealIns} />
            <Field compact label="אינסולין לתיקון" suffix="יח׳" keyboardType="decimal-pad" value={corrIns} onChangeText={setCorrIns} error={errors.corrIns} />
          </Row>
          <Text variant="footnote" tone="secondary">רושמים את מה שהוזרק בפועל. האפליקציה לא מחשבת מינון.</Text>
          <Row style={{ flexWrap: 'wrap' }}>
            {TAGS.map((t) => (
              <Chip key={t} label={TAG_LABELS_HE[t]} selected={tags.includes(t)} onPress={() => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))} />
            ))}
          </Row>
          <Field label="הערה" value={note} onChangeText={setNote} multiline />
        </View>
      </Section>

      <Section>
        <View style={{ gap: space.sm }}>
          <Chip label="לשמור גם כארוחה קבועה" selected={saveAsName != null} onPress={() => setSaveAsName(saveAsName == null ? '' : null)} />
          {saveAsName != null ? <Field label="שם הארוחה" placeholder="הכריך של הבוקר" value={saveAsName} onChangeText={setSaveAsName} /> : null}
        </View>
      </Section>

      <Button label="שמירת הארוחה" onPress={save} haptic large={isKid} />
      {onDelete ? <Button kind="secondary" label="מחיקת הארוחה" onPress={onDelete} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.sm, minHeight: 44 },
  newFood: { gap: space.md, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});

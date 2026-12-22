import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SOURCE_LABEL_HE, useCatalog } from '../../data/catalog';
import { defaultRange, exceedsCap, formatCarbRange, LOW_CONFIDENCE, summarize } from '../../domain/carbMath';
import { TAG_LABELS_HE } from '../../domain/clinicExport';
import { isHighFat, searchFoods, type CatalogFood } from '../../domain/foodSearch';
import { isLow } from '../../domain/glucose';
import { readingNear } from '../../domain/glucoseCurve';
import type { Meal, MealItem, MealTag } from '../../domain/types';
import { formatGlucose, parseGlucose } from '../../domain/units';
import { newId, useAudience, useStore } from '../../store/store';
import { Button } from '../../ui/Button';
import { ltr } from '../../ui/bidi';
import { Chip, Field } from '../../ui/Field';
import { Icon } from '../../ui/Icon';
import { Divider, Row, Section } from '../../ui/Layout';
import { Photo } from '../../ui/Photo';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { Plate } from '../../ui/Plate';
import type { Recognized, Unmatched } from '../recognize/recognize';
import { shortName } from './mealView';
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
  portions: { label: string; grams: number }[];
}

/** A typical single serving: prefer medium units and servings, then the smallest sensible portion. */
const PREFERRED = ['יחידה בינונית', 'יחידה', 'מנה בינונית', 'פרוסה בינונית', 'פרוסה', 'כוס', 'גביע', 'מנה', 'משולש', 'יחידה קטנה', 'מנה קטנה'];
function defaultPortion(ps: { label: string; grams: number }[]) {
  const ok = ps.filter((p) => p.grams >= 10 && p.grams <= 400 && !p.label.includes('גדול'));
  for (const label of PREFERRED) {
    const hit = ok.find((p) => p.label === label);
    if (hit) return hit;
  }
  return [...ok].sort((a, b) => a.grams - b.grams).find((p) => p.grams >= 25) ?? null;
}

function draftFromFood(f: CatalogFood): ItemDraft {
  const portion = defaultPortion(f.portions);
  const grams = portion?.grams ?? 100;
  const r = defaultRange(grams, false);
  return {
    gramsText: String(grams),
    weighed: false,
    portions: f.portions.filter((p) => p.grams <= 600),
    item: {
      id: newId(), foodId: f.id, nameHe: f.nameHe, carbsPer100g: f.carbsPer100g, grams, gramsLow: r.low, gramsHigh: r.high,
      confidence: 0.8, highFatOrProtein: isHighFat(f), editedByUser: true, source: f.source, portionLabel: portion?.label,
    },
  };
}

function withGrams(d: ItemDraft, text: string, weighed: boolean, portionLabel?: string): ItemDraft {
  const g = num(text);
  const grams = g != null && !Number.isNaN(g) ? g : 0;
  const r = defaultRange(grams, weighed);
  return { ...d, gramsText: text, weighed, item: { ...d.item, grams, gramsLow: r.low, gramsHigh: r.high, confidence: weighed ? 1 : 0.8, editedByUser: true, portionLabel } };
}

const draftOf = (item: MealItem): ItemDraft => ({ item, gramsText: String(item.grams), weighed: item.gramsLow === item.gramsHigh, portions: [] });

export function MealEditor({ initial, initialPhoto, recognized, onSaved, onDelete }: { initial?: Meal; initialPhoto?: string; recognized?: Recognized; onSaved: (m: Meal) => void; onDelete?: () => void }) {
  const c = useColors();
  const { state, saveMeal, addFood, addSavedMeal } = useStore();
  const unit = state.settings!.glucoseUnit;
  const isChild = useAudience() === 'child';
  const isKid = state.profile?.role === 'kid' || isChild;
  const catalog = useCatalog(state.foods);

  const [photo, setPhoto] = useState<string | undefined>(initial?.photoUri ?? initialPhoto);
  const [title, setTitle] = useState(initial?.title ?? recognized?.title ?? '');
  const [items, setItems] = useState<ItemDraft[]>(() => (initial?.items ?? recognized?.items ?? []).map(draftOf));
  const [unmatched, setUnmatched] = useState<Unmatched[]>(recognized?.unmatched ?? []);
  const [more, setMore] = useState(false);
  const [replacing, setReplacing] = useState<Unmatched | null>(null);
  // Portions come from the catalogue, which loads after the first render.
  useEffect(() => {
    if (!catalog.ready) return;
    const byId = new Map(catalog.foods.map((f) => [f.id, f]));
    setItems((xs) => xs.map((d) => (d.portions.length ? d : { ...d, portions: (byId.get(d.item.foodId)?.portions ?? []).filter((p) => p.grams <= 600) })));
  }, [catalog.ready, catalog.foods]);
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

  const q = query.trim();
  const matches = useMemo(() => (q.length >= 2 ? searchFoods(catalog.foods, q, 8) : []), [catalog.foods, q]);
  const savedMatches = q ? state.savedMeals.filter((m) => m.name.includes(q)).slice(0, 4) : state.savedMeals.slice(0, 6);

  const addItem = (f: CatalogFood) => {
    // A food that replaces one from the photo keeps the photo's weight estimate.
    const d = draftFromFood(f);
    setItems((xs) => [...xs, replacing ? withGrams(d, String(replacing.grams), false) : d]);
    if (replacing) setUnmatched((xs) => xs.filter((x) => x.id !== replacing.id));
    setReplacing(null);
    setQuery('');
    setNewFood(null);
  };
  const updateItem = (id: string, fn: (d: ItemDraft) => ItemDraft) => setItems((xs) => xs.map((x) => (x.item.id === id ? fn(x) : x)));

  const createFood = () => {
    const carbs = num(newFood?.carbs ?? '');
    if (carbs == null || Number.isNaN(carbs) || carbs > 100) {
      setErrors({ newFood: 'מזינים גרם פחמימות ל-100 גרם, מספר בין 0 ל-100' });
      return;
    }
    setErrors({});
    const f = addFood({ nameHe: q, carbsPer100g: carbs, source: newFood!.fromLabel ? 'label' : 'user' });
    addItem({ id: f.id, nameHe: f.nameHe, nameEn: '', carbsPer100g: f.carbsPer100g, fiber: null, fat: null, protein: null, portions: [], source: newFood!.fromLabel ? 'label' : 'user' });
  };

  const save = () => {
    const e: Record<string, string> = {};
    if (items.length === 0) e.items = 'מוסיפים לפחות רכיב אחד';
    if (unmatched.length) e.items = 'יש מאכל מהתמונה שלא נמצא במאגר. מחפשים אותו או מסירים אותו.';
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
    if (e.bgBefore || e.bgAfter || e.mealIns || e.corrIns || e.eatenAt) setMore(true);
    if (overCap && !capConfirmed) e.cap = 'צריך לאשר את הכמות החריגה';
    setErrors(e);
    if (Object.keys(e).length) return;

    const meal: Meal = {
      id: initial?.id ?? newId(),
      photoUri: photo,
      title: title.trim() || undefined,
      eatenAt: when.toISOString(),
      items: items.map((d) => d.item),
      totalCarbs: summary.total,
      carbsLow: summary.low,
      carbsHigh: summary.high,
      mealInsulin: mi,
      correctionInsulin: ci,
      dose: initial?.dose ?? null,
      insulinGivenAt: mi == null && ci == null ? null : (initial?.insulinGivenAt ?? null),
      bgBefore: bb ?? readingNear(state.readings, when)?.mgdl ?? null,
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
    <View style={{ gap: space.lg }}>
      {photo ? (
        <View>
          <Photo uri={photo} style={styles.photo} label="תמונת הארוחה" />
          <Pressable accessibilityRole="button" accessibilityLabel="הסרת התמונה" onPress={() => setPhoto(undefined)} style={styles.photoX}>
            <Icon name="close" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : (
        <Button kind="secondary" icon="camera" label="הוספת תמונה" onPress={async () => setPhoto((await pickMealPhoto(Platform.OS === 'web' ? 'library' : 'camera'))?.keep)} />
      )}

      <View style={[styles.totalCard, { backgroundColor: c.surface }]} accessible accessibilityLiveRegion="polite"
        accessibilityLabel={`סך הכול ${Math.round(summary.total)} גרם פחמימות${range ? `, טווח ${range}` : ''}`}>
        <Plate items={items.map((d) => d.item)} total={summary.total} size={168} />
        {range ? <Text variant="subhead" tone="secondary" align="center" numeric>טווח {ltr(range)} גרם</Text> : null}
        {summary.itemsNeedingReview.length ? <Text variant="footnote" tone="secondary" align="center">יש רכיבים שכדאי לבדוק שוב</Text> : null}
      </View>

      <Section heading="מה בצלחת">
        <View style={{ gap: space.md }}>
          {recognized?.question ? <Text variant="headline">{recognized.question}</Text> : null}
          {unmatched.map((u) => (
            <View key={u.id} style={[styles.newFood, { borderColor: c.separator }]}>
              <Text variant="headline">{u.name}, כ-{u.grams} ג׳</Text>
              <Text variant="footnote" tone="secondary">זוהה בתמונה ולא נמצא במאגר, ולכן לא נספר בפחמימות.</Text>
              <Row style={{ flexWrap: 'wrap' }}>
                <Button kind="secondary" label="חיפוש במאגר" onPress={() => { setQuery(u.name); setReplacing(u); }} />
                <Button kind="plain" label="זה לא בצלחת" onPress={() => setUnmatched((xs) => xs.filter((x) => x.id !== u.id))} />
              </Row>
            </View>
          ))}
          {items.length === 0 && !unmatched.length ? <Text tone="secondary">מחפשים מאכל במאגר ומוסיפים אותו לצלחת.</Text> : null}
          {items.map((d, i) => (
            <View key={d.item.id} style={{ gap: space.sm }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ alignItems: 'flex-start' }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="headline">{shortName(d.item.nameHe)}</Text>
                  <Text variant="caption" tone="secondary" numberOfLines={2}>
                    {d.item.nameHe} · {d.item.carbsPer100g} ג׳ ל-100 ג׳{d.item.source ? ` · ${SOURCE_LABEL_HE[d.item.source === 'tzameret' ? 'tzameret' : d.item.source === 'label' ? 'label' : 'user']}` : ''}
                  </Text>
                </View>
                <Text variant="title2" numeric>{Math.round((d.item.grams * d.item.carbsPer100g) / 100)}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`הסרת ${shortName(d.item.nameHe)}`} style={{ padding: space.xs }}
                  onPress={() => setItems((xs) => xs.filter((x) => x.item.id !== d.item.id))}>
                  <Icon name="close" size={18} color={c.textSecondary} />
                </Pressable>
              </Row>
              {d.portions.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
                  {d.portions.map((p) => (
                    <Chip key={p.label} label={`${p.label} · ${Math.round(p.grams)} ג׳`} selected={d.item.portionLabel === p.label && d.item.grams === p.grams}
                      onPress={() => updateItem(d.item.id, (x) => withGrams(x, String(p.grams), false, p.label))} />
                  ))}
                </ScrollView>
              ) : null}
              <Row style={{ alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Field compact label="כמות" suffix="גרם" keyboardType="decimal-pad" value={d.gramsText}
                  onChangeText={(v) => updateItem(d.item.id, (x) => withGrams(x, v, x.weighed))} />
                <Chip label="שקלתי" selected={d.weighed} onPress={() => updateItem(d.item.id, (x) => withGrams(x, x.gramsText, !x.weighed, x.item.portionLabel))} />
                {!isChild ? <Chip label="עשיר בשומן" selected={d.item.highFatOrProtein}
                  onPress={() => updateItem(d.item.id, (x) => ({ ...x, item: { ...x.item, highFatOrProtein: !x.item.highFatOrProtein } }))} /> : null}
              </Row>
              {!d.weighed ? (
                <Text variant="footnote" tone="secondary" numeric>
                  הערכה בעין: {ltr(`${d.item.gramsLow}–${d.item.gramsHigh}`)} גרם
                </Text>
              ) : null}
              {d.item.confidence < LOW_CONFIDENCE ? (
                <Row style={{ flexWrap: 'wrap' }}>
                  <Text variant="subhead" style={{ flex: 1, minWidth: 160 }}>הזיהוי לא בטוח כאן. זה המאכל, וזו הכמות?</Text>
                  <Button kind="secondary" label="כן, נכון" onPress={() => updateItem(d.item.id, (x) => ({ ...x, item: { ...x.item, confidence: 0.8, editedByUser: true } }))} />
                </Row>
              ) : null}
            </View>
          ))}

          <Divider />
          <Field label="הוספת מאכל מהמאגר" value={query} onChangeText={(v) => { setQuery(v); setNewFood(null); }} placeholder="חיפוש: פיתה, אורז, שקשוקה…" />
          {!catalog.ready && q.length >= 2 ? <Text variant="footnote" tone="secondary">טוען את מאגר המזון…</Text> : null}
          {matches.map((f) => (
            <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`הוספת ${f.nameHe}, ${f.carbsPer100g} גרם פחמימות ל-100 גרם`} onPress={() => addItem(f)}
              style={({ pressed }) => [styles.result, { opacity: pressed ? 0.6 : 1 }]}>
              <Icon name="plus" size={18} color={c.actionText} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1}>{f.nameHe}</Text>
                <Text variant="caption" tone="secondary">{SOURCE_LABEL_HE[f.source]}{f.portions[0] ? ` · ${f.portions[0].label} ${Math.round(f.portions[0].grams)} ג׳` : ''}</Text>
              </View>
              <Text variant="subhead" tone="secondary" numeric>{f.carbsPer100g} ג׳/100</Text>
            </Pressable>
          ))}
          {!q && savedMatches.length > 0 ? (
            <View style={{ gap: space.sm }}>
              <Text variant="footnote" tone="secondary">הארוחות הקבועות שלי</Text>
              <Row style={{ flexWrap: 'wrap' }}>
                {savedMatches.map((m) => (
                  <Chip key={m.id} label={m.name} selected={false}
                    onPress={() => setItems((xs) => [...xs, ...m.items.map((it) => ({ item: { ...it, id: newId() }, gramsText: String(it.grams), weighed: it.gramsLow === it.gramsHigh, portions: [] }))])} />
                ))}
              </Row>
            </View>
          ) : null}
          {catalog.ready && q.length >= 2 && matches.length === 0 && !newFood ? (
            <View style={{ gap: space.sm }}>
              <Text variant="footnote" tone="secondary">"{q}" לא נמצא במאגר.</Text>
              <Button kind="secondary" icon="plus" label="הוספה עם ערך מהתווית" onPress={() => setNewFood({ carbs: '', fromLabel: true })} />
            </View>
          ) : null}
          {newFood ? (
            <View style={[styles.newFood, { borderColor: c.separator }]}>
              <Text variant="subhead">כמה פחמימות יש ב-100 גרם של {q}? מזינים מתווית המוצר או לפי הדיאטנית. האפליקציה לא מנחשת ערכים.</Text>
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

      {!more ? (
        <Button kind="plain" label="שעה, סוכר, אינסולין והערות" onPress={() => setMore(true)} />
      ) : (
      <Section heading="ליומן">
        <View style={{ gap: space.md }}>
          <Field label="שם הארוחה" value={title} onChangeText={setTitle} placeholder="למשל: שניצל עם אורז" />
          <Field label="מתי" inputType="datetime-local" value={eatenAt} onChangeText={setEatenAt} error={errors.eatenAt} />
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Field compact label="סוכר לפני" suffix={unit} keyboardType="decimal-pad" value={bgBefore} onChangeText={setBgBefore} error={errors.bgBefore} />
            <Field compact label="סוכר כשעתיים אחרי" suffix={unit} keyboardType="decimal-pad" value={bgAfter} onChangeText={setBgAfter} error={errors.bgAfter} />
          </Row>
          {lowNow ? (
            <View style={[styles.alert, { backgroundColor: c.lowSurface }]} accessibilityRole="alert">
              <Icon name="alert" color={c.lowText} />
              <Text variant="headline" tone="low" style={{ flex: 1 }}>סוכר נמוך ({formatGlucose(bgBeforeMgdl!, unit)}). קודם מטפלים בנמוך לפי ההנחיות שלכם.</Text>
            </View>
          ) : null}
          {!isChild ? <>
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Field compact label="אינסולין שניתן לאוכל" suffix="יח׳" keyboardType="decimal-pad" value={mealIns} onChangeText={setMealIns} error={errors.mealIns} />
            <Field compact label="אינסולין לתיקון" suffix="יח׳" keyboardType="decimal-pad" value={corrIns} onChangeText={setCorrIns} error={errors.corrIns} />
          </Row>
          <Text variant="footnote" tone="secondary">רק אם האינסולין כבר ניתן. אחרת משאירים ריק, ואחרי השמירה עוברים לאישור הכמות.</Text>
          </> : null}
          <Row style={{ flexWrap: 'wrap' }}>
            {TAGS.map((t) => (
              <Chip key={t} label={TAG_LABELS_HE[t]} selected={tags.includes(t)} onPress={() => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))} />
            ))}
          </Row>
          <Field label="הערה" value={note} onChangeText={setNote} multiline />
          <Chip label="לשמור גם כארוחה קבועה" selected={saveAsName != null} onPress={() => setSaveAsName(saveAsName == null ? title : null)} />
          {saveAsName != null ? <Field label="שם הארוחה הקבועה" placeholder="הכריך של הבוקר" value={saveAsName} onChangeText={setSaveAsName} /> : null}
        </View>
      </Section>
      )}

      <Button label={isChild ? 'שליחה להורים' : 'שמירת הארוחה'} onPress={save} haptic large={isKid} />
      {onDelete ? <Button kind="secondary" label="מחיקת הארוחה" onPress={onDelete} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg },
  photoX: { position: 'absolute', top: space.md, left: space.md, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  totalCard: { alignItems: 'center', borderRadius: radius.lg, paddingVertical: space.xl, paddingHorizontal: space.lg, gap: space.xs },
  result: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, minHeight: 48 },
  newFood: { gap: space.md, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  alert: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md },
});

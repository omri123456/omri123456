import { summarize } from '../domain/carbMath';
import { readingNear } from '../domain/glucoseCurve';
import { icrAt } from '../domain/settingsValidation';
import { fromTzameret, isHighFat, type CatalogFood, type TzameretRow } from '../domain/foodSearch';
import type { ClinicVisit, GlucoseReading, Meal, MealItem, MealTag, PatientSettings, Profile } from '../domain/types';
import { toYmd, addDays } from '../domain/clinicWeek';

/**
 * A believable sample week, so the app can be tried without a week of logging.
 * Foods and carb values are real Tzameret entries; portions use Tzameret's household units.
 * Glucose is SIMULATED (a simple meal-response model with noise) and labelled as sample data in the UI.
 */

export const DEMO_PROFILE: Profile = { role: 'parent', displayName: 'נועם', disclaimerAcceptedAt: '' };

export const DEMO_SETTINGS: PatientSettings = {
  deliveryMethod: 'pens',
  pumpModel: '',
  cgmModel: 'חיישן לדוגמה',
  insulinType: 'אינסולין מהיר',
  icrSchedule: [
    { start: '06:00', icr: 10 },
    { start: '11:00', icr: 12 },
    { start: '17:00', icr: 14 },
  ],
  isf: 45,
  targetBg: 110,
  insulinDurationHours: 4,
  glucoseUnit: 'mg/dL',
  doseStep: 0.5,
  maxDose: 10,
};

/** Eaten minutes ago, so the approval flow can be tried right away. */
const PENDING: Template = {
  title: 'פסטה עם רוטב עגבניות וסלט',
  photo: 'pasta',
  parts: [['56112528', 180, 'כוס'], ['74404038', 60, 'כף'], ['75145018', 100]],
};
const PENDING_MIN = 4;

type Part = [code: string, grams: number, portion?: string];
interface Template {
  title: string;
  photo: string;
  parts: Part[];
  tags?: MealTag[];
  note?: string;
}

const BREAKFASTS: Template[] = [
  { title: 'דייסת שיבולת שועל עם גרנולה', photo: 'porridge', parts: [['56203010', 250, 'כוס'], ['57227000', 30, 'מנה קטנה']] },
  { title: 'כריך גבינה לבנה ומלפפון', photo: 'sandwich', parts: [['51101009', 68, 'פרוסה בינונית'], ['14210099', 80, 'כף'], ['75111030', 82, 'יחידה בינונית']] },
  { title: 'שקשוקה עם פיתה', photo: 'shakshuka', parts: [['32105148', 200, 'מנה בינונית'], ['51140618', 100, 'יחידה'], ['75145018', 100]] },
  { title: 'יוגורט, גרנולה ותפוח', photo: 'granola', parts: [['11411409', 150, 'גביע'], ['57227000', 40], ['63101000', 147, 'יחידה בינונית']] },
  { title: 'קורנפלקס עם חלב', photo: 'cornflakes', parts: [['57134009', 45], ['11111009', 240, 'כוס']] },
];
const LUNCHES: Template[] = [
  { title: 'שניצל עם אורז וסלט', photo: 'schnitzel', parts: [['24126198', 146, 'יחידה בינונית'], ['56204930', 158, 'כוס'], ['75145018', 100]] },
  { title: 'פתיתים עם חזה עוף', photo: 'ptitim', parts: [['56112098', 194, 'כוס'], ['24123148', 101], ['75145018', 100]] },
  { title: 'צלחת חומוס, פיתה ופלאפל', photo: 'hummus', parts: [['41205149', 114, 'כף'], ['51140629', 100, 'יחידה'], ['41209009', 125, 'יחידה']], tags: ['high_fat'] },
  { title: 'ספגטי ברוטב עגבניות', photo: 'spaghetti', parts: [['56112528', 225, 'כוס'], ['74404038', 60, 'כף']] },
  { title: 'קוסקוס עם קציצות', photo: 'couscous', parts: [['56207188', 162, 'כוס'], ['21501418', 160, 'יחידה בינונית']] },
];
const DINNERS: Template[] = [
  { title: 'בורקס גבינה וסלט', photo: 'bourekas', parts: [['58124218', 100, 'יחידה'], ['75145018', 150], ['11411409', 150, 'גביע']], tags: ['high_fat'] },
  { title: 'שני משולשי פיצה', photo: 'pizza', parts: [['58106159', 188, 'משולש']], tags: ['high_fat'] },
  { title: 'מרק עדשים ופרוסת לחם', photo: 'soup', parts: [['41603018', 260, 'מנה בינונית'], ['51101009', 34, 'פרוסה בינונית']] },
  { title: 'סלט גדול עם חומוס ופיתה', photo: 'salad', parts: [['75145018', 200], ['51140618', 50, 'יחידה קטנה'], ['41205119', 60, 'כף']] },
];
const SNACK: Template = { title: 'תפוח', photo: 'apple', parts: [['63101000', 147, 'יחידה בינונית']] };

/** Small deterministic PRNG (mulberry32) so the sample week looks the same each time. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MIN = 60000;
const half = (n: number) => Math.round(n * 2) / 2;

interface Planned {
  at: Date;
  template: Template;
  slot: 'breakfast' | 'lunch' | 'dinner' | 'snack';
}

export interface DemoWeek {
  profile: Profile;
  settings: PatientSettings;
  meals: Meal[];
  readings: GlucoseReading[];
  clinicVisit: ClinicVisit;
}

export function buildDemoWeek(rows: TzameretRow[], now: Date): DemoWeek {
  const rand = rng(20261219);
  const byCode = new Map<string, CatalogFood>();
  for (const r of rows) byCode.set(r[0], fromTzameret(r));

  // 1. Plan meals for the last 7 days, only those already eaten.
  const plan: Planned[] = [];
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let d = 6; d >= 0; d--) {
    const day = addDays(today, -d);
    const at = (h: number, m: number, jitter: number) => new Date(day.getTime() + (h * 60 + m + Math.round((rand() - 0.5) * jitter)) * MIN);
    plan.push({ at: at(7, 25, 40), template: BREAKFASTS[(6 - d) % BREAKFASTS.length], slot: 'breakfast' });
    plan.push({ at: at(13, 10, 50), template: LUNCHES[(6 - d) % LUNCHES.length], slot: 'lunch' });
    if (d % 2 === 1) plan.push({ at: at(16, 40, 30), template: d === 3 ? { ...SNACK, tags: ['exercise'], note: 'אחרי ריצה' } : SNACK, slot: 'snack' });
    plan.push({ at: at(19, 40, 50), template: DINNERS[(6 - d) % DINNERS.length], slot: 'dinner' });
  }
  const eaten = plan.filter((p) => p.at.getTime() <= now.getTime() - 75 * MIN);
  const pending = now.getHours() >= 6 && now.getHours() < 23;
  if (pending) eaten.push({ at: new Date(now.getTime() - PENDING_MIN * MIN), template: PENDING, slot: 'snack' });

  // 2. Build meal items from real foods.
  const meals: Meal[] = eaten.map((p, i) => {
    const items: MealItem[] = p.template.parts.map(([code, grams, portion], j) => {
      const f = byCode.get(code);
      if (!f) throw new Error(`demo food ${code} missing from Tzameret data`);
      const eyeballed = j > 0 || p.slot !== 'breakfast';
      return {
        id: `demo-${i}-${j}`,
        foodId: f.id,
        nameHe: f.nameHe,
        carbsPer100g: f.carbsPer100g,
        grams,
        gramsLow: eyeballed ? Math.round(grams * 0.85) : grams,
        gramsHigh: eyeballed ? Math.round(grams * 1.15) : grams,
        confidence: eyeballed ? 0.8 : 1,
        highFatOrProtein: isHighFat(f),
        editedByUser: false,
        source: 'tzameret',
        portionLabel: portion,
      };
    });
    const s = summarize(items);
    return {
      id: `demo-meal-${i}`,
      photoUri: `demo:${p.template.photo}`,
      title: p.template.title,
      eatenAt: p.at.toISOString(),
      items,
      totalCarbs: s.total,
      carbsLow: s.low,
      carbsHigh: s.high,
      mealInsulin: null,
      correctionInsulin: null,
      bgBefore: null,
      bgAfter2h: null,
      bgAfterAt: null,
      tags: p.template.tags ?? [],
      note: p.template.note ?? '',
    };
  });

  // 3. Simulate CGM every 5 minutes: slow daily drift + a response curve per meal + noise.
  const start = addDays(today, -6).getTime() - 3 * 60 * MIN;
  const responses = eaten.map((p, i) => {
    const fat = (p.template.tags ?? []).includes('high_fat');
    const k = p.slot === 'breakfast' ? 1.5 + rand() * 0.5 : p.slot === 'snack' ? 0.6 : 0.55 + rand() * 0.5;
    return {
      t: p.at.getTime(),
      amp: meals[i].totalCarbs * k * (fat ? 0.75 : 1),
      tp: (fat ? 140 : 60) + rand() * 20, // minutes to peak
      dip: p.template.note ? 55 : rand() < 0.15 ? 15 : 0, // exercise or a slight over-correction later
    };
  });
  const readings: GlucoseReading[] = [];
  let noise = 0;
  for (let t = start; t <= now.getTime(); t += 5 * MIN) {
    const hours = t / (60 * MIN);
    let v = 116 + 12 * Math.sin((2 * Math.PI * (hours - 4)) / 24);
    for (const r of responses) {
      const x = (t - r.t) / MIN / r.tp;
      if (x > 0) v += r.amp * x * Math.exp(1 - x);
      const y = (t - r.t) / MIN / 150 - 0.1;
      if (r.dip && y > 0) v -= r.dip * y * 1.8 * Math.exp(1 - y * 1.8);
    }
    noise = noise * 0.8 + (rand() - 0.5) * 6;
    readings.push({ at: new Date(t).toISOString(), mgdl: Math.round(Math.min(320, Math.max(48, v + noise))), source: 'cgm' });
  }

  // 4. Fill the diary from the curve, with the gaps a real week has.
  meals.forEach((m, i) => {
    const t = new Date(m.eatenAt);
    const before = readingNear(readings, t)?.mgdl ?? null;
    const after = readingNear(readings, new Date(t.getTime() + 120 * MIN))?.mgdl ?? null;
    const icr = icrAt(DEMO_SETTINGS.icrSchedule, t);
    m.bgBefore = before;
    m.bgAfter2h = after;
    m.bgAfterAt = after == null ? null : new Date(t.getTime() + 120 * MIN).toISOString();
    m.mealInsulin = half(m.totalCarbs / icr);
    m.correctionInsulin = before != null && before > 180 ? half((before - DEMO_SETTINGS.targetBg) / DEMO_SETTINGS.isf) : null;
    if (i === 4 || i === 13) {
      m.bgAfter2h = null;
      m.bgAfterAt = null;
    }
    if (i === 9) m.mealInsulin = null;
    m.insulinGivenAt = m.mealInsulin == null ? null : m.eatenAt;
    if (pending && i === meals.length - 1) Object.assign(m, { mealInsulin: null, correctionInsulin: null, insulinGivenAt: null, bgAfter2h: null, bgAfterAt: null });
  });

  return {
    profile: { ...DEMO_PROFILE, disclaimerAcceptedAt: now.toISOString() },
    settings: DEMO_SETTINGS,
    meals: meals.sort((a, b) => b.eatenAt.localeCompare(a.eatenAt)),
    readings,
    clinicVisit: { visitDate: toYmd(addDays(today, 2)), exportedAt: null },
  };
}

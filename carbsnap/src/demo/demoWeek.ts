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
  title: 'ספגטי ברוטב עגבניות',
  photo: 'pasta',
  parts: [['56112528', 180, 'כוס'], ['74404038', 90, 'כף'], ['14010119', 13, 'כף']],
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
  { title: 'דייסת שיבולת שועל עם בננה', photo: 'porridge', parts: [['56203010', 250, 'כוס'], ['63107010', 40], ['42112000', 9]] },
  { title: 'טוסט עם ביצה ועגבניות', photo: 'toast', parts: [['51101009', 68, 'פרוסה בינונית'], ['31105038', 100], ['74101000', 90, 'יחידה קטנה']] },
  { title: 'טוסט עם ביצה ואבוקדו', photo: 'avocado', parts: [['51101009', 68, 'פרוסה בינונית'], ['63105010', 50, 'יחידה קטנה'], ['31103000', 50, 'יחידה']] },
  { title: 'יוגורט, גרנולה ותותים', photo: 'granola', parts: [['11411409', 200, 'גביע'], ['57227000', 40], ['63223020', 60, 'יחידה בינונית']] },
  { title: 'ברנפלקס עם חלב ואוכמניות', photo: 'flakes', parts: [['57208009', 45], ['11111009', 200, 'כוס'], ['63203010', 40]] },
];
const LUNCHES: Template[] = [
  { title: 'שניצל עוף עם פסטה', photo: 'schnitzel', parts: [['24126198', 146, 'יחידה בינונית'], ['56112528', 120, 'כוס'], ['75143079', 30, 'מנה קטנה']] },
  { title: 'פתיתים עם בצל מטוגן', photo: 'ptitim', parts: [['56112098', 194, 'כוס'], ['75415038', 26, 'כף']] },
  { title: 'פלאפל, חומוס וצ׳יפס', photo: 'falafel', parts: [['41209008', 98, 'עיגול/כדור'], ['41205149', 57, 'כף'], ['71402038', 70, 'מנה קטנה'], ['75145018', 100]], tags: ['high_fat'] },
  { title: 'ספגטי ברוטב עגבניות', photo: 'spaghetti', parts: [['56112528', 225, 'כוס'], ['74404038', 60, 'כף']] },
  { title: 'קוסקוס עם עוף', photo: 'couscous', parts: [['56207188', 162, 'כוס'], ['24152210', 80, 'יחידה בינונית']] },
];
const DINNERS: Template[] = [
  { title: 'בורקס תרד וגבינה', photo: 'bourekas', parts: [['58124458', 150, 'יחידה בינונית'], ['11411409', 150, 'גביע']], tags: ['high_fat'] },
  { title: 'שני משולשים ממגש פיצה', photo: 'pizza', parts: [['58106159', 188, 'משולש']], tags: ['high_fat'] },
  { title: 'מרק כתום ושתי פרוסות לחם', photo: 'soup', parts: [['71801168', 260, 'מנה בינונית'], ['51101009', 68, 'פרוסה בינונית']] },
  { title: 'סלט יווני ופיתה', photo: 'greek', parts: [['75146008', 190, 'מנה'], ['51140618', 100, 'יחידה']] },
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

import { formatCarbRange } from './carbMath';
import { formatGlucose } from './units';
import type { GlucoseUnit, Meal, MealTag } from './types';

export const TAG_LABELS_HE: Record<MealTag, string> = {
  exercise: 'פעילות גופנית',
  sick: 'מחלה',
  stress: 'לחץ',
  high_fat: 'ארוחה שומנית',
};

export interface DiaryRow {
  date: string; // DD/MM/YYYY
  time: string; // HH:MM
  food: string;
  carbs: string;
  mealInsulin: string;
  correction: string;
  bgBefore: string;
  bgAfter: string;
  notes: string;
}

const p2 = (n: number) => String(n).padStart(2, '0');

function units(n: number | null): string {
  return n == null ? '' : String(Math.round(n * 100) / 100);
}

export function diaryRows(meals: Meal[], unit: GlucoseUnit): DiaryRow[] {
  return [...meals]
    .sort((a, b) => a.eatenAt.localeCompare(b.eatenAt))
    .map((m) => {
      const d = new Date(m.eatenAt);
      const range = formatCarbRange(m.carbsLow, m.carbsHigh);
      const notes = [...m.tags.map((t) => TAG_LABELS_HE[t]), m.note.trim()].filter(Boolean).join('; ');
      return {
        date: `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}`,
        time: `${p2(d.getHours())}:${p2(d.getMinutes())}`,
        food: m.items.map((i) => `${i.nameHe} ${Math.round(i.grams)} ג׳`).join(', '),
        carbs: range ? `${Math.round(m.totalCarbs)} (${range})` : String(Math.round(m.totalCarbs)),
        mealInsulin: units(m.mealInsulin),
        correction: units(m.correctionInsulin),
        bgBefore: m.bgBefore == null ? '' : formatGlucose(m.bgBefore, unit),
        bgAfter: m.bgAfter2h == null ? '' : formatGlucose(m.bgAfter2h, unit),
        notes,
      };
    });
}

export function diaryHeaders(unit: GlucoseUnit): string[] {
  return [
    'תאריך',
    'שעה',
    'מזון',
    'פחמימות (ג׳)',
    'אינסולין לאוכל (יח׳)',
    'אינסולין לתיקון (יח׳)',
    `סוכר לפני (${unit})`,
    `סוכר כשעתיים אחרי (${unit})`,
    'הערות',
  ];
}

const ROW_KEYS: (keyof DiaryRow)[] = ['date', 'time', 'food', 'carbs', 'mealInsulin', 'correction', 'bgBefore', 'bgAfter', 'notes'];

function csvCell(v: string): string {
  // Neutralise spreadsheet formulas, then quote.
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** CSV with a UTF-8 BOM so Excel opens the Hebrew correctly. */
export function toCsv(meals: Meal[], unit: GlucoseUnit): string {
  const lines = [diaryHeaders(unit).map(csvCell).join(',')];
  for (const r of diaryRows(meals, unit)) lines.push(ROW_KEYS.map((k) => csvCell(r[k])).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface ReportMeta {
  patientName: string;
  visitDate: string; // DD/MM/YYYY
  periodLabel: string;
  settingsSummary: string;
}

/** Printable A4 landscape HTML for the clinic diary (printed to PDF by the browser or expo-print). */
export function toPrintableHtml(meals: Meal[], unit: GlucoseUnit, meta: ReportMeta): string {
  const rows = diaryRows(meals, unit)
    .map((r) => `<tr>${ROW_KEYS.map((k) => `<td>${esc(r[k])}</td>`).join('')}</tr>`)
    .join('');
  const head = diaryHeaders(unit).map((h) => `<th>${esc(h)}</th>`).join('');
  return `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>יומן ארוחות לביקורת</title>
<style>
@page{size:A4 landscape;margin:12mm}
body{font-family:-apple-system,"SF Hebrew","Segoe UI",Arial,sans-serif;color:#1D1D1F;margin:0}
h1{font-size:20px;margin:0 0 4px}
p{margin:0 0 2px;font-size:12px;color:#444}
table{width:100%;border-collapse:collapse;margin-top:12px;font-size:11px;font-variant-numeric:tabular-nums}
th,td{border:1px solid #999;padding:4px 6px;text-align:right;vertical-align:top}
th{background:#EDEDF0}
tr{break-inside:avoid}
.foot{margin-top:10px;font-size:10px;color:#666}
</style></head><body>
<h1>יומן ארוחות לביקורת</h1>
<p>${esc(meta.patientName)} · ביקורת ב-${esc(meta.visitDate)} · ${esc(meta.periodLabel)}</p>
<p>${esc(meta.settingsSummary)}</p>
<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
<p class="foot">ערכי הפחמימות הם הערכה עם טווח. הופק מ-CarbSnap, שאינו מכשיר רפואי.</p>
</body></html>`;
}

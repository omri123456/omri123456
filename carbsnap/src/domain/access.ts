import type { Meal } from './types';
import { givenUnits } from './dose';

/** The kinds of access and what each holds. The database decides (0003_family_access.sql); a test keeps the two lists the same. */
export type Permission =
  | 'journal.view' | 'glucose.view' | 'meals.add' | 'meals.edit_all' | 'care.approve' | 'care.log_given'
  | 'settings.view' | 'settings.edit' | 'access.manage' | 'report.export' | 'alerts.receive';
export type Preset = 'parent' | 'caregiver' | 'viewer' | 'child' | 'teen' | 'self';

const ALL: Permission[] = ['journal.view', 'glucose.view', 'meals.add', 'meals.edit_all', 'care.approve', 'care.log_given', 'settings.view', 'settings.edit', 'access.manage', 'report.export', 'alerts.receive'];
export const PRESET_PERMISSIONS: Record<Preset, Permission[]> = {
  parent: ALL,
  self: ALL,
  caregiver: ['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'alerts.receive'],
  viewer: ['journal.view'],
  child: ['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'alerts.receive'],
  teen: ['journal.view', 'glucose.view', 'meals.add', 'care.log_given', 'settings.view', 'report.export', 'alerts.receive'],
};
/** Can be given one by one, to a caregiver or a viewer. The rest stay with parents and with an adult patient. */
export const CHOOSABLE: Permission[] = ['glucose.view', 'meals.add', 'care.log_given', 'meals.edit_all', 'care.approve', 'settings.view', 'report.export'];

/** What a right can't work without. */
const NEEDS: Partial<Record<Permission, Permission[]>> = {
  'care.approve': ['care.log_given', 'meals.edit_all'],
  'meals.edit_all': ['meals.add'],
  'meals.add': ['glucose.view'],
  'care.log_given': ['glucose.view'],
  'report.export': ['glucose.view'],
};
export function withNeeded(xs: Permission[]): Permission[] {
  const out = new Set<Permission>(['journal.view']);
  const add = (p: Permission) => { out.add(p); (NEEDS[p] ?? []).forEach(add); };
  xs.forEach(add);
  return ALL.filter((p) => out.has(p));
}
/**
 * `chosen` holds only what the person picked; withNeeded(chosen) is what is really given. So a right that came along
 * with another goes away with it, and turning a right off also turns off whatever needs it.
 */
export function togglePermission(chosen: Permission[], p: Permission): Permission[] {
  return withNeeded(chosen).includes(p) ? chosen.filter((x) => !withNeeded([x]).includes(p) || x === 'journal.view') : [...chosen, p];
}

export const isPatientPhone = (p: Preset) => p === 'child' || p === 'teen';

/** Same rule as private.can_edit_meal: everything, or a meal without insulin that is one's own (on the child's phones, any). */
export function canEditMeal(who: { userId: string; preset: Preset; permissions: Permission[] } | null, m: Meal): boolean {
  if (!who || who.permissions.includes('meals.edit_all')) return true;
  return who.permissions.includes('meals.add') && givenUnits(m) == null && (isPatientPhone(who.preset) || m.createdBy === who.userId);
}
export function canDeleteMeal(who: { userId: string; permissions: Permission[] } | null, m: Meal): boolean {
  if (!who || who.permissions.includes('meals.edit_all')) return true;
  return who.permissions.includes('meals.add') && givenUnits(m) == null && m.createdBy === who.userId;
}

export const PERMISSION_HE: Record<Permission, string> = {
  'journal.view': 'צפייה בארוחות ובפחמימות',
  'glucose.view': 'צפייה בסוכר ובאינסולין',
  'meals.add': 'הוספת ארוחות',
  'meals.edit_all': 'תיקון ומחיקה של כל ארוחה',
  'care.approve': 'אישור כמות אינסולין',
  'care.log_given': 'סימון שהאינסולין הוזרק',
  'settings.view': 'צפייה בהגדרות הרפואיות',
  'settings.edit': 'שינוי ההגדרות הרפואיות',
  'access.manage': 'החלטה מי רואה את היומן',
  'report.export': 'הורדת דוח',
  'alerts.receive': 'קבלת התראות',
};
export const presetHe = (p: Preset, kind: 'child' | 'adult' = 'child') =>
  ({ parent: kind === 'adult' ? 'גישה מלאה' : 'הורה', caregiver: 'מטפל/ת', viewer: 'צפייה בלבד', child: 'טלפון של ילד/ה', teen: 'טלפון של נער/ה', self: 'היומן שלי' })[p];

/** One line about what a person can do. */
export function accessSummary(preset: Preset, permissions: Permission[]): string {
  const has = (p: Permission) => permissions.includes(p);
  if (preset === 'parent' || preset === 'self') return 'גישה מלאה, כולל אישור כמויות והגדרות';
  if (isPatientPhone(preset)) return preset === 'teen' ? 'צילום, סימון שהוזרק, צפייה בהגדרות' : 'צילום וסימון שהוזרק';
  if (has('care.approve')) return 'צפייה, הוספת ארוחות ואישור כמויות';
  if (has('meals.add')) return `צפייה${has('meals.edit_all') ? ', הוספה, תיקון ומחיקה של' : ' והוספת'} ארוחות${has('care.log_given') ? ', סימון שהוזרק' : ''}`;
  if (has('glucose.view')) return `צפייה בארוחות, בסוכר ובאינסולין${has('care.log_given') ? ', סימון שהוזרק' : ''}`;
  return 'צפייה בארוחות ובפחמימות בלבד';
}

import { readFileSync } from 'fs';
import { join } from 'path';
import type { AuditRow, Member } from '../src/cloud/rows';
import { accessSummary, canDeleteMeal, canEditMeal, CHOOSABLE, PRESET_PERMISSIONS, togglePermission, withNeeded, type Permission, type Preset } from '../src/domain/access';
import type { Meal } from '../src/domain/types';
import { eventText, personName } from '../src/features/family/names';
import { changeLine, loggedBy } from '../src/features/loop/loopText';

jest.mock('../src/cloud/client', () => ({ cloud: null }));
const sql = readFileSync(join(__dirname, '../supabase/migrations/0003_family_access.sql'), 'utf8');
const list = (s: string) => [...s.matchAll(/'([a-z_]+\.[a-z_]+)'/g)].map((m) => m[1]).sort();

it('holds the same rights in the app and in the database', () => {
  for (const [preset, permissions] of Object.entries(PRESET_PERMISSIONS)) {
    const line = new RegExp(`when '${preset}' then array\\[([^\\]]+)\\]`).exec(sql)![1];
    expect([preset, list(line)]).toEqual([preset, [...permissions].sort()]);
  }
  // Medical settings and managing access are not on offer, in either place.
  const ceiling = list(/if not r <@ array\[([^\]]+)\]/.exec(sql)![1]);
  expect([...CHOOSABLE, 'journal.view', 'alerts.receive'].sort()).toEqual(ceiling);
  expect(ceiling).not.toContain('settings.edit');
  expect(ceiling).not.toContain('access.manage');
});

it('turns rights on with what they need, and off with what needs them', () => {
  expect(withNeeded(['care.approve'])).toEqual(['journal.view', 'glucose.view', 'meals.add', 'meals.edit_all', 'care.approve', 'care.log_given']);
  const after = (chosen: Permission[], ...ps: Permission[]) => withNeeded(ps.reduce(togglePermission, chosen));
  expect(after([], 'meals.add')).toEqual(['journal.view', 'glucose.view', 'meals.add']);
  expect(after(['care.approve', 'settings.view'], 'glucose.view')).toEqual(['journal.view', 'settings.view']);
  // On and off again leaves nothing behind, and something implied can be refused.
  expect(after(PRESET_PERMISSIONS.caregiver, 'care.approve', 'care.approve')).toEqual(PRESET_PERMISSIONS.caregiver);
  expect(after(['meals.add'], 'care.approve', 'care.log_given')).toEqual(['journal.view', 'glucose.view', 'meals.add']);
});

const meal = (p: Partial<Meal> = {}) => ({ id: 'm', mealInsulin: null, correctionInsulin: null, createdBy: 'gran', ...p }) as Meal;
const who = (preset: Preset, userId = 'me', permissions: Permission[] = PRESET_PERMISSIONS[preset]) => ({ preset, userId, permissions });

it('lets a caregiver correct only their own meal, and nobody but a parent after insulin', () => {
  expect(canEditMeal(null, meal({ mealInsulin: 3 }))).toBe(true); // a diary only on this device
  expect(canEditMeal(who('parent'), meal({ mealInsulin: 3 }))).toBe(true);
  expect(canEditMeal(who('caregiver', 'gran'), meal())).toBe(true);
  expect(canEditMeal(who('caregiver', 'gran'), meal({ mealInsulin: 3 }))).toBe(false);
  expect(canEditMeal(who('caregiver'), meal())).toBe(false);
  expect(canEditMeal(who('viewer', 'gran'), meal())).toBe(false);
  expect(canEditMeal(who('child'), meal())).toBe(true);
  expect(canDeleteMeal(who('child'), meal())).toBe(false);
  expect(canDeleteMeal(who('child', 'gran'), meal())).toBe(true);
});

const member = (user_id: string, preset: Preset, label = ''): Member => ({ grant_id: user_id, user_id, preset, label, permissions: PRESET_PERMISSIONS[preset], joined_at: '', until: null, seen_at: null });
const members = [member('mom', 'parent'), member('gran', 'caregiver', 'סבתא'), member('kid', 'child')];
const child = { name: 'נועם', kind: 'child' as const };

it('names people by what they were called, and the child by name', () => {
  expect(members.map((m) => personName(m, child))).toEqual(['הורה', 'סבתא', 'הטלפון של נועם']);
  expect(loggedBy(meal({ insulinLoggedBy: 'gran' }), members, 'mom', 'נועם')).toBe('נרשם מהטלפון של סבתא');
  expect(loggedBy(meal({ insulinLoggedBy: 'someone else' }), members, 'mom', 'נועם')).toBeNull();
  const low = { what: 'before' as const, value: 60, at: '2026-12-20T10:00:00Z', changedAt: '2026-12-20T10:00:00Z', byAdult: false };
  expect(changeLine({ ...low, by: 'gran' }, 'mg/dL', 'נועם', members, 'mom')).toMatch(/מהטלפון של סבתא\.$/); // not blamed on the child
  expect(changeLine(low, 'mg/dL', 'נועם')).toMatch(/מהצד של נועם\.$/);
});

it('says what a person can do, and never hides that they approve insulin', () => {
  expect(accessSummary('caregiver', withNeeded(['care.approve']))).toContain('אישור כמויות');
  expect(accessSummary('caregiver', PRESET_PERMISSIONS.caregiver)).not.toContain('אישור');
  expect(accessSummary('caregiver', withNeeded(['meals.edit_all']))).toContain('תיקון ומחיקה');
  expect(accessSummary('viewer', ['journal.view'])).toContain('בלבד');
});

it('tells the history in words, also about someone who left', () => {
  const e = (id: number, action: string, p: Partial<AuditRow> = {}): AuditRow => ({ id, action, actor: 'mom', target: null, before: null, after: null, at: '2026-12-20T10:00:00Z', ...p });
  const joined = e(1, 'access.joined', { actor: 'sitter', target: 'sitter', after: { preset: 'caregiver', label: 'דנה', permissions: PRESET_PERMISSIONS.caregiver, until: null } });
  const ended = e(2, 'access.ended', { target: 'sitter', before: joined.after });
  const all = [ended, joined];
  expect(eventText(joined, all, members, child, 'mg/dL')).toEqual({ title: 'נפתחה גישה: דנה', text: expect.stringContaining('סימון שהוזרק') });
  expect(eventText(ended, all, members, child, 'mg/dL')).toEqual({ title: 'הגישה הסתיימה: דנה', text: expect.stringContaining('על ידי הורה') });
  expect(eventText(e(3, 'settings.changed', { before: { maxDose: 10, isf: 50 }, after: { maxDose: 8, isf: 60 } }), all, members, child, 'mmol/L').text).toMatch(/המינון המרבי: מ-10 ל-8\. רגישות לאינסולין: מ-2\.8 ל-3\.3/);
});

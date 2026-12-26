/** Shared domain types. All glucose values are stored in mg/dL; conversion happens only for display. */

export type GlucoseUnit = 'mg/dL' | 'mmol/L';
export type Role = 'kid' | 'teen' | 'adult' | 'parent';
export type DeliveryMethod = 'pump' | 'pens';

/** One row of the insulin-to-carb ratio schedule: from `start` (HH:MM) until the next row's start. */
export interface IcrScheduleEntry {
  start: string;
  icr: number; // grams of carbs covered by 1 unit
}

export interface PatientSettings {
  deliveryMethod: DeliveryMethod;
  pumpModel: string;
  cgmModel: string;
  insulinType: string;
  icrSchedule: IcrScheduleEntry[];
  isf: number; // mg/dL lowered by 1 unit
  targetBg: number; // mg/dL
  insulinDurationHours: number;
  glucoseUnit: GlucoseUnit;
  /** Smallest dose the pen or pump can deliver, in units. */
  doseStep?: number;
  /** Largest single dose the parent allows. Without it no calculation is shown. */
  maxDose?: number;
}

/** A dose an adult approved for one meal. Valid only while the meal's carbs stay the same. */
export interface ApprovedDose {
  units: number;
  approvedAt: string; // ISO
  carbs: number; // total carbs of the meal when it was approved
  /** What the calculation showed, null when the adult typed a dose without one. */
  calculated: number | null;
}

export interface Profile {
  role: Role;
  displayName: string;
  disclaimerAcceptedAt: string;
  /** Glucose is optional; undefined means shown when there are readings. Low alerts always show. */
  showGlucose?: boolean;
}

export type FoodSource = 'label' | 'user' | 'tzameret' | 'usda';

export interface Food {
  id: string;
  nameHe: string;
  nameEn?: string;
  carbsPer100g: number;
  source: FoodSource;
  fat?: number | null;
  portions?: { label: string; grams: number }[];
}

export interface MealItem {
  id: string;
  foodId: string;
  nameHe: string;
  /** What it was called in the photo or the message. Shown only next to `nameHe`, so a wrong match stays visible. */
  seenAs?: string;
  carbsPer100g: number;
  grams: number;
  gramsLow: number;
  gramsHigh: number;
  /** 0..1. Items the user weighed or typed in are 1. */
  confidence: number;
  highFatOrProtein: boolean;
  editedByUser: boolean;
  /** Where the carb value came from, shown to the user. */
  source?: FoodSource;
  /** Chosen household portion, e.g. "כוס" (grams may be a multiple of it). */
  portionLabel?: string;
}

export type MealTag = 'exercise' | 'sick' | 'stress' | 'high_fat';

/** A value that used to be on a meal: units of insulin, or glucose in mg/dL before or after it. */
export interface MealChange {
  what: 'insulin' | 'before' | 'after';
  value: number;
  /** When it was injected or measured. */
  at: string;
  changedAt: string;
  /** Someone who may approve amounts. A low replaced by anyone else stands until it is measured again. */
  byAdult: boolean;
  /** In a shared diary: whose phone replaced it. */
  by?: string | null;
  /** A low that an adult saw and then measured again. */
  settled?: boolean;
}

export interface Meal {
  id: string;
  /** A data: URI, a file URI, or `demo:<key>` for the bundled sample photos. */
  photoUri?: string;
  /** Short dish name ("שניצל עם אורז"); falls back to the item names. */
  title?: string;
  eatenAt: string; // ISO
  items: MealItem[];
  totalCarbs: number;
  carbsLow: number;
  carbsHigh: number;
  mealInsulin: number | null;
  correctionInsulin: number | null;
  bgBefore: number | null; // mg/dL
  bgAfter2h: number | null; // mg/dL
  bgAfterAt: string | null;
  dose?: ApprovedDose | null;
  insulinGivenAt?: string | null;
  /** In a shared diary: who added the meal. */
  createdBy?: string | null;
  /** In a shared diary: the member whose phone logged the insulin. */
  insulinLoggedBy?: string | null;
  /** Insulin and glucose values that were later replaced or erased, oldest first. */
  changes?: MealChange[];
  tags: MealTag[];
  note: string;
}

export interface SavedMeal {
  id: string;
  name: string;
  items: MealItem[];
}

/** One glucose value. `cgm` readings arrive every ~5 minutes (sensor or Nightscout later); `manual` from a meter. */
export interface GlucoseReading {
  at: string; // ISO
  mgdl: number;
  source: 'cgm' | 'manual';
}

export interface ClinicVisit {
  visitDate: string; // YYYY-MM-DD
  exportedAt: string | null;
}

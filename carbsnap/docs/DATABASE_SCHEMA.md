# Database schema

Status: **proposal. No migration has been written or applied.** The current schema is `supabase/migrations/0001_family.sql`.

## 1. Today

`patients` (the diary) → `members`, `consents`, `patient_settings`, `meals` → `meal_photos`, `dose_approvals`, `insulin_logs`; `saved_items`; private `invites` and `join_attempts`. Every table has row level security. Approvals and insulin change only through checked functions.

What is good: isolation per diary, one live approval per meal, hashed invitation codes. What is missing: families, granular rights, history, consent per person, glucose readings, sources in relational form.

## 2. Approach

1. **Add, do not replace.** `patients` becomes the care profile inside a family. The current app keeps working after each migration.
2. **A family gives no access by itself.** Access is always to a specific child's profile, so a caregiver of one child cannot see a sibling.
3. **Records of care are never overwritten.** A correction is a new row that points to the old one.
4. **Every value has a time and a source.**

## 3. Entities

```
families ─┬─ family_members ── auth.users
          └─ patients ─┬─ access_grants ── access_permissions
                       ├─ consents
                       ├─ patient_settings
                       ├─ meals ─┬─ meal_items ── foods ── nutrition_sources
                       │         ├─ recognition_results ── meal_corrections
                       │         ├─ meal_photos (path in storage)
                       │         ├─ dose_approvals
                       │         └─ insulin_logs (history)
                       ├─ glucose_readings ── device_connections
                       ├─ activities, care_events
                       ├─ achievements_earned ── achievements
                       └─ audit_events
notification_events ─ notifications ─ notification_deliveries
notification_preferences, push_subscriptions
```

| Requested entity | Table | Phase |
|---|---|---|
| Users | `auth.users` (Supabase) | exists |
| Families, family members | `families`, `family_members` | 1 |
| Child profiles | `patients` + `family_id`, `kind`, `experience` | 1 |
| Caregivers, roles, permissions | `access_grants`, `access_permissions` | 1 |
| Consent records | `consents`, extended | 1 |
| Audit events | `audit_events` | 1 |
| Meals, food items | `meals`, `meal_items` | 2 |
| Nutrition sources | `nutrition_sources`, `foods` | 2 |
| Recognition results, corrections | `recognition_results`, `meal_corrections` | 2 |
| Notifications | five tables above | 3 |
| Achievements | `achievements`, `achievements_earned` | 4 |
| Glucose readings | `glucose_readings` | 5 (typed values may move earlier) |
| Activity records, care events | `activities`, `care_events` | 5 |
| Device integrations | `device_connections` | 5 |

## 4. Phase 1 in detail

```sql
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null default '' check (char_length(name) <= 60),
  created_by uuid references auth.users on delete set null,
  created_at timestamptz not null default now()
);
create table public.family_members (
  family_id uuid not null references public.families on delete cascade,
  user_id   uuid not null references auth.users on delete cascade,
  manages   boolean not null default false,      -- may add profiles and invite
  label     text not null default '',
  joined_at timestamptz not null default now(),
  primary key (family_id, user_id)
);
alter table public.patients
  add column family_id  uuid references public.families on delete cascade,
  add column kind       text not null default 'child' check (kind in ('child', 'adult')),
  add column experience text not null default 'child' check (experience in ('child', 'teen', 'adult'));

-- One row per person per profile. Ended, never deleted.
create table public.access_grants (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients on delete cascade,
  user_id    uuid not null references auth.users on delete cascade,
  preset     text not null check (preset in ('parent', 'caregiver', 'viewer', 'child', 'teen', 'self')),
  granted_by uuid references auth.users on delete set null,
  starts_at  timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid references auth.users on delete set null
);
create unique index one_live_grant on public.access_grants (patient_id, user_id) where revoked_at is null;
create table public.permissions (key text primary key);   -- the fixed list below
create table public.access_permissions (
  grant_id   uuid not null references public.access_grants on delete cascade,
  permission text not null references public.permissions (key),
  primary key (grant_id, permission)
);

-- Written only by triggers and functions. No update or delete for anyone in the app.
create table public.audit_events (
  id bigint generated always as identity primary key,
  patient_id uuid, family_id uuid, actor uuid,
  action text not null, target text not null,
  before jsonb, after jsonb,
  at timestamptz not null default now()
);
create index audit_by_patient on public.audit_events (patient_id, at desc);
```

One function, `private.can(patient, permission)`, replaces `is_adult` in every rule. It is true only for a live grant that has started, has not expired and holds that permission.

### Permissions

| Permission | Parent | Caregiver (default) | Viewer | Teen | Child | Adult, own |
|---|---|---|---|---|---|---|
| `journal.view` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `glucose.view` | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| `meals.add` | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| `meals.edit_all` | ✓ | – | – | own | own | ✓ |
| `care.approve` | ✓ | – | – | – | – | ✓ |
| `care.log_given` (an approved amount) | ✓ | ✓ | – | ✓ | ✓ | ✓ |
| `settings.view`, `settings.edit` | ✓ | – | – | view | – | ✓ |
| `access.manage` | ✓ | – | – | – | – | ✓ |
| `report.export` | ✓ | – | – | ✓ | – | ✓ |
| `alerts.receive` | ✓ | ✓ | – | ✓ | ✓ | ✓ |

These are defaults that a parent can narrow or extend for a caregiver. `care.approve` for a caregiver needs an explicit choice and its own confirmation. Nobody can grant a right they do not hold.

### Moving existing data

One family per current owner; each `patients` row joins it; each `members` row becomes a grant with the matching preset (`guardian` → parent, `self` → self, `child` → child). `members` stays as a view until the app stops reading it. The migration runs first on a copy, with counts compared before and after.

### Consent

`consents` gains the person, the document version, the language, a scope (`storage`, `photo_analysis`, `sharing`, `glucose_import`) and `withdrawn_at`. Every adult who joins gives their own. A guardian's consent covers the child's phone and records that it does.

## 5. Phase 1 fixes to care records

**Done** in `supabase/migrations/0002_history.sql`, in a simpler form than first planned: one append-only table for every replaced value, and not a version chain inside each table.

- `meal_changes` keeps every insulin or glucose value that was replaced or erased: the value, when it was given or measured, when it changed, by whom, and whether that was an adult. Triggers write it; nobody in the app can. (F4)
- A meal with insulin, an approval or a low is hidden (`deleted_at`) and its photo is deleted. A meal without any of these is really deleted. Permanent removal of the rest happens when the profile or account is deleted. (F4)
- A low that a child's phone replaced, erased or deleted stands for 15 minutes from the change, or until an adult who saw it types a new measurement (`settled_at`). (F2)
- `approve_dose` checks the whole profile for a typed low from the last 15 minutes, not only this meal. The rule is the same as on the phone (`currentLow`). (F3)
- Only the person who opened the diary removes another adult. (F5)

## 6. Phase 2 and later, main columns

| Table | Columns that matter |
|---|---|
| `nutrition_sources` | `id`, `name`, `region`, `version`, `license`, `attribution` |
| `foods` | `source_id`, `external_id`, names per language, `barcode`, `carbs_per_100g`, `portions`. Unique (`source_id`, `external_id`) |
| `meal_items` | `meal_id`, `food_id`, `carbs_per_100g` as it was that day, `grams`, `grams_low`, `grams_high`, `confidence`, `origin` (photo, text, barcode, manual) |
| `recognition_results` | `provider`, `model`, `prompt_version`, `result`, `ms`. Never the photo |
| `meal_corrections` | `item_id`, `field`, `before`, `after`, `how` (tap, text, voice), `by`, `at` |
| `glucose_readings` | `measured_at`, `received_at`, `mgdl`, `origin` (meter, sensor), `connection_id`, `entered_by`. Unique (`patient_id`, `connection_id`, `measured_at`) |
| `device_connections` | `provider`, `status`, `last_success_at`, `last_error`, reference to a token kept in the vault, never the token |
| `notifications` | `recipient`, `kind`, `patient_id`, `created_at`, `read_at` |
| `notification_deliveries` | `channel`, `status`, `attempts`, `sent_at`, `error` |
| `achievements` | `kind` limited to `learning`, `habit`, `exploration`. The constraint has no value for glucose or insulin |

## 7. Rules for every new table

Row level security on, no default grants, foreign keys with a stated delete rule, an index for each access path, `created_at`, size limits on text and JSON, and a database test that a stranger, a sibling's caregiver and an expired grant see nothing.

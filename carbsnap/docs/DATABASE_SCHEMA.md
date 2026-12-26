# Database schema

Status: phases 0.5 and 1 are written and tested (`supabase/migrations/0001` to `0003`). Section 6 onward is a proposal. No hosted database exists yet.

## 1. Before phase 1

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
| Child profiles | `patients` + `family_id`, `kind` | 1 |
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

**Done** in `supabase/migrations/0003_family_access.sql`. The file is the reference; this section says what is in it.

- `families`, `family_members (manages)`: who belongs together. Being in a family opens no diary.
- `patients.family_id`, `patients.kind` (`child`, `adult`).
- `access_grants`: one row per person per diary, with preset, name, start, end date, last activity, and who ended it. Ended, never deleted. One live grant per person and diary.
- `access_permissions`: the rights of a grant, from the fixed list in `permissions`.
- `audit_events`: written only by triggers and functions. No update or delete for anyone in the app.
- `private.can(patient, permission)` replaces `is_adult` in every rule. It is true only for a live grant that has started, has not expired and holds that permission.

Different from the proposal: no `experience` column, because the preset of the phone (`child`, `teen`) already says it; `members` was removed and not kept as a view, because no server runs an older app.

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

A caregiver or viewer can never get `settings.edit` or `access.manage`. A right brings the ones it needs with it (approving needs seeing glucose, for example). The lists are held in the database and in `src/domain/access.ts`, and a test compares them. `alerts.receive` is stored but not shown as a choice until there are notifications (phase 3).

### Moving existing data

One family per current owner; each `patients` row joins it; each `members` row became a grant (`guardian` → parent, `self` → self, `child` → child). The migration stops if a single person would be left out. `supabase/tests/move_before.sql` and `move_after.sql` check it on old data, also in CI.

### Consent

`consents` holds the person, the document version, the language, a scope (`storage`, `photo_analysis`) and `withdrawn_at`. Every adult who joins gives their own, after seeing what the code opens. A guardian's consent covers the child's phone and the record says so. Photo recognition has its own consent and can be switched off alone. That switch is enforced by the app: the recognition server knows who is signed in, not which diary the photo is for.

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

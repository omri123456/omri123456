# Existing system audit

Date: 2026-12-26. Scope: `carbsnap/` (the rest of the repository, `marketlab/` and `trader/`, is an unrelated project and was not touched).
Method: every source file read; all tests run; the database rules exercised on a local PostgreSQL + GoTrue + PostgREST; the server probed with malformed requests. **No application code was changed.**

## 1. Technology in use

| Layer | What is there | Notes |
|---|---|---|
| App | Expo 58, expo-router, React 19, React Native 0.88, react-native-web, TypeScript 6 | One code base for web, iOS and Android. Only the web build has ever been run. |
| Styling | Own design tokens (`src/ui/tokens.ts`) and components, react-native-svg, RN `Animated` | No Tailwind or component library |
| Backend | PostgreSQL through Supabase: row level security plus checked SQL functions (`supabase/migrations/0001_family.sql`) | Not connected to a hosted project yet |
| AI server | Node, 2 files (`server/`), Claude through the official SDK | Holds the API key. Not deployed. |
| Second AI route | The same recognition running inside a private claude.ai page (`claudePage.ts`) | For trials only |
| Nutrition data | 4,504 foods from the Israeli Ministry of Health "Tzameret" database, bundled with the app | 4,192 have household portions, 4,503 have an English name |
| Tests | 190 unit (17 suites), 9 server, 9 database | All pass; type check is clean |

About 7,900 lines of TypeScript in `src/`, of which 1,537 are pure domain logic.

## 2. Functionality map

| Area | Works today | Where |
|---|---|---|
| Photo recognition | Several foods per plate, grams with a low/high range and a confidence per food, one follow-up question | `domain/recognition.ts`, `server/recognize.mjs` |
| Carbs | Computed only from the database by food id. A food that is not found stays "unmatched" and must be resolved before saving | `domain/carbMath.ts`, `features/recognize` |
| Corrections | Manual, and in plain language ("the schnitzel was 150 g") | `domain/talk.ts`, `features/talk` |
| Voice | Dictation where the browser offers it. Never tested with a real microphone | `useDictation.ts` |
| Saved foods and meals | Yes, for adults | `store.tsx`, `saved_items` |
| Family | Email code sign-in for adults; a child's phone joins with a one-time code and no email; several adults per diary; removal | `app/family.tsx`, `account.tsx`, `join.tsx` |
| Meal loop | Child photographs → adult enters and approves an amount → child marks it given → glucose afterwards | `domain/dose.ts`, `mealLoop.ts` |
| Safety stops | Low glucose blocks approval; an approval expires after an hour or when the carbs change; maximum single amount; offline phones hide a stale approval | same, and SQL functions |
| Diary | Week view, patterns, clinic week with completeness, PDF and CSV report | `domain/clinic*.ts`, `patterns.ts` |
| Offline | Changes queue in an outbox and are sent in order | `store.tsx` |
| Glucose | Typed values on meals. A curve exists only for the sample week | `glucoseCurve.ts` |
| Dose calculator | Exists behind a build flag, **off** in the public build | `domain/bolus/`, `EXPO_PUBLIC_DOSE_CALCULATION` |
| Experience | Parent, child and adult screens, light and dark, reduced motion, sky by time of day, desktop layout | `src/ui`, `features/home` |

## 3. Must be preserved

1. Carb values never come from the model, only from an identified source.
2. Ranges and confidence on every estimate; unmatched foods block saving.
3. Authorization enforced by the database, not by the screen.
4. Every safety stop listed above, and the tests that hold them.
5. A child joins without an email or a name.
6. The app is useful on one device with no account.
7. The offline outbox, the clinic report, and the ring/sky visual identity.

## 4. Findings

Severity: **P0** before anyone outside the team uses it, **P1** during phases 1–3, **P2** later. "Confirmed" means it was reproduced, not only read.

**Fixed on 2026-12-26 (phase 0.5):** F1, F2, F3, F4, F5, F10, F15 (except the missing dish), F18, and the CI part of F21. The table describes what was found, before the fixes. How each fix works: `0002_history.sql`, `server/index.mjs`, `src/domain/history.ts`.

**Fixed on 2026-12-26 (phase 1):** F7, F8 (the history says that a phone left), F9, F12, F13. See `0003_family_access.sql`, `src/domain/access.ts`.

| # | Sev | Finding | Evidence |
|---|---|---|---|
| F1 | P0 | One malformed request stops the AI server: `Origin: null`, or a request for `//` | Confirmed. `new URL()` throws outside the `try` in `server/index.mjs` |
| F2 | P0 | A child's phone can change a recorded low (60) to 120, after which approval is allowed. Nothing shows that the value was changed | Confirmed on the local database |
| F3 | P0 | The server checks low glucose only on the meal being approved. A low of 55 on another meal minutes earlier does not stop it (the phone does check) | Confirmed. Listed in the README as known |
| F4 | P0 | Insulin records are overwritten in place, and deleting a meal deletes its approvals and insulin records. There is no history | Confirmed: 5 units became 3 with no trace; a deleted meal left 0 rows |
| F5 | P0 | Any invited adult can remove another adult. The screen allows this only to the owner, the database allows it to all | Confirmed |
| F6 | P0 | Recognition has never been measured on real, weighed plates | No data exists |
| F7 | P1 | Consent is recorded only for the person who opened the diary, not for a second parent or for the child's phone, and cannot be withdrawn separately | Confirmed: 1 consent record for 4 people |
| F8 | P1 | A child's phone can disconnect itself without the parents being told | Confirmed |
| F9 | P1 | The child's phone receives all medical settings (ratios, correction factor), which its screens do not need | Confirmed |
| F10 | P1 | A celebration plays when a child marks insulin as given, and one when a meal's loop closes with a glucose value. This breaks the new rule against rewarding insulin or glucose | `ChildDose.tsx:32`, `LoopSteps.tsx:36` |
| F11 | P1 | The recognition limit is 120 per hour **for all users together**, kept in memory | `server/index.mjs`. Fine for a trial, not for a launch |
| F12 | P1 | One diary per account on screen; the database allows eight | `myDiary()` takes the first only |
| F13 | P1 | No caregiver role, no granular permissions, no teen role (a "teen" type exists but nothing uses it) | `members.role` is guardian, self or child |
| F14 | P1 | No notifications of any kind | |
| F15 | P1 | Food search ranking: "חומוס" offers dry chickpeas first (43 g/100 g), "שניצל" offers spinach schnitzel. "סביח" is missing | Confirmed by running the search |
| F16 | P1 | Text is written inside the code: about 650 lines contain Hebrew. The layout is fixed to right-to-left | Counted |
| F17 | P1 | Photos are stored as text inside the database, up to 600 KB each | `meal_photos.data` |
| F18 | P1 | No security headers on the site (CSP, HSTS, frame protection) | Confirmed |
| F19 | P1 | On the web, the diary is kept unencrypted in the browser's storage | `AsyncStorage` |
| F20 | P1 | Glucose readings have no table; they exist only in the sample data | |
| F21 | P1 | No automatic checks on push (CI), no error monitoring, no end-to-end test in the repository | |
| F22 | P2 | 28 advisories in the app's dependencies (22 moderate, 6 high), in test and SVG tooling. The test preset is listed as a runtime dependency. The server has none | `npm audit` |
| F23 | P2 | Sync downloads the whole diary (up to 500 meals) after every change | `fetchSnapshot` |
| F24 | P2 | Not installable: no web manifest | `public/` |
| F25 | P2 | The first script load is about 450 KB compressed, and the food database is 1.5 MB more when it is needed | Measured (main and shared scripts) |

F1–F5 affect nobody today: neither the server nor the database is deployed.

## 5. What has never been tested

Recognition with real food photos, speech with a microphone, a hosted Supabase project, live updates, and an iOS or Android build. These are gaps in knowledge, not known faults.

## 6. Naming risk

[An app called "Carbsnap: AI Nutrition Coach"](https://apps.apple.com/app/id6739475682), which counts carbs from photos and is aimed at diabetes too, is already in the App Store. The name should change before anything is made public. It appears in the logo, page titles, app id, films and ads.

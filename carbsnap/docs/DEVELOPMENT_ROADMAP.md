# Development roadmap

Status: **proposal, waiting for approval.** Phases run in order. Sizes compare tasks (S, M, L), they are not time estimates. Every phase ends with the app running, the documents updated and a short report.

**Definition of done, every phase:** types and all tests pass; new tables pass the isolation test; Hebrew and English render (from phase 1); a security review is written; nothing from `EXISTING_SYSTEM_AUDIT.md` section 3 is lost.

## Order of priority

1. Repair what is unsafe (0.5). 2. Find out whether recognition is good enough (0.5, in parallel). 3. Family and rights (1). 4. Everything else.

If the recognition test fails, phase 2 changes and the family layer still stands on its own with typed meals.

## Phase 0 – Audit and plan ✅

The seven documents in this folder.

## Phase 0.5 – Repair and measure *(added)*

Done: F1–F5, F10, F15, F18, CI, the test preset. Open: the 50 weighed plates, the new name, and the two-phone browser test, which runs by hand today because keeping it in the repository needs a new dependency (Playwright).

| | |
|---|---|
| Technical | F1 server crash (S) · security headers F18 (S) · CI with all tests (M) · secret scan and audit (S) · move the test preset to dev dependencies F22 (S) · new product name everywhere (M, after the decision) |
| UI | Plain confirmation instead of celebration after insulin F10 (S) · search ranking, "ready to eat" first F15 (M) |
| Database | Keep history of insulin and meals F4 (M) · lows cannot be replaced F2 (M) · low check across the profile F3 (S) · only owners remove adults F5 (S) |
| API | Malformed requests get a 400 and are tested |
| Tests | One per finding, written first and seen failing. The two-phone flow as a browser test in the repository |
| Measurement | 50 weighed plates of Israeli food, photographed on ordinary phones: average error, share inside the range, worst cases |
| Acceptance | F1–F5 closed · CI green · a written result for the 50 plates, good or bad |
| Security review | Server input handling and the changed SQL functions |

## Phase 1 – Families, sign-in, permissions

| | |
|---|---|
| Technical | `modules/family` · message files and direction (F16) for touched screens · profile switcher · devices list |
| UI | Create a family · add children · invite with a preset · edit rights · "who can see" page · history of changes · joining and consent per person |
| Database | `families`, `family_members`, `access_grants`, `access_permissions`, `audit_events`, consent changes, data move |
| API | `create_family`, `add_profile`, `invite`, `accept_invite`, `change_access`, `revoke_access`, `withdraw_consent`, `export_profile` |
| Tests | Each permission allowed and refused · sibling isolation · expired and revoked access · nobody grants what they lack · old data after the move |
| Acceptance | Two parents, two children and a grandparent who sees one child, on five devices · revoked access gone on the next request · every change visible in the history |
| Security review | Full access matrix, on the database directly |

**Status, 2026-12-26: built and tested on a local server.** The acceptance scenario passed on five separate browsers. Not done: text files for a second language and direction (F16), which moves to its own step, and a list of signed-in devices by name (there is "sign out everywhere else"). Not tested: a hosted server and real phones.

## Phase 2 – Food intelligence and journal

| | |
|---|---|
| Technical | Provider contracts · nutrition sources · shared rate limits F11 · evaluation script on the weighed plates, run for every model or prompt change |
| UI | Scan animation · source and confidence per food · favourites for children · barcode screen · voice where supported, with typing always there |
| Database | `nutrition_sources`, `foods`, `meal_items`, `recognition_results`, `meal_corrections` · photos to storage F17 |
| API | `/food/recognize`, `/food/talk`, `/food/barcode`, `/food/search` |
| Tests | Answers outside the format are refused · no value without a source · corrections kept · a barcode that is not found is not guessed |
| Acceptance | No public claim beyond what was measured · every number opens its source |
| Security review | Photos, limits, text inside images |

Barcodes: Tzameret has none. Open Food Facts is a candidate ([open database licence](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/)); its coverage of Israeli products is unknown and must be measured on a real shopping basket first.

## Phase 3 – Parent dashboard and notifications

| | |
|---|---|
| Technical | Event table and worker · native and web push · installable web app F24 · smaller sync F23 |
| UI | Family overview, most urgent first · inbox · preferences, quiet hours · weekly summary |
| Database | The five notification tables |
| API | Subscribe, preferences, mark read |
| Tests | Delivered once · quiet hours · no health details on a locked screen · an old reading never sent as current |
| Acceptance | A parent answers a meal from a notification · at most the notifications they chose · status visible when delivery fails |
| Security review | Content on locked screens, revoked people stop receiving at once |

## Phase 4 – Child and teen experiences

| | |
|---|---|
| Technical | Themes, `experiences/` · mascot in SVG |
| UI | Child home, teen dashboard, avatar, themes, learning cards, achievements |
| Database | `achievements`, `achievements_earned`, teen sharing choices |
| API | Sharing request and approval between teen and parent |
| Tests | No achievement can refer to glucose or insulin · teen sees every viewer · low hides mascot and celebration |
| Acceptance | 3–5 children and 3–5 teens complete a meal without help · learning content approved by a diabetes educator |
| Security review | Teen privacy and the steps of independence |

## Phase 5 – Glucose, reports, insights

| | |
|---|---|
| Technical | `GlucoseSource`, first real provider · freshness rules · insights as plain statistics |
| UI | Curve with gaps and age · connection status · reports |
| Database | `glucose_readings`, `device_connections`, `activities`, `care_events` |
| Tests | Late, duplicate, missing and out-of-order readings · time zone and clock changes |
| Acceptance | No reading without its time and source · connection loss is visible |
| Security review | Tokens and supplier terms |

Sources, by what we know: Dexcom has an [official API with approval by its partnerships team](https://developer.dexcom.com/docs) and a delay on some data; Apple Health and Health Connect need a native build. We found no public official API for Libre or Medtronic. Decide after asking the companies.

## Phase 6 – International

English market, USDA or local data per country, legal review per country, School and Travel presets, professional portal.

## Not now

Insulin calculation, pump control, AI assistant, professional portal, restaurant mode, streaks, social features, more than one server.

## Backlog, first 20

| # | Task | Phase | Size | Depends on |
|---|---|---|---|---|
| 1 | Server survives malformed requests | 0.5 | S | – |
| 2 | CI for types, unit, server, database | 0.5 | M | – |
| 3 | Insulin and meal history | 0.5 | M | 2 |
| 4 | Lows stay on record; check across the profile | 0.5 | M | 2 |
| 5 | Removing adults: owner only | 0.5 | S | 2 |
| 6 | Remove celebration after insulin | 0.5 | S | – |
| 7 | Security headers | 0.5 | S | – |
| 8 | 50 weighed plates and the measuring script | 0.5 | L | A key and real photos |
| 9 | Search ranking and missing dishes | 0.5 | M | – |
| 10 | Rename | 0.5 | M | Decision |
| 11 | Two-phone browser test in the repository | 0.5 | M | 2 |
| 12 | Hosted staging project | 1 | S | Account and approval |
| 13 | Message files, Hebrew and English | 1 | L | 10 |
| 14 | Families, grants, `can()` | 1 | L | 3–5 |
| 15 | Audit events | 1 | M | 14 |
| 16 | Consent per person | 1 | M | 14, legal text |
| 17 | Profile switcher and family screens | 1 | L | 14 |
| 18 | Data move and checks | 1 | M | 14 |
| 19 | Devices list and remote sign-out | 1 | M | 14 |
| 20 | Export and delete per profile | 1 | M | 14 |

## Decisions needed

| # | Question | Recommendation |
|---|---|---|
| D1 | Keep Expo, or rewrite in Next.js? | Keep |
| D2 | Insulin: does the public product stop at "an adult types and approves"? | Yes. The calculator stays off, for a separate clinical project |
| D3 | A new name | Yes, before phase 1 |
| D4 | Start with phase 0.5 | Yes |

## Assumptions made

Ages of the child and teen groups · a parent keeps low-glucose alerts for a minor even when a teen narrows sharing · Israel only until phase 6 · one server is enough · EU hosting.

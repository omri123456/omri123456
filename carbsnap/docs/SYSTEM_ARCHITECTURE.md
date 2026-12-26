# System architecture

Status: **proposal, waiting for approval.** Current state: `EXISTING_SYSTEM_AUDIT.md`.

## 1. Main decision: keep Expo, do not move to Next.js

The master plan recommends Next.js, Tailwind, shadcn/ui and Framer Motion "subject to the existing repository". The recommendation is to keep the existing stack.

| | Keep Expo / React Native | Move to Next.js |
|---|---|---|
| Existing work | 7,900 lines and 190 tests stay | All screens are rewritten; only the domain logic carries over |
| Phones | Web, iOS and Android from one code base | Web only; phones need a second app or a wrapper |
| Glucose through Apple Health or Health Connect | Possible in a native build | Not available to a web app |
| Notifications | Native push, and web push | Web push only; on iPhone [only after the site is added to the home screen](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados) |
| Search engines and marketing pages | Weak | Strong |

The one advantage of Next.js is a marketing site. If we need one it can be a small separate site that shares no health data. Tailwind and shadcn/ui target the web DOM and do not fit React Native screens; the existing tokens and components do their job.

## 2. Shape: a modular monolith

```
 Phone or browser (Expo)                     Supabase (EU region)
 ┌───────────────────────────┐   HTTPS   ┌──────────────────────────────┐
 │ experiences: child, teen, │◄────────► │ Auth · PostgreSQL + RLS      │
 │   parent, adult           │           │ checked functions · storage  │
 │ modules (below)           │           └──────────────▲───────────────┘
 │ outbox + local cache      │                          │ service role, server only
 └───────────┬───────────────┘           ┌──────────────┴───────────────┐
             │ HTTPS, signed-in only     │ Server (Node, one process)   │
             └─────────────────────────► │ food · notifications ·       │
                                         │ integrations · jobs          │
                                         └──────────────┬───────────────┘
                                          Claude · push services · CGM clouds
```

- **The database is the authority** on who may do what. The app and the server cannot widen it.
- **One server**, split into modules by folder. Modules become services only if load proves it necessary.
- **Jobs** start as a PostgreSQL table and a worker loop in the same server. No queue product until needed.

## 3. Modules

```
src/
  modules/
    family/         people, invitations, permissions, consent
    food/           recognition, search, corrections, barcodes, saved meals
    journal/        meals, glucose, activity, care events, reports
    notifications/  rules, preferences, inbox
    achievements/   learning, themes, avatar
    integrations/   glucose sources
  experiences/      child/ teen/ parent/ adult/   screens only, no rules
  ui/  i18n/  core/ design system, messages, sync, errors
server/  food/ notifications/ integrations/ jobs/ http/
```

Rules: a module exposes one `index.ts`; experiences import modules, modules never import experiences; domain logic stays pure and tested. Files move there **when a phase touches them**, not in one sweep.

## 4. Replaceable providers

The seam already exists: `recognizeWith(ask, findFoods, …)` takes any function that can ask a model. It becomes a named contract, and the others follow the same pattern.

```ts
interface FoodVision      { recognize(photo: Photo, note: string): Promise<SeenFood[]> }          // names, grams, range, confidence. Never carbs.
interface NutritionSource { id: string; region: string; license: string; search(q: string): Promise<FoodRef[]>; byBarcode?(code: string): Promise<FoodRef | null> }
interface GlucoseSource   { id: string; connect(): Promise<Connection>; read(since: Date): Promise<Reading[]> }   // measuredAt and receivedAt are both required
interface NotificationChannel { send(n: OutgoingNotification): Promise<DeliveryResult> }
```

A provider cannot return carbs (vision), a value without a source (nutrition) or a reading without its own measurement time (glucose). The types make those mistakes impossible to write.

## 5. How the main flows work

**Meal.** Photo → resized, location removed → server checks sign-in and limits → vision provider → foods matched to a nutrition source → range and confidence → person confirms or corrects → saved with source, provider and every correction.

**Care amount.** Unchanged: an adult types an amount decided elsewhere (pump, care plan) and approves it. The database checks permission, low glucose, maximum and expiry.

**Notification.** A database change writes an event in the same transaction → a job applies preferences and quiet hours → channel → delivery status stored. Text on a locked screen contains no health details unless the person chose that.

**Glucose.** Provider → `glucose_readings` with measured and received times → shown as current only while fresh. The limit is set per source; until then nothing imported is called "now".

## 6. Offline, sync and performance

Keep the outbox. Replace the full download with "rows changed since" once diaries grow (F23). Glucose and approvals keep their freshness rule when offline.

## 7. Running it

| | Proposal |
|---|---|
| Environments | Local, staging with invented data, production in an EU region |
| CI | GitHub Actions: types, unit, server, database and end-to-end tests, dependency audit |
| Logs | Codes and ids only. Never names, food, glucose, photos or tokens |
| Monitoring | Error rate, recognition time and failures, job delays. The tool needs approval, and must not receive health data |
| Secrets | Server environment only. The public Supabase key is the only key in the app |

## 8. Decisions recorded

| # | Decision | Reason |
|---|---|---|
| A1 | Keep Expo | Section 1 |
| A2 | Keep Supabase and row level security | Works, tested, and enforces isolation below the app |
| A3 | Extend `patients` rather than replace it | It already is the unit of isolation. See `DATABASE_SCHEMA.md` |
| A4 | Insulin calculation stays out of the public product | Safety and regulation |
| A5 | No new dependency or paid service without asking | Standing project rule |

## 9. Future modules

School, Travel, Restaurant, Exercise, professional portal, and an assistant are not built. They fit as: permission presets with an end time (School), a time-zone aware journal (Travel; times are already stored in UTC), another nutrition source (Restaurant), an activity type (Exercise), a new role with its own consent (portal), and a consumer of the read-only journal interface (assistant).

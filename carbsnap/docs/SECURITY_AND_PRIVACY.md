# Security, privacy and medical safety

This is an engineering assessment, **not legal advice and not a statement of compliance**. Items marked ⚖ need a lawyer or a regulatory consultant before launch.

## 1. What we hold

| Data | Sensitivity | Where today |
|---|---|---|
| Glucose, insulin, medical settings of a child | Highest | Device; database when an account exists |
| Meals, notes, food photos | High (health context, habits) | Same. Photos also go to Anthropic for recognition |
| Email of adults | Personal | Auth |
| Child's first name (optional), parent's label | Personal | Database |
| Location | Not collected; removed from photos by re-encoding | – |

Not collected: child's email, date of birth, contacts, advertising ids, analytics.

## 2. Status against the requirements

| Requirement | Today | To do | Phase |
|---|---|---|---|
| Secure sign-in | One-time email code; one-time code for a child's phone; sign-out of all other devices | Own mail service. A list of devices by name | 2 |
| Server-side authorization | Row level security with a separate right for each action, 18 tests on the database directly | Try each new table the same way | always |
| Encryption in transit | Depends on hosting | HTTPS only, HSTS | 0.5 |
| Encryption at rest | Provider disk encryption once hosted ⚖ verify in contract | – | 1 |
| On the device | **Not encrypted** in the browser (F19) | Wiped on sign-out and when access ends. To do: secure storage in the phone app, a "shared computer" mode on the web | 2 |
| Sessions | Supabase tokens with refresh. Ending access works on the next request, without waiting for the token | Shorter life for a child's phone that is not used | 2 |
| Rate limits | Per user and total, in memory | Shared store, per family, budget alarm (F11) | 2 |
| Audit log | Replaced insulin and glucose values (`meal_changes`). Access, consent, settings and downloads (`audit_events`), visible to parents, and access changes also to the child | – | done |
| Photo storage | Text in the database (F17) | Private bucket, short signed links, same permission check | 2 |
| Consent | Per adult, with version and language. Photo recognition has its own and can be withdrawn. Enforced in the app, not on the recognition server | Enforce it on the server too | 2 |
| Deletion | Account, or one diary: works and is tested. All data can be downloaded first, without the photos | Stated retention for backups ⚖ | before launch |
| API keys | Only on the server; none in the repository | Rotation procedure; secret scan in CI | 0.5 |
| Isolation between families | Tested | Test each new table with four outsiders (section 5) | always |
| Headers | CSP, HSTS, no framing, no sniffing, no referrer. Tested | Check again on the real host | 1 |

## 3. Main threats

| Threat | Answer |
|---|---|
| An ex-partner or former caregiver keeps access | List of people with last activity, expiry dates, revocation that takes effect on the next request, a history parents can read |
| A parent secretly watches a teen | The teen always sees who can see what, and every change to it |
| A child changes a value to be allowed to eat or inject | Values are added, not replaced; lows stay (F2) |
| A stolen child's phone | It can add meals and mark approved amounts only; a parent removes it |
| A guessed invitation code | 32⁸ options, 15 minutes, single use, 10 tries an hour per account |
| Text hidden in a food photo that tries to instruct the model | The model can return only food names and grams in a fixed format; carbs come from the database |
| A leaked log | Logs hold codes and ids only |
| A supplier incident | Fewest suppliers, a list of them, contracts ⚖ |

## 4. Medical safety rules

These are product requirements with tests, not wording.

1. The AI returns foods and weights. It never returns carbs, insulin or advice.
2. No insulin number is computed or suggested in the public product. An adult types what they decided.
3. An estimate is always shown with its range, and low confidence asks for confirmation.
4. Low glucose blocks approval and hides celebration, on the phone **and** in the database.
5. A reading shows its age. After its freshness limit it is history, not "now". A missing reading is called missing.
6. The app never says "inject now" about a past meal.
7. No reward for a glucose value, insulin or a treatment result.
8. Notifications are a convenience and say so. They never replace a sensor's own alarms.

**Dose calculator.** `domain/bolus/` is a tested calculator behind a build flag that is off. Under the new plan it belongs to a separate clinical project. Recommendation: leave it off, add a CI check that the public bundle does not contain it, and move it out of this repository when that project starts. It was asked for earlier, so it is not removed without a decision.

**The approval step** ("a parent approves an amount") passes on a human decision, but it still moves an insulin number to a child. ⚖ Ask the regulatory consultant about this step by name.

## 5. Standard isolation test

Every table and function is tried by: a stranger, a signed-out visitor, a caregiver of a **sibling**, a person whose access expired or was revoked, and a child who tries an adult action. All must see nothing and change nothing.

### Review of phase 1

| Tried on the database directly | Result |
|---|---|
| Stranger, signed-out visitor, caregiver of a sibling, expired access, ended access | See nothing, change nothing |
| A person gives a right they do not hold, or gives a caregiver settings or access management | Refused |
| A second parent ends the access of the person who opened the diary, or of another parent | Refused |
| A caregiver without the right approves insulin, edits another person's meal, reads settings | Refused |
| A viewer without glucose rights reads glucose or insulin through any function | Not in the answer |
| Two people use the same code | The second is refused |

Known and accepted for now: a caregiver whose access ended keeps what they already saw or downloaded; a phone without a connection shows the diary until it connects, or until the end date it knows; whoever opened a diary cannot hand it over to someone else, only delete it.

## 6. Law and regulation to assess ⚖

| Area | Why it applies | What is known |
|---|---|---|
| Israel: Privacy Protection Law, Amendment 13 | Health data of Israelis | [In force since 14 August 2025](https://www.loc.gov/item/global-legal-monitor/2025-11-17/israel-amendment-to-privacy-protection-law-goes-into-effect/). Health is "especially sensitive". A [privacy officer is required](https://resourcehub.bakermckenzie.com/en/resources/global-data-and-cyber-handbook/emea/israel/topics/dpos-and-notification-requirements) when processing such data is the main activity, which may include us |
| EU: GDPR | European users, and EU hosting | Health data needs a specific legal basis; expect a data protection impact assessment. Age of consent differs by country |
| US: COPPA | Children under 13 | [Amended rule; main compliance date was 22 April 2026](https://www.hunton.com/privacy-and-cybersecurity-law-blog/coppa-rule-amendment-compliance-deadline-approaches). Verifiable parental consent; our checkbox is not enough |
| US: health privacy | HIPAA may not apply to a family app, other federal and state rules may | Not researched |
| Medical device rules | Israel (AMAR), EU MDR, US FDA | The FDA treats software that suggests insulin doses as [a regulated device](https://www.accessdata.fda.gov/scripts/cdrh/cfdocs/cfpcd/classification.cfm?id=QRX). Whether **carb estimates used for dosing** make us a device depends on intended purpose and claims. This is the most important open question |
| App stores | Health and children's categories | Extra review rules; check before submission |

## 7. Suppliers

| Supplier | Receives | To settle ⚖ |
|---|---|---|
| Anthropic | Food photo, typed message, names and weights on the plate. No name, email or glucose fields; a person can still type personal details in a message | Processing agreement, retention (some models require 30 days), region |
| Supabase | The whole diary, emails | Processing agreement, EU region, backups |
| Mail service | Email and a sign-in code | Choose one |
| Push services (Apple, Google, browsers) | A message with no health details | Wording review |

## 8. If something goes wrong

Before the first outside family: a named person on duty, a way to switch recognition and sign-ups off, access logs, a letter template for families, and the reporting deadlines of each country ⚖.

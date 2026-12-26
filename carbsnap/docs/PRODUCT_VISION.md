# Product vision

**One connected place that makes everyday life with type 1 diabetes easier for the whole family.**

## The problem

A person with type 1 diabetes estimates carbohydrates at nearly every meal, and the people who care about them want to know that it was handled. In one study, children and caregivers were [off by 15 g or more in 27% of meals](https://pubmed.ncbi.nlm.nih.gov/33112249/). Parents fill the gap with phone calls.

## Why another app

Counting carbs from a photo is already common (SNAQ, Carbsnap, CarbScanner, CarbSight and others). In our search we did **not** find an app in Hebrew, or one where a child photographs a meal and a parent responds to it from another phone. That search used listings and summaries, so it is a lead, not proof.

| | What competitors have | What we build on |
|---|---|---|
| Core | An estimate from a photo | The estimate **and** what happens next in the family |
| Data | Mostly general databases | The Israeli national food database, with the source shown |
| People | Mostly one user | Child, teen, parents, caregivers, each with their own screen and rights |
| Clinic | Export | The week before the visit, already written |

## Who it is for

| Person | Needs | Must never happen |
|---|---|---|
| Child (about 6–12) | One clear thing to do, few words | Being rewarded or blamed for a number |
| Teen (about 13–17) | Independence, privacy, a grown-up look | Being watched without knowing it |
| Parent | To know, without calling | A false "all is well" |
| Second parent, grandparent, school nurse | Only the part they need, only while they need it | Access that nobody remembers |
| Adult with type 1 | The same tools without the family layer | Being treated as a child |

The ages are assumptions to check with families.

## Principles

1. **Estimates look like estimates.** A range, a confidence and a source, always.
2. **The app never decides treatment.** It records and passes on what a person decided.
3. **Time is part of the data.** Late, missing and typed values never look live.
4. **Low glucose comes first,** and stops everything else.
5. **Celebrate learning and habits,** never glucose, insulin or outcomes.
6. **Growing up is a feature.** Rights move from parent to teen in visible steps.
7. **The least data that works,** easy to take out and to delete.

## Not in this product

Insulin calculation or recommendation, pump control, diagnosis, and emergency monitoring. An insulin calculator would be a separate clinical and regulatory project (see `SECURITY_AND_PRIVACY.md`).

## How we will know

| Question | Measure | When |
|---|---|---|
| Is the estimate good enough? | Average error in grams, and how often the true value is inside the range, on weighed plates | Before any public use |
| Do families keep using it? | Meals recorded per child in week 4 | Pilot |
| Does it reduce worry? | Parents' own answers before and after | Pilot |
| Is it safe? | Approvals after a low, stale values shown as current: both must be zero | Always |

Targets are set after the first 5–10 families, not guessed now.

## Markets

Israel and Hebrew first. English next, which needs another nutrition database (USDA FoodData Central is a candidate) and its own privacy and medical review. No country is entered by translation alone.

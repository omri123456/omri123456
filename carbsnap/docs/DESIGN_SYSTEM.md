# Design system and UX strategy

## 1. What exists and stays

- **The ring.** A plate whose rim is divided by its carbs. It is the logo, the loader, the camera button and the result.
- **Fixed meanings.** Yellow is carbs, blue is what you press, green in range, purple high, orange-red low. Always with a word, never colour alone.
- **The sky.** A quiet background that follows the hour.
- **Heebo**, light and dark themes, spring motion, reduced motion, a contrast test.

Source: `src/ui/tokens.ts`, `theme.ts`, `motion.tsx`, `Logo.tsx`, `Sky.tsx`.

## 2. One system, three voices

The same components and meanings; a theme changes size, shape, density, motion and words. Screens never check the age, they ask the theme.

| | Child | Teen | Parent (and adult) |
|---|---|---|---|
| Feeling | A friend at the table | My own space | Calm overview |
| Screen | One thing at a time | A personal dashboard | A family list, most urgent first |
| Words | Up to about 6 per line, second person, no jargon | Short, direct, no baby talk | Precise, with times and names |
| Touch target | 64 | 48 | 44 |
| Corners | 34 | 20 | 26 |
| Colour | Sky, yellow and mint in large areas | Dark by default, one accent of their choice | White or ink, colour only for meaning |
| Motion | Mascot, bounce, scan ring | Quick and small | Almost none beyond transitions |
| Numbers | Carbs large; range one tap away and in words | Carbs, range, trends | Range, source and time beside every number |
| Navigation | Today, camera, my things | Today, camera, diary, me | Family, today, diary, settings |

Accent choices for teens are tested for contrast and can never be the colours of high or low.

## 3. Mascot

The ring gets a face: three arcs, two eyes. It needs no new illustration style and scales to an icon. It looks, waits, scans, thinks and waves. **It never reacts to a glucose value or to insulin**, never looks sad about a missed record, and leaves the screen during a low.

## 4. Achievements

| Allowed | Never |
|---|---|
| Learned what a range is | A glucose value or "time in range" |
| Compared an estimate with a scale | Injecting, amount or timing of insulin |
| Tried a new food, saved a favourite | Eating less, or fewer carbs |
| Finished the clinic week's writing | Streaks that break on a hard day |

The celebration after "I injected" was removed (F10). It is now a plain confirmation.

## 5. Messages by state

| State | Rule |
|---|---|
| Loading | The ring for a full screen, skeletons in the shape of the content for lists |
| Scanning | The ring travels the plate while the photo stays visible. If it takes long, say so and offer typing |
| Empty | What will be here and one button |
| Error | What happened, what is safe, what to do. No codes, no blame |
| Uncertain | Dashed outline, "not sure", and one question |
| Old | Time first: "measured at 12:40, 2 hours ago", greyed, never "now" |
| Missing | A gap in the line, never a straight join |
| Low | Full width, highest contrast, no animation, first on the screen, no other action competing |
| Success | A check and the time |

## 6. Hebrew and English

- One message file per language with typed keys; the build fails when a key is missing. Plurals through `Intl.PluralRules`; dates and numbers through `Intl`.
- `start` and `end` instead of `left` and `right`; direction set once at the root. About 20 places use physical sides today.
- Mirrored: arrows, progress, page motion. Not mirrored: numbers, ranges, clocks, media, the logo, and glucose charts, where time runs left to right in both languages (an assumption to test with families).
- Hebrew avoids gendered address where natural wording allows. Food names come from the source in each language and are never machine translated silently.

## 7. Accessibility

WCAG 2.2 AA. Text contrast tested in code; labels on every control; order that makes sense by ear; text at 200% without loss; nothing by colour, motion or sound alone; full keyboard use on the web; a chart always has a sentence that says the same.

## 8. Restraint

The master plan and the family's trust ask for the same thing: no glowing gradients, no decoration that moves without a reason, no wall of equal cards, no emoji as icons. The sky is the only gradient, at one place per screen. Motion under 400 ms, except the mascot and one celebration.

## 9. Order of work

1. Theme object with the three voices, on existing components (no visual change for parents).
2. Component gallery page, for review in both languages and themes.
3. Child home and camera, then teen dashboard, then parent family view.
4. Test each with 3–5 people of that group before building the next.

import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { LOW_CONFIDENCE, summarize } from '../../domain/carbMath';
import { setGrams, type PlateDraft } from '../../domain/plateDraft';
import type { MealItem } from '../../domain/types';
import { ltr } from '../../ui/bidi';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { Turn, useCount } from '../../ui/motion';
import { carbShares, Plate } from '../../ui/Plate';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';
import { nameOf } from './replies';

const stepOf = (grams: number) => (grams <= 50 ? 5 : grams <= 200 ? 10 : 20);

/**
 * The plate being talked about. It changes in place while the conversation goes on under it.
 * `locked` while an answer is on its way: the answer points at foods by their place on this plate.
 */
export function PlateCard({ draft, photo, looking, locked, onChange, onEdit }: { draft: PlateDraft; photo?: string; looking: boolean; locked: boolean; onChange: (d: PlateDraft) => void; onEdit: () => void }) {
  const c = useColors();
  const s = summarize(draft.items);
  const wheat = [c.carb1, c.carb2, c.carb3, c.carb4];
  const step = new Map(carbShares(draft.items).map((x) => [x.id, x.step]));
  const [n, low, high] = [s.total, s.low, s.high].map(Math.round);
  const shown = useCount(n);
  const size = photo ? 150 : 116;
  const setItem = (id: string, fn: (i: MealItem) => MealItem) => onChange({ ...draft, items: draft.items.map((i) => (i.id === id ? fn(i) : i)) });
  const empty = !draft.items.length && !draft.unmatched.length;

  return (
    <View pointerEvents={locked ? 'none' : 'auto'} style={[styles.card, { backgroundColor: c.surface }]}>
      <View style={styles.hero}>
        <View>
          <Plate items={draft.items} total={s.total} photoUri={photo} size={size} bare />
          {looking ? (
            <Turn style={StyleSheet.absoluteFill as ViewStyle}>
              <Svg width={size} height={size}><Circle cx={size / 2} cy={size / 2} r={size * 0.47} stroke={c.carb1} strokeWidth={size * 0.06} strokeLinecap="round" fill="none" strokeDasharray={`${size * 0.7} ${size * 4}`} /></Svg>
            </Turn>
          ) : null}
        </View>
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          {empty ? (
            <Text variant="title2">{looking ? 'מסתכלים על הצלחת' : 'הצלחת ריקה'}</Text>
          ) : (
            <View accessible accessibilityLabel={`${n} גרם פחמימות${low !== high ? `, טווח ${low} עד ${high}` : ''}`}>
              <Text numeric style={styles.number}>{shown}</Text>
              <Text variant="headline">גרם פחמימות</Text>
              {low !== high ? <Text variant="subhead" tone="secondary" numeric>טווח {ltr(`${low}–${high}`)}</Text> : null}
            </View>
          )}
        </View>
      </View>

      {draft.items.map((i) => {
        const by = stepOf(i.grams);
        const name = nameOf(i);
        return (
          <View key={i.id} style={[styles.item, { borderTopColor: c.surfaceAlt }]}>
            <View style={styles.row}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: step.has(i.id) ? wheat[step.get(i.id)!] : c.surfaceAlt }} />
              <View style={{ flex: 1, paddingVertical: 8 }}>
                <Text numberOfLines={2}>{name}</Text>
                {i.seenAs ? <Text variant="caption" tone="secondary" numberOfLines={2}>{i.nameHe}</Text> : null}
              </View>
              <View style={styles.stepper}>
                <Pressable accessibilityRole="button" accessibilityLabel={`פחות ${name}`} disabled={i.grams <= by} onPress={() => setItem(i.id, (x) => setGrams(x, x.grams - by, false))} style={[styles.step, { opacity: i.grams <= by ? 0.3 : 1 }]}>
                  <Icon name="minus" size={18} color={c.actionText} />
                </Pressable>
                <Text variant="subhead" numeric tone="secondary" align="center" style={{ minWidth: 48 }}>{Math.round(i.grams)} ג׳</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`יותר ${name}`} disabled={i.grams >= 3000} onPress={() => setItem(i.id, (x) => setGrams(x, x.grams + by, false))} style={styles.step}>
                  <Icon name="plus" size={18} color={c.actionText} />
                </Pressable>
              </View>
              <Text variant="headline" numeric align="left" style={{ minWidth: 28 }} accessibilityLabel={`${Math.round((i.grams * i.carbsPer100g) / 100)} גרם פחמימות`}>{Math.round((i.grams * i.carbsPer100g) / 100)}</Text>
            </View>
            {i.confidence < LOW_CONFIDENCE ? (
              <View style={styles.ask}>
                <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>לא בטוח. זה המאכל, וזו הכמות?</Text>
                <Button kind="plain" label="כן, נכון" onPress={() => setItem(i.id, (x) => ({ ...x, confidence: 0.8, editedByUser: true }))} />
              </View>
            ) : null}
          </View>
        );
      })}
      {draft.unmatched.map((u) => (
        <View key={u.id} style={[styles.item, { borderTopColor: c.surfaceAlt }]}>
          <View style={styles.ask}>
            <View style={{ flex: 1 }}>
              <Text>{u.name}</Text>
              <Text variant="subhead" tone="secondary">לא נמצא במאגר, ולכן לא נספר.</Text>
            </View>
            <Button kind="plain" label="זה לא בצלחת" onPress={() => onChange({ ...draft, unmatched: draft.unmatched.filter((x) => x.id !== u.id) })} />
          </View>
        </View>
      ))}
      {empty ? null : (
        <View style={[styles.item, styles.ask, { borderTopColor: c.surfaceAlt }]}>
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>הפחמימות לפי מאגר משרד הבריאות</Text>
          <Button kind="plain" label="עריכה ידנית" onPress={onEdit} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.xl, paddingHorizontal: 20, paddingTop: 20, paddingBottom: space.xs },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingBottom: 18 },
  number: { fontSize: 72, lineHeight: 76, fontWeight: '600', letterSpacing: -2.5 },
  item: { borderTopWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  step: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  ask: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});

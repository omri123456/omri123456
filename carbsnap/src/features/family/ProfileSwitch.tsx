import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ProfileRow } from '../../cloud/rows';
import { formatGlucose } from '../../domain/units';
import { useStore } from '../../store/store';
import { Icon } from '../../ui/Icon';
import { Text } from '../../ui/Text';
import { useColors } from '../../ui/theme';
import { radius, space, touch } from '../../ui/tokens';

export const profileName = (p: ProfileRow) => p.name.trim() || (p.preset === 'self' ? 'היומן שלי' : 'בלי שם');

/** Moves between the children. Says in words when another child needs a look, so nothing waits behind a tab. */
export function ProfileSwitch() {
  const c = useColors();
  const { state, switchTo } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (state.profiles.length < 2 || !state.link) return null;
  const here = state.link.patientId;
  const go = async (id: string) => {
    if (id === here || busy) return;
    setBusy(id);
    setProblem(await switchTo(id));
    setBusy(null);
  };
  const unit = state.settings!.glucoseUnit;
  return (
    <View style={{ gap: space.md }}>
      {state.profiles.filter((p) => p.low != null && p.id !== here).map((p) => (
        <Pressable key={p.id} accessibilityRole="alert" accessibilityLabel={`סוכר נמוך אצל ${profileName(p)}: ${formatGlucose(p.low!, unit)}. לפתיחת היומן`} onPress={() => go(p.id)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.lg, backgroundColor: c.lowSurface }}>
          <Icon name="alert" size={26} color={c.lowText} />
          <Text variant="headline" tone="low" numeric style={{ flex: 1 }}>סוכר נמוך אצל {profileName(p)}: {formatGlucose(p.low!, unit)}</Text>
          <Icon name="chevron" size={18} color={c.lowText} />
        </Pressable>
      ))}
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {state.profiles.map((p) => {
          const on = p.id === here;
          const waits = !on && p.waiting;
          return (
            <Pressable key={p.id} accessibilityRole="tab" accessibilityState={{ selected: on, busy: busy === p.id }} onPress={() => go(p.id)}
              style={{ minHeight: touch.min, justifyContent: 'center', paddingHorizontal: space.lg, borderRadius: radius.pill, backgroundColor: on ? c.action : c.surface }}>
              <Text variant="headline" style={{ color: on ? c.onAction : c.text }}>{profileName(p)}{busy === p.id ? ', פותחים…' : waits ? ', ארוחה מחכה' : ''}</Text>
            </Pressable>
          );
        })}
      </View>
      {problem ? <Text tone="low" accessibilityLiveRegion="polite">{problem}</Text> : null}
    </View>
  );
}

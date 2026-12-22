import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { ChildHome } from '../../features/home/ChildHome';
import { ParentHome } from '../../features/home/ParentHome';
import { useAudience, useStore } from '../../store/store';
import { Icon } from '../../ui/Icon';
import { Screen } from '../../ui/Layout';
import { Segmented } from '../../ui/Segmented';
import { useColors } from '../../ui/theme';

export default function Today() {
  const c = useColors();
  const { state, setView } = useStore();
  const audience = useAudience();
  // Approvals and calculations expire, so the screen re-reads the clock every half minute.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  const name = state.profile?.displayName?.trim();

  return (
    <Screen
      overline={new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}
      title={audience === 'child' ? (name ? `היי ${name}` : 'היי') : audience === 'parent' && name ? `היום של ${name}` : 'היום'}
      trailing={audience === 'child' ? undefined : (
        <Pressable accessibilityRole="button" accessibilityLabel="פרופיל והגדרות" onPress={() => router.push('/settings')}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="settings" color={c.textSecondary} size={22} />
        </Pressable>
      )}
    >
      <DemoBanner />
      {audience !== 'adult' ? (
        <Segmented value={audience} onChange={setView} options={[{ value: 'parent', label: 'מסך ההורה' }, { value: 'child', label: 'מסך הילד' }]} />
      ) : null}
      {audience === 'child' ? <ChildHome /> : <ParentHome self={audience === 'adult'} />}
    </Screen>
  );
}

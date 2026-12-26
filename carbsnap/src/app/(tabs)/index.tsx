import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { DemoBanner } from '../../features/demo/DemoBanner';
import { DayBanner } from '../../features/home/DayBanner';
import { ChildHome } from '../../features/home/ChildHome';
import { ParentHome } from '../../features/home/ParentHome';
import { ProfileSwitch } from '../../features/family/ProfileSwitch';
import { SyncNote } from '../../features/home/SyncNote';
import { useAudience, useCan, useStore } from '../../store/store';
import { Icon } from '../../ui/Icon';
import { Screen } from '../../ui/Layout';
import { Segmented } from '../../ui/Segmented';
import { Burst, justNow } from '../../ui/motion';
import { lift, useColors } from '../../ui/theme';

export default function Today() {
  const c = useColors();
  const { state, setView } = useStore();
  const audience = useAudience();
  const can = useCan();
  // Approvals and calculations expire, so the screen re-reads the clock.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(t);
  }, []);
  const name = state.profile?.displayName?.trim();

  const settings = (
    <Pressable accessibilityRole="button" accessibilityLabel="פרופיל והגדרות" onPress={() => router.push('/settings')}
      style={[{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }, lift(c)]}>
      <Icon name="settings" color={c.text} size={22} />
    </Pressable>
  );

  return (
    <Screen wide={audience !== 'child'} title={audience === 'child' ? (name ? `היי ${name}` : 'היי') : undefined}
      trailing={audience === 'child' && can('settings.view') && state.link ? settings : undefined}
      banner={audience === 'child' ? undefined : <DayBanner title={audience !== 'adult' && name ? `היום של ${name}` : 'היום'} trailing={settings} />}
    >
      {/* The diary was opened a moment ago. */}
      <Burst on={!state.isDemo && justNow(state.profile?.disclaimerAcceptedAt)} />
      <DemoBanner />
      <SyncNote />
      <ProfileSwitch />
      {audience !== 'adult' && audience !== 'care' && !state.link ? (
        <Segmented value={audience} onChange={setView} options={[{ value: 'parent', label: 'מסך ההורה' }, { value: 'child', label: 'מסך הילד' }]} />
      ) : null}
      {audience === 'child' ? <ChildHome /> : <ParentHome self={audience === 'adult'} />}
    </Screen>
  );
}

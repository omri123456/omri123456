import { Tabs } from 'expo-router/tabs';
import { useAudience, useCan } from '../../store/store';
import { TabBar } from '../../ui/TabBar';
import { useColors, useWide } from '../../ui/theme';

export default function TabsLayout() {
  const c = useColors();
  const wide = useWide();
  const audience = useAudience();
  const can = useCan();
  const hidden = [...(audience === 'child' ? ['family'] : []), ...(can('meals.add') ? [] : ['capture'])];
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
      // A meal being built has its own bar at the bottom, so on a phone the tabs step aside.
      tabBar={(p) => (p.descriptors[p.state.routes[p.state.index].key].options.tabBarStyle as { display?: string } | undefined)?.display === 'none' && !wide ? null : <TabBar state={p.state} onSelect={p.navigateToTab} hidden={hidden} />}>
      <Tabs.Screen name="index" options={{ title: 'היום' }} />
      <Tabs.Screen name="capture" options={{ title: 'צילום' }} />
      <Tabs.Screen name="log" options={{ title: 'יומן' }} />
      <Tabs.Screen name="family" options={{ title: 'משפחה' }} />
    </Tabs>
  );
}

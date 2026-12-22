import { Tabs } from 'expo-router/tabs';
import { useAudience } from '../../store/store';
import { TabBar } from '../../ui/TabBar';
import { useColors } from '../../ui/theme';

export default function TabsLayout() {
  const c = useColors();
  const audience = useAudience();
  return (
    <Tabs screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
      tabBar={(p) => <TabBar state={p.state} onSelect={p.navigateToTab} hidden={audience === 'child' ? ['family'] : []} />}>
      <Tabs.Screen name="index" options={{ title: 'היום' }} />
      <Tabs.Screen name="capture" options={{ title: 'צילום' }} />
      <Tabs.Screen name="log" options={{ title: 'יומן' }} />
      <Tabs.Screen name="family" options={{ title: 'משפחה' }} />
    </Tabs>
  );
}

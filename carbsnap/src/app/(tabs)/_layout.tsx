import { Tabs } from 'expo-router/tabs';
import { Platform } from 'react-native';
import { Icon, type IconName } from '../../ui/Icon';
import { useColors } from '../../ui/theme';
import { fontFamily } from '../../ui/tokens';

const tab = (name: IconName) => ({ color }: { color: unknown }) => <Icon name={name} color={typeof color === 'string' ? color : '#888'} size={26} />;

export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.actionText,
        tabBarInactiveTintColor: c.textSecondary,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.separator },
        tabBarLabelStyle: Platform.OS === 'web' ? { fontFamily, fontSize: 11 } : { fontSize: 11 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'היום', tabBarIcon: tab('today') }} />
      <Tabs.Screen name="capture" options={{ title: 'צילום', tabBarIcon: tab('camera') }} />
      <Tabs.Screen name="log" options={{ title: 'יומן', tabBarIcon: tab('log') }} />
      <Tabs.Screen name="family" options={{ title: 'משפחה', tabBarIcon: tab('family') }} />
    </Tabs>
  );
}

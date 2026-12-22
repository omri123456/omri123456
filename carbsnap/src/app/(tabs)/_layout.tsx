import { Tabs } from 'expo-router/tabs';
import { Platform, View } from 'react-native';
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
        tabBarStyle: Platform.OS === 'web'
          ? ({ backgroundColor: c.bg === '#000000' ? 'rgba(28,28,30,0.82)' : 'rgba(255,255,255,0.82)', borderTopColor: c.separator, backdropFilter: 'saturate(180%) blur(20px)', position: 'absolute', height: 64, paddingTop: 6, paddingBottom: 8 } as object)
          : { backgroundColor: c.surface, borderTopColor: c.separator },
        tabBarLabelStyle: Platform.OS === 'web' ? { fontFamily, fontSize: 11, lineHeight: 16, overflow: 'visible' } : { fontSize: 11 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'היום', tabBarIcon: tab('today') }} />
      <Tabs.Screen
        name="capture"
        options={{
          title: 'צילום',
          tabBarIcon: ({ focused }) => (
            <View style={{ width: 44, height: 30, borderRadius: 15, backgroundColor: focused ? c.action : c.actionText, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="camera" color="#FFFFFF" size={20} />
            </View>
          ),
        }}
      />
      <Tabs.Screen name="log" options={{ title: 'יומן', tabBarIcon: tab('log') }} />
      <Tabs.Screen name="family" options={{ title: 'משפחה', tabBarIcon: tab('family') }} />
    </Tabs>
  );
}

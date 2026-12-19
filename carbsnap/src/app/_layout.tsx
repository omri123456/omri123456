import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { I18nManager, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StoreProvider, useStore } from '../store/store';
import { useColors } from '../ui/theme';

if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

function Gate() {
  const { ready, state } = useStore();
  const c = useColors();
  if (!ready) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  const onboarded = !!state.profile && !!state.settings;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={onboarded}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="meal/[id]" />
        <Stack.Screen name="settings" />
      </Stack.Protected>
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <StatusBar style="auto" />
        {/* Hebrew-first: lay out right-to-left on the web too (native uses I18nManager above). */}
        <View style={{ flex: 1, direction: 'rtl' }}>
          <Gate />
        </View>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

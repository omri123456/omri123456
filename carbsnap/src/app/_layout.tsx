import { Stack } from 'expo-router/stack';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { loadWebFonts } from '../ui/fonts';
import { I18nManager, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { firstScreen, StoreProvider, useStore } from '../store/store';
import { Loader } from '../ui/Logo';
import { useColors } from '../ui/theme';

if (Platform.OS !== 'web' && !I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}

function Gate() {
  const { ready, state } = useStore();
  const c = useColors();
  const [fonts, setFonts] = useState(Platform.OS !== 'web');
  useEffect(() => {
    if (!fonts) loadWebFonts().finally(() => setFonts(true));
  }, [fonts]);
  if (!ready || !fonts) return <View accessibilityLabel="נפתח" style={{ flex: 1, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}><Loader /></View>;
  const onboarded = !!state.profile && !!state.settings;
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
      <Stack.Protected guard={onboarded} redirectTo="/welcome">
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="meal/[id]" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="invite" />
        <Stack.Screen name="person" />
        <Stack.Screen name="people" />
        <Stack.Screen name="add-child" />
      </Stack.Protected>
      <Stack.Protected guard={!onboarded} redirectTo={firstScreen.path}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="start" />
      </Stack.Protected>
      <Stack.Screen name="account" />
      <Stack.Screen name="join" />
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

import { Asset } from 'expo-asset';
import { Platform } from 'react-native';

/**
 * Heebo is the app's own Hebrew face.
 * On the web the weights are registered under one family so fontWeight keeps working.
 */
const WEIGHTS: [string, number][] = [
  ['400', require('@expo-google-fonts/heebo/400Regular/Heebo_400Regular.ttf')],
  ['500', require('@expo-google-fonts/heebo/500Medium/Heebo_500Medium.ttf')],
  ['600', require('@expo-google-fonts/heebo/600SemiBold/Heebo_600SemiBold.ttf')],
  ['700', require('@expo-google-fonts/heebo/700Bold/Heebo_700Bold.ttf')],
  ['800', require('@expo-google-fonts/heebo/800ExtraBold/Heebo_800ExtraBold.ttf')],
];

export async function loadWebFonts(): Promise<void> {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof FontFace === 'undefined') return;
  await Promise.all(
    WEIGHTS.map(async ([weight, mod]) => {
      const uri = Asset.fromModule(mod).uri;
      const face = new FontFace('Heebo', `url(${uri})`, { weight, display: 'swap' });
      document.fonts.add(await face.load());
    }),
  ).catch(() => {});
}

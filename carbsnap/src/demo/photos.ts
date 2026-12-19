import type { ImageSourcePropType } from 'react-native';

/** Sample meal photos (Wikimedia Commons, see assets/demo/CREDITS.md). Filled in by scripts. */
export const DEMO_PHOTOS: Record<string, ImageSourcePropType> = {};

export function photoSource(uri: string | undefined): ImageSourcePropType | null {
  if (!uri) return null;
  if (uri.startsWith('demo:')) return DEMO_PHOTOS[uri.slice(5)] ?? null;
  return { uri };
}

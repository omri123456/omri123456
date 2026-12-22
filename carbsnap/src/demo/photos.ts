import type { ImageSourcePropType } from 'react-native';

/** Sample meal photos, CC BY 2.0. The photographers are in assets/food/CREDITS.md and at the foot of the welcome page. */
export const DEMO_PHOTOS: Record<string, ImageSourcePropType> = {
  pasta: require('../../assets/food/pasta.jpg'),
  spaghetti: require('../../assets/food/spaghetti.jpg'),
  toast: require('../../assets/food/toast.jpg'),
  apple: require('../../assets/food/apple.jpg'),
};
export const PHOTO_CREDITS = [
  { name: 'old stretch', url: 'https://www.flickr.com/photos/oldstretch/1398439268' },
  { name: 'Hajime NAKANO', url: 'https://www.flickr.com/photos/jetalone/2880187189' },
  { name: 'Nan Palmero', url: 'https://www.flickr.com/photos/nanpalmero/20901170132' },
  { name: 'Brian Snelson', url: 'https://www.flickr.com/photos/exfordy/415917305' },
  { name: 'kate hiscock', url: 'https://www.flickr.com/photos/slightlyeverything/7685364860' },
];

export function photoSource(uri: string | undefined): ImageSourcePropType | null {
  if (!uri) return null;
  if (uri.startsWith('demo:')) return DEMO_PHOTOS[uri.slice(5)] ?? null;
  if (uri.startsWith('remote:')) return null;
  return { uri };
}

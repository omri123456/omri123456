import type { ImageSourcePropType } from 'react-native';
import type { Daypart } from '../domain/daypart';

/** Sample meal photos, CC BY 2.0. The photographers are in assets/food/CREDITS.md and at the foot of the welcome page. */
export const DEMO_PHOTOS: Record<string, ImageSourcePropType> = {
  pasta: require('../../assets/food/pasta.jpg'),
  spaghetti: require('../../assets/food/spaghetti.jpg'),
  toast: require('../../assets/food/toast.jpg'),
  apple: require('../../assets/food/apple.jpg'),
  porridge: require('../../assets/food/porridge.jpg'),
  granola: require('../../assets/food/granola.jpg'),
  flakes: require('../../assets/food/flakes.jpg'),
  schnitzel: require('../../assets/food/schnitzel.jpg'),
  ptitim: require('../../assets/food/ptitim.jpg'),
  falafel: require('../../assets/food/falafel.jpg'),
  couscous: require('../../assets/food/couscous.jpg'),
  bourekas: require('../../assets/food/bourekas.jpg'),
  soup: require('../../assets/food/soup.jpg'),
  greek: require('../../assets/food/greek.jpg'),
  avocado: require('../../assets/food/avocado.jpg'),
  pizza: require('../../assets/food/pizza.jpg'),
};

/** What people tend to eat at this hour. From Unsplash through Wikimedia Commons, CC0. */
export const DAYPART_PHOTOS: Record<Daypart, ImageSourcePropType> = {
  morning: require('../../assets/food/day-morning.jpg'),
  noon: require('../../assets/food/day-noon.jpg'),
  afternoon: require('../../assets/food/day-afternoon.jpg'),
  evening: require('../../assets/food/day-evening.jpg'),
  night: require('../../assets/food/day-night.jpg'),
};

/** The same tables cropped for a phone held upright. */
export const DAYPART_PHOTOS_TALL: Record<Daypart, ImageSourcePropType> = {
  morning: require('../../assets/food/tall-morning.jpg'),
  noon: require('../../assets/food/tall-noon.jpg'),
  afternoon: require('../../assets/food/tall-afternoon.jpg'),
  evening: require('../../assets/food/tall-evening.jpg'),
  night: require('../../assets/food/tall-night.jpg'),
};

export const PHOTO_CREDITS = [
  { name: 'old stretch', url: 'https://www.flickr.com/photos/oldstretch/1398439268' },
  { name: 'Hajime NAKANO', url: 'https://www.flickr.com/photos/jetalone/2880187189' },
  { name: 'Nan Palmero', url: 'https://www.flickr.com/photos/nanpalmero/20901170132' },
  { name: 'Brian Snelson', url: 'https://www.flickr.com/photos/exfordy/415917305' },
  { name: 'kate hiscock', url: 'https://www.flickr.com/photos/slightlyeverything/7685364860' },
  { name: 'Rachel Hathaway', url: 'https://www.flickr.com/photos/rachelhathaway/6835999820' },
  { name: 'Roderick Eime', url: 'https://www.flickr.com/photos/rodeime/15041951715' },
  { name: 'dion gillard', url: 'https://www.flickr.com/photos/diongillard/281144407' },
  { name: 'Jeffrey_Allen', url: 'https://www.flickr.com/photos/jeffreyallen/3774397919' },
  { name: 'thebittenword.com', url: 'https://www.flickr.com/photos/galant/3872469525' },
  { name: 'young shanahan', url: 'https://www.flickr.com/photos/youngshanahan/9762350012/' },
  { name: 'Khairil Zhafri', url: 'https://www.flickr.com/photos/poppacket/8365919031' },
  { name: 'pastitio', url: 'https://www.flickr.com/photos/baklava/5108295996' },
  { name: 'Kai Chan Vong', url: 'https://www.flickr.com/photos/kaichanvong/4695908494' },
  { name: 'Ralph Daily', url: 'https://www.flickr.com/photos/ralphandjenny/7846872334' },
];

export function photoSource(uri: string | undefined): ImageSourcePropType | null {
  if (!uri) return null;
  if (uri.startsWith('demo:')) return DEMO_PHOTOS[uri.slice(5)] ?? null;
  if (uri.startsWith('remote:')) return null;
  return { uri };
}

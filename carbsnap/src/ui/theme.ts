import { useColorScheme, useWindowDimensions, type ViewStyle } from 'react-native';
import type { Daypart } from '../domain/daypart';
import { palette, sky, WIDE, type Colors } from './tokens';

export const useWide = () => useWindowDimensions().width >= WIDE;

/** The translucent material of the bars and of panes over a picture. */
export const glass = (c: Colors) =>
  ({ backgroundColor: c.glass, backdropFilter: 'saturate(180%) blur(24px)', WebkitBackdropFilter: 'saturate(180%) blur(24px)' }) as object;

/** A surface lifted off the page: one shadow for contact and one for height. */
export const lift = (c: Colors, height: 1 | 2 | 3 = 1): ViewStyle => ({
  boxShadow: `0px 1px 2px ${c.shadow}, 0px ${height * 8}px ${height * 20}px ${-height * 4}px ${c.shadow}`,
});

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}

/** Colours for words and the sky itself at this part of the day. At night the words are light in both themes. */
export function useSky(part: Daypart) {
  const dark = useColorScheme() === 'dark';
  const onDark = dark || part === 'night';
  return { tones: sky[dark ? 'dark' : 'light'][part], c: onDark ? palette.dark : palette.light, onDark };
}

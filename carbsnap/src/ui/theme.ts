import { useColorScheme, useWindowDimensions } from 'react-native';
import { palette, WIDE, type Colors } from './tokens';

export const useWide = () => useWindowDimensions().width >= WIDE;

/** The translucent material of the bars. */
export const glass = (c: Colors) =>
  ({ backgroundColor: c.bg === '#000000' ? 'rgba(29,29,31,0.72)' : 'rgba(251,251,253,0.8)', backdropFilter: 'saturate(180%) blur(20px)', WebkitBackdropFilter: 'saturate(180%) blur(20px)' }) as object;

export function useColors(): Colors {
  return useColorScheme() === 'dark' ? palette.dark : palette.light;
}

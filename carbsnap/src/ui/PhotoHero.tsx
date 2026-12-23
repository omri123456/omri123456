import type { ReactNode } from 'react';
import { Image, Platform, View, type ImageSourcePropType } from 'react-native';
import { glass, useColors, useWide } from './theme';
import { radius, space } from './tokens';

/** A large photograph with a pane of glass at its foot. Words sit on the glass, never on the picture itself. */
export function PhotoHero({ source, label, height, children }: { source: ImageSourcePropType; label?: string; height?: number; children?: ReactNode }) {
  const c = useColors();
  const wide = useWide();
  const m = wide ? space.lg : 10;
  return (
    <View style={{ height: height ?? (wide ? 480 : 400), borderRadius: radius.xl, overflow: 'hidden', backgroundColor: c.surfaceAlt, justifyContent: 'flex-end' }}>
      <Image source={source} accessibilityLabel={label} accessibilityIgnoresInvertColors resizeMode="cover" style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
      {children ? (
        <View style={[{ margin: m, width: wide ? 560 : undefined, maxWidth: '100%', padding: wide ? space.xxl : space.lg, borderRadius: radius.xl - m, gap: space.lg }, Platform.OS === 'web' ? glass(c) : { backgroundColor: c.surface }]}>{children}</View>
      ) : null}
    </View>
  );
}

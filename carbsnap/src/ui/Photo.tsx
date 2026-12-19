import { Image, View, type ImageStyle, type StyleProp } from 'react-native';
import { photoSource } from '../demo/photos';
import { Icon } from './Icon';
import { useColors } from './theme';

/** A meal photo, or a quiet plate glyph when there is none. */
export function Photo({ uri, style, label }: { uri?: string; style: StyleProp<ImageStyle>; label?: string }) {
  const c = useColors();
  const src = photoSource(uri);
  if (src) return <Image source={src} style={[{ backgroundColor: c.surfaceAlt }, style]} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors />;
  return (
    <View style={[{ backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }, style as object]} accessibilityLabel={label ? `${label}, ללא תמונה` : undefined}>
      <Icon name="plate" size={28} color={c.textSecondary} />
    </View>
  );
}

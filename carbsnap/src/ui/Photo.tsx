import { Image, View, type ImageStyle, type StyleProp } from 'react-native';
import { useEffect, useState } from 'react';
import type { ImageSourcePropType } from 'react-native';
import { fetchPhoto } from '../cloud/api';
import { photoSource } from '../demo/photos';
import { Icon } from './Icon';
import { useColors } from './theme';

/** Photos in a shared diary (`remote:<meal id>`) are fetched when first shown. */
export function usePhoto(uri: string | undefined): ImageSourcePropType | null {
  const id = uri?.startsWith('remote:') ? uri.slice(7) : null;
  const [got, setGot] = useState<{ id: string; data: string } | null>(null);
  useEffect(() => {
    if (!id) return;
    let on = true;
    fetchPhoto(id).then((data) => on && data && setGot({ id, data }));
    return () => {
      on = false;
    };
  }, [id]);
  if (id) return got?.id === id ? { uri: got.data } : null;
  return photoSource(uri);
}

/** A meal photo, or a quiet plate glyph when there is none. */
export function Photo({ uri, style, label }: { uri?: string; style: StyleProp<ImageStyle>; label?: string }) {
  const c = useColors();
  const src = usePhoto(uri);
  if (src) return <Image source={src} style={[{ backgroundColor: c.surfaceAlt }, style]} resizeMode="cover" accessibilityLabel={label} accessibilityIgnoresInvertColors />;
  return (
    <View style={[{ backgroundColor: c.surfaceAlt, alignItems: 'center', justifyContent: 'center' }, style as object]} accessibilityLabel={label ? `${label}, ללא תמונה` : undefined}>
      <Icon name="plate" size={28} color={c.textSecondary} />
    </View>
  );
}

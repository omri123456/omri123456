import { Image, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import { Mark } from './Logo';
import { Float } from './motion';
import { lift, useColors } from './theme';

/** Food on a white plate, inside the ring of the logo, hanging in the light of the hour. */
export function SkyPlate({ source, size, style }: { source: ImageSourcePropType; size: number; style?: ViewStyle }) {
  const c = useColors();
  const inner = size * 0.76;
  const rim = size * 0.02;
  return (
    <Float style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', ...style }}>
      <View style={{ position: 'absolute' }}><Mark size={size} /></View>
      <View style={[{ width: inner, height: inner, borderRadius: inner / 2, backgroundColor: '#FFFFFF', padding: rim }, lift(c, 3)]}>
        <Image source={source} accessibilityIgnoresInvertColors resizeMode="cover" style={{ width: inner - 2 * rim, height: inner - 2 * rim, borderRadius: inner / 2 }} />
      </View>
    </Float>
  );
}

import type { ReactNode } from 'react';
import { Image, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DAYPART_PHOTOS } from '../../demo/photos';
import { daypart, GREETING_HE } from '../../domain/daypart';
import { Text } from '../../ui/Text';
import { glass, useColors, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** The top of the day: a table as it might look at this hour, a greeting and whose day it is. */
export function DayBanner({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const c = useColors();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const now = new Date();
  const part = daypart(now);
  return (
    <View style={{ height: (wide ? 420 : 252) + insets.top, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
      <Image source={DAYPART_PHOTOS[part]} resizeMode="cover" accessibilityIgnoresInvertColors style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} />
      <View style={{ width: '100%', maxWidth: 1040 + 2 * space.lg, padding: space.lg, alignItems: wide ? 'flex-start' : 'stretch' }}>
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.xl, padding: space.lg, paddingHorizontal: 20, borderRadius: radius.lg, minWidth: wide ? 440 : undefined }, Platform.OS === 'web' ? glass(c) : { backgroundColor: c.surface }]}>
          <View style={{ flex: 1 }}>
            <Text variant="subhead">{GREETING_HE[part]}. {now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })}</Text>
            <Text variant={wide ? 'hero' : 'largeTitle'} accessibilityRole="header">{title}</Text>
          </View>
          {trailing}
        </View>
      </View>
    </View>
  );
}

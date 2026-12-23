import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DAYPART_PHOTOS_TALL } from '../../demo/photos';
import { daypart, GREETING_HE } from '../../domain/daypart';
import { Sky } from '../../ui/Sky';
import { SkyPlate } from '../../ui/SkyPlate';
import { Text } from '../../ui/Text';
import { useSky, useWide } from '../../ui/theme';
import { radius, space } from '../../ui/tokens';

/** The top of the day: the light and the plate of this hour, a greeting and whose day it is. */
export function DayBanner({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const now = new Date();
  const part = daypart(now);
  const { c } = useSky(part);
  const plate = wide ? 330 : 232;
  return (
    <View style={{ height: (wide ? 440 : 292) + insets.top, alignItems: 'center', overflow: 'hidden' }}>
      <Sky part={part} />
      <View style={{ flex: 1, width: '100%', maxWidth: 1040 + 2 * space.lg, paddingHorizontal: space.lg, paddingTop: insets.top + (wide ? 76 : space.md), paddingBottom: radius.xl + (wide ? 56 : 28) }}>
        <SkyPlate source={DAYPART_PHOTOS_TALL[part]} size={plate} style={{ position: 'absolute', left: wide ? 40 : -52, bottom: wide ? 44 : 14 }} />
        <View style={{ alignItems: 'flex-end' }}>{trailing}</View>
        <View style={{ flex: 1, justifyContent: 'flex-end', width: wide ? '52%' : '56%' }}>
          <Text variant="subhead" style={{ color: c.text, fontWeight: '600' }}>{GREETING_HE[part]}</Text>
          <Text variant={wide ? 'poster' : 'largeTitle'} accessibilityRole="header" style={{ color: c.text }}>{title}</Text>
          <Text variant="subhead" style={{ color: c.text }}>{now.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })}</Text>
        </View>
      </View>
    </View>
  );
}

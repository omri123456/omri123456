import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Rise } from './motion';
import { Text } from './Text';
import { lift, useColors, useWide } from './theme';
import { radius, space } from './tokens';

/** `banner` takes the place of the title: a picture from edge to edge, with the title on it. */
export function Screen({ title, overline, trailing, wide, banner, children }: { title?: string; overline?: string; trailing?: ReactNode; wide?: boolean; banner?: ReactNode; children: ReactNode }) {
  const c = useColors();
  const isWide = useWide();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.content, { paddingTop: banner ? 0 : insets.top + (isWide ? 104 : space.xl), paddingBottom: insets.bottom + (Platform.OS === 'web' ? 128 : space.xxl) }]}
      keyboardShouldPersistTaps="handled"
    >
      {banner ? (
        <View style={{ marginHorizontal: -space.lg }}>
          {banner}
          {/* The page is a sheet that lies on the picture. */}
          <View style={{ height: radius.xl, marginTop: -radius.xl, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, backgroundColor: c.bg }} />
        </View>
      ) : null}
      <Rise style={{ ...styles.inner, ...(wide ? { maxWidth: 1040 } : null) }}>
        {title ? (
          <View style={styles.titleRow}>
            <View style={{ flexShrink: 1 }}>
              {overline ? <Text variant="subhead" tone="secondary">{overline}</Text> : null}
              <Text variant={isWide ? 'hero' : 'largeTitle'} accessibilityRole="header">
                {title}
              </Text>
            </View>
            {trailing}
          </View>
        ) : null}
        {children}
      </Rise>
    </ScrollView>
  );
}

/** A grouped section: optional small heading above a rounded surface. */
export function Section({ heading, footer, children, style }: { heading?: string; footer?: string; children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      {heading ? (
        <Text variant="title2" style={styles.sectionHeading} accessibilityRole="header">
          {heading}
        </Text>
      ) : null}
      <View style={[styles.surface, { backgroundColor: c.surface }, lift(c), style]}>{children}</View>
      {footer ? (
        <Text variant="footnote" tone="secondary" style={styles.sectionFooter}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

export function Divider() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.separator, marginVertical: space.md }} />;
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.lg, flexGrow: 1 },
  inner: { width: '100%', maxWidth: 680, alignSelf: 'center', gap: space.xl },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  section: { gap: space.md },
  sectionHeading: { paddingHorizontal: space.xs },
  sectionFooter: { paddingHorizontal: space.xs },
  surface: { borderRadius: radius.lg, padding: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});

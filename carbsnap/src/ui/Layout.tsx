import type { ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useColors } from './theme';
import { radius, space } from './tokens';

export function Screen({ title, overline, trailing, children }: { title?: string; overline?: string; trailing?: ReactNode; children: ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xxl + (Platform.OS === 'web' ? 64 : 0) }]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.inner}>
        {title ? (
          <View style={styles.titleRow}>
            <View style={{ flexShrink: 1 }}>
              {overline ? <Text variant="subhead" tone="secondary">{overline}</Text> : null}
              <Text variant="largeTitle" accessibilityRole="header">
                {title}
              </Text>
            </View>
            {trailing}
          </View>
        ) : null}
        {children}
      </View>
    </ScrollView>
  );
}

/** A grouped section: optional small heading above a rounded surface. */
export function Section({ heading, footer, children, style }: { heading?: string; footer?: string; children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return (
    <View style={styles.section}>
      {heading ? (
        <Text variant="footnote" tone="secondary" style={styles.sectionHeading} accessibilityRole="header">
          {heading}
        </Text>
      ) : null}
      <View style={[styles.surface, { backgroundColor: c.surface }, style]}>{children}</View>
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
  inner: { width: '100%', maxWidth: 640, alignSelf: 'center', gap: space.lg },
  titleRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md },
  section: { gap: space.sm },
  sectionHeading: { paddingHorizontal: space.lg },
  sectionFooter: { paddingHorizontal: space.lg },
  surface: { borderRadius: radius.lg, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});

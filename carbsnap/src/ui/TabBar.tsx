import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { glass, useColors, useWide } from './theme';
import { radius, space } from './tokens';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'היום', icon: 'today' },
  capture: { label: 'צילום', icon: 'camera' },
  log: { label: 'יומן', icon: 'log' },
  family: { label: 'משפחה', icon: 'family' },
};

interface Props {
  state: { index: number; routes: { key: string; name: string }[] };
  onSelect: (routeKey: string) => void;
  hidden: string[];
}

/** A floating bar of glass at the bottom of a phone, a thin one along the top of a wide window. */
export function TabBar({ state, onSelect, hidden }: Props) {
  const c = useColors();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  const routes = state.routes.filter((r) => TABS[r.name] && !hidden.includes(r.name));
  const active = state.routes[state.index]?.name;
  const web = Platform.OS === 'web';

  if (wide) {
    return (
      <View style={[styles.top, web ? glass(c) : { backgroundColor: c.surface }, { borderBottomColor: c.surfaceAlt }]}>
        <View style={styles.topInner} accessibilityRole="tablist">
          <Text variant="headline" style={{ letterSpacing: -0.3, marginLeft: space.xxl }}>CarbSnap</Text>
          {routes.map((r) => (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityLabel={TABS[r.name].label} accessibilityState={{ selected: r.name === active }} onPress={() => onSelect(r.key)} style={styles.topItem}>
              <Text variant="subhead" tone={r.name === active ? 'primary' : 'secondary'} style={r.name === active && { fontWeight: '600' }}>{TABS[r.name].label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    );
  }
  return (
    <View pointerEvents="box-none" style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 14) }]}>
      <View accessibilityRole="tablist" style={[styles.pill, web ? glass(c) : { backgroundColor: c.surface }, { borderColor: c.surfaceAlt }]}>
        {routes.map((r) => {
          const on = r.name === active;
          return (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityLabel={TABS[r.name].label} accessibilityState={{ selected: on }} onPress={() => onSelect(r.key)}
              style={[styles.item, on && { backgroundColor: c.surfaceAlt }]}>
              <Icon name={TABS[r.name].icon} size={24} color={on ? c.actionText : c.text} />
              <Text variant="caption" align="center" style={{ fontSize: 11, lineHeight: 14, color: on ? c.actionText : c.text, fontWeight: on ? '600' : '400' }}>{TABS[r.name].label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, height: 52, borderBottomWidth: 1, zIndex: 10 },
  topInner: { flexDirection: 'row', alignItems: 'center', height: '100%', width: '100%', maxWidth: 1040, alignSelf: 'center' },
  topItem: { minHeight: 44, paddingHorizontal: space.lg, justifyContent: 'center' },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', padding: 4, gap: 2, borderRadius: radius.pill, borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 8 },
  item: { width: 78, height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 1 },
});

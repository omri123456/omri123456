import { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';
import { useMotion } from './motion';
import { Text } from './Text';
import { glass, lift, useColors, useWide } from './theme';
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
  const motion = useMotion();
  const at = Math.max(0, routes.findIndex((r) => r.name === active));
  const x = useRef(new Animated.Value(at)).current;
  useEffect(() => {
    if (motion) Animated.spring(x, { toValue: at, speed: 16, bounciness: 8, useNativeDriver: !web }).start();
    else x.setValue(at);
  }, [at, motion, web, x]);

  if (wide) {
    return (
      <View style={[styles.top, web ? glass(c) : { backgroundColor: c.surface }, { borderBottomColor: c.surfaceAlt }]}>
        <View style={styles.topInner} accessibilityRole="tablist">
          <View style={{ marginLeft: space.xxl }}><Logo size={20} /></View>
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
      <View accessibilityRole="tablist" style={[styles.pill, web ? glass(c) : { backgroundColor: c.surface }, { borderColor: c.surfaceAlt }, lift(c, 2)]}>
        <Animated.View pointerEvents="none" style={[styles.item, styles.thumb, { backgroundColor: c.surfaceAlt, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, -STEP], extrapolate: 'extend' }) }] }]} />
        {routes.map((r) => {
          const on = r.name === active;
          return (
            <Pressable key={r.key} accessibilityRole="tab" accessibilityLabel={TABS[r.name].label} accessibilityState={{ selected: on }} onPress={() => onSelect(r.key)}
              style={styles.item}>
              <Icon name={TABS[r.name].icon} size={24} color={c.text} accent={on} />
              <Text variant="caption" align="center" style={{ fontSize: 11, lineHeight: 14, color: c.text, fontWeight: on ? '700' : '500' }}>{TABS[r.name].label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The tab's width and the gap after it. The first tab is on the right. */
const STEP = 80;
const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, height: 60, borderBottomWidth: 1, zIndex: 10 },
  topInner: { flexDirection: 'row', alignItems: 'center', height: '100%', width: '100%', maxWidth: 1040, alignSelf: 'center' },
  topItem: { minHeight: 44, paddingHorizontal: space.lg, justifyContent: 'center' },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  pill: { flexDirection: 'row', padding: 4, gap: 2, borderRadius: radius.pill, borderWidth: 1 },
  thumb: { position: 'absolute', top: 4, right: 4 },
  item: { width: 78, height: 54, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', gap: 1 },
});

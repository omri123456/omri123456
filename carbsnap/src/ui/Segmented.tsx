import { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useMotion } from './motion';
import { Text } from './Text';
import { lift, useColors } from './theme';
import { radius } from './tokens';

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  const motion = useMotion();
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const x = useRef(new Animated.Value(at)).current;
  useEffect(() => {
    if (motion) Animated.spring(x, { toValue: at, speed: 18, bounciness: 7, useNativeDriver: false }).start();
    else x.setValue(at);
  }, [at, motion, x]);
  return (
    <View accessibilityRole="tablist" style={[styles.wrap, { backgroundColor: c.surfaceAlt }]}>
      <View pointerEvents="none" style={styles.track}>
        {/* The options run from right to left, so the thumb moves left as the index grows. */}
        <Animated.View style={[styles.thumb, { width: `${100 / options.length}%`, backgroundColor: c.surface, transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: ['0%', '-100%'], extrapolate: 'extend' }) }] }, lift(c)]} />
      </View>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={styles.item}>
            <Text variant="subhead" align="center" style={{ fontWeight: on ? '700' : '500' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderRadius: radius.pill, padding: 4 },
  item: { flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: radius.pill },
  track: { position: 'absolute', top: 4, bottom: 4, left: 4, right: 4, alignItems: 'flex-start' },
  thumb: { height: '100%', borderRadius: radius.pill },
});

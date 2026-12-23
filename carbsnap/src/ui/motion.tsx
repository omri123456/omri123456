import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, type ViewStyle } from 'react-native';

const native = Platform.OS !== 'web';

/** True once we know the person has not asked for less motion. */
function useMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((less) => live && setOn(!less)).catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return on;
}

/** Counts from the last value to the new one in a third of a second, and always ends on the exact value. */
export function useCount(value: number): number {
  const motion = useMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const a = from.current;
    from.current = value;
    if (!motion || a === value) return setShown(value);
    const t0 = Date.now();
    const id = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / 350);
      setShown(p === 1 ? value : Math.round(a + (value - a) * (1 - (1 - p) ** 3)));
      if (p === 1) clearInterval(id);
    }, 16);
    return () => clearInterval(id);
  }, [value, motion]);
  return shown;
}

/** Something new in the conversation rises into place. */
export function Rise({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: native }).start();
  }, [v]);
  return <Animated.View style={[style, { opacity: v, transform: motion ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] : [] }]}>{children}</Animated.View>;
}

/** Turns slowly for as long as something is being looked at. */
export function Turn({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  useEffect(() => {
    if (!motion) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.linear, useNativeDriver: native }));
    loop.start();
    return () => loop.stop();
  }, [v, motion]);
  return <Animated.View pointerEvents="none" style={[style, { transform: [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }]}>{children}</Animated.View>;
}

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { brand } from './tokens';

const web = Platform.OS === 'web';
const native = !web;
const LESS = '(prefers-reduced-motion: reduce)';

/** True when things may move: the person has not asked for less motion. */
export function useMotion(): boolean {
  const [on, setOn] = useState(() => web && typeof window !== 'undefined' && !window.matchMedia(LESS).matches);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((less) => live && setOn(!less)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (less) => setOn(!less));
    return () => {
      live = false;
      sub?.remove();
    };
  }, []);
  return on;
}

/** 0 to 1 once, for drawings that build themselves. Always ends on exactly 1, and starts there without motion. */
export function useDraw(ms = 900, run = true): number {
  const motion = useMotion();
  const [p, setP] = useState(motion ? 0 : 1);
  useEffect(() => {
    if (!run) return;
    if (!motion) return setP(1);
    let id = 0;
    const t0 = Date.now();
    const step = () => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      setP(k === 1 ? 1 : 1 - (1 - k) ** 3);
      if (k < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    // A page in the background gets no frames; what it draws must not stay half done.
    const end = setTimeout(() => setP(1), ms + 200);
    return () => {
      cancelAnimationFrame(id);
      clearTimeout(end);
    };
  }, [motion, ms, run]);
  return p;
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

/** Gives under the finger and springs back. */
export function usePress(to = 0.97) {
  const v = useRef(new Animated.Value(1)).current;
  const motion = useMotion();
  const go = useCallback((toValue: number) => {
    if (motion) Animated.spring(v, { toValue, speed: 40, bounciness: toValue === 1 ? 12 : 0, useNativeDriver: native }).start();
  }, [motion, v]);
  return { value: v, onPressIn: () => go(to), onPressOut: () => go(1) };
}

/** Something new rises into place. */
export function Rise({ children, style, delay = 0, by = 14 }: { children: ReactNode; style?: ViewStyle; delay?: number; by?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 420, delay: motion ? delay : 0, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: native }).start();
  }, [v, delay, motion]);
  return <Animated.View style={[style, { opacity: v, transform: motion ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }] : [] }]}>{children}</Animated.View>;
}

/** Lands with a small overshoot, like something put down on the table. */
export function Pop({ children, style, delay = 0 }: { children: ReactNode; style?: ViewStyle; delay?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  useEffect(() => {
    if (!motion) return v.setValue(1);
    const a = Animated.spring(v, { toValue: 1, delay, speed: 11, bounciness: 11, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [v, delay, motion]);
  return <Animated.View style={[style, { opacity: v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>{children}</Animated.View>;
}

/**
 * Rises when it scrolls into view. Only on the web, where the browser can tell; elsewhere it is simply there.
 * `onShow` starts whatever the section has to tell.
 */
export function Reveal({ children, style, delay = 0, by = 48, onShow }: { children: ReactNode; style?: ViewStyle; delay?: number; by?: number; onShow?: () => void }) {
  const motion = useMotion();
  const can = web && motion && typeof IntersectionObserver !== 'undefined';
  const ref = useRef<View>(null);
  const v = useRef(new Animated.Value(can ? 0 : 1)).current;
  const show = useRef(onShow);
  show.current = onShow;
  useEffect(() => {
    if (!can) {
      v.setValue(1);
      show.current?.();
      return;
    }
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      Animated.timing(v, { toValue: 1, duration: 800, delay, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: false }).start();
      show.current?.();
    }, { threshold: 0.18 });
    io.observe(ref.current as unknown as Element);
    return () => io.disconnect();
  }, [can, delay, v]);
  return (
    <View ref={ref as never} style={{ width: '100%' }}>
      <Animated.View style={[{ alignItems: 'center' }, style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [by, 0] }) }] }]}>{children}</Animated.View>
    </View>
  );
}

/** Repeats for as long as it is on screen. The browser runs it by itself, so it costs a weak phone nothing in script. */
function Endless({ children, style, css, ms, map }: { children?: ReactNode; style?: ViewStyle | ViewStyle[]; css: object; ms: number; map: (v: Animated.Value) => object[] }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  useEffect(() => {
    if (web || !motion) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, motion, ms]);
  if (web) return <View pointerEvents="none" style={[style, motion && css]}>{children}</View>;
  return <Animated.View pointerEvents="none" style={[style, motion && ({ transform: map(v) } as object)]}>{children}</Animated.View>;
}

/** Turns slowly for as long as something is being looked at. */
export const Turn = ({ children, style, slow }: { children: ReactNode; style?: ViewStyle; slow?: boolean }) => (
  <Endless style={style} css={slow ? loops.slow : loops.turn} ms={slow ? 60000 : 1800} map={(v) => [{ rotate: v.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }]}>{children}</Endless>
);

/** Hangs in the air. */
export const Float = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <Endless style={style} css={loops.float} ms={7000} map={(v) => [{ translateY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -10, 0] }) }]}>{children}</Endless>
);

/** A light that wanders across the sky. */
export const Drift = ({ children, style, turn }: { children: ReactNode; style?: ViewStyle; turn: 0 | 1 | 2 }) => (
  <Endless style={style} css={[loops.drift0, loops.drift1, loops.drift2][turn]} ms={24000 + turn * 5000}
    map={(v) => [{ translateX: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, turn === 1 ? -40 : 40, 0] }) }, { translateY: v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 30, 0] }) }]}>{children}</Endless>
);

const PIECES = Array.from({ length: 18 }, (_, i) => {
  const a = (i / 18) * 2 * Math.PI + (i % 3) * 0.2;
  const far = 90 + ((i * 37) % 70);
  return { x: Math.cos(a) * far, y: Math.sin(a) * far, size: 8 + ((i * 5) % 9), color: [brand.yolk, brand.cobalt, brand.mint][i % 3], ring: i % 2 === 0 };
});

/** Little plates fly out once. For a beginning or for something learned, never for insulin or a glucose value. */
export function Burst({ on }: { on: boolean }) {
  const v = useRef(new Animated.Value(0)).current;
  const motion = useMotion();
  const [live, setLive] = useState(false);
  useEffect(() => {
    if (!on || !motion) return;
    setLive(true);
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: native });
    a.start(() => setLive(false));
    return () => a.stop();
  }, [on, motion, v]);
  if (!live) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', zIndex: 5 }]}>
      {PIECES.map((p, i) => (
        <Animated.View key={i} style={{
          position: 'absolute', width: p.size, height: p.size, borderRadius: p.size, borderWidth: p.ring ? 3 : 0, borderColor: p.color, backgroundColor: p.ring ? 'transparent' : p.color,
          opacity: v.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 1, 0] }),
          transform: [
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, p.x] }) },
            { translateY: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, p.y, p.y + 40] }) },
            { scale: v.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.2, 1, 0.8] }) },
          ],
        }} />
      ))}
    </View>
  );
}

/** For a celebration on a screen that opens right after the thing was done. */
export const justNow = (iso: string | null | undefined) => iso != null && Date.now() - new Date(iso).getTime() < 4000 && Date.now() >= new Date(iso).getTime() - 1000;

const frames = (o: object, ms: number, easing = 'ease-in-out') => ({ animationKeyframes: o, animationDuration: `${ms}ms`, animationIterationCount: 'infinite', animationTimingFunction: easing });
const move = (x: number, y: number, s: number) => ({ transform: `translate(${x}%, ${y}%) scale(${s})` });
const loops = StyleSheet.create({
  turn: frames({ '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }, 1800, 'linear'),
  slow: frames({ '0%': { transform: 'rotate(0deg)' }, '100%': { transform: 'rotate(360deg)' } }, 60000, 'linear'),
  float: frames({ '0%': { transform: 'translateY(0px)' }, '50%': { transform: 'translateY(-10px)' }, '100%': { transform: 'translateY(0px)' } }, 7000),
  drift0: frames({ '0%': move(0, 0, 1), '50%': move(14, 10, 1.12), '100%': move(0, 0, 1) }, 24000),
  drift1: frames({ '0%': move(0, 0, 1), '50%': move(-16, 8, 0.92), '100%': move(0, 0, 1) }, 29000),
  drift2: frames({ '0%': move(0, 0, 1), '50%': move(8, -14, 1.1), '100%': move(0, 0, 1) }, 34000),
} as never) as Record<'turn' | 'slow' | 'float' | 'drift0' | 'drift1' | 'drift2', object>;

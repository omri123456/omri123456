import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import { useMotion, usePress } from './motion';
import { Text } from './Text';
import { useColors } from './theme';
import { radius, space, touch } from './tokens';

interface Props {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'plain';
  icon?: IconName;
  disabled?: boolean;
  large?: boolean;
  haptic?: boolean;
  /** Centres a plain button; the others fill the width already. */
  center?: boolean;
  accessibilityHint?: string;
}

/** How far a large button travels when pressed: it is a key with a visible side. */
const KEY = 5;

export function Button({ label, onPress, kind = 'primary', icon, disabled, large, haptic, center, accessibilityHint }: Props) {
  const c = useColors();
  const motion = useMotion();
  const key = kind === 'primary' && !!large;
  const press = usePress(key ? 0 : 0.96);
  const [hover, setHover] = useState(false);
  const bg = kind === 'primary' ? c.action : kind === 'secondary' ? c.surfaceAlt : 'transparent';
  const fg = kind === 'primary' ? c.onAction : c.actionText;
  // A key moves down onto its side; the other buttons give a little.
  const moved = key ? { transform: [{ translateY: press.value.interpolate({ inputRange: [0, 1], outputRange: [KEY - 1, 0], extrapolate: 'clamp' }) }] } : { transform: [{ scale: press.value }] };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onPress={() => {
        if (haptic && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onPress();
      }}
      style={({ pressed }) => [
        { opacity: disabled ? 0.4 : pressed && !motion ? 0.7 : 1 },
        key && { paddingBottom: KEY },
        kind === 'plain' && { alignSelf: 'flex-start' },
        center && { alignSelf: 'center' },
      ]}
    >
      {key ? <View style={[StyleSheet.absoluteFill, { top: KEY + 6, backgroundColor: c.actionEdge, borderRadius: radius.lg }]} /> : null}
      <Animated.View style={[styles.base, { backgroundColor: bg, minHeight: large ? 60 : touch.min }, key && { borderRadius: radius.lg }, kind === 'plain' && styles.plain, moved]}>
        {hover && !disabled && kind !== 'plain' ? <View style={[StyleSheet.absoluteFill, { borderRadius: key ? radius.lg : radius.pill, backgroundColor: kind === 'primary' ? 'rgba(6,12,40,0.14)' : c.rangeBand }]} /> : null}
        <View style={styles.row}>
          {icon ? <Icon name={icon} size={large ? 24 : 20} color={fg} /> : null}
          <Text variant={kind === 'plain' ? 'body' : 'headline'} style={[{ color: fg }, large && { fontSize: 19, lineHeight: 25, fontWeight: '700' }]} align="center">
            {label}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.pill, paddingHorizontal: 22, justifyContent: 'center' },
  plain: { paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});

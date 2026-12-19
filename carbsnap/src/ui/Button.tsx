import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from './Icon';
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
  accessibilityHint?: string;
}

export function Button({ label, onPress, kind = 'primary', icon, disabled, large, haptic, accessibilityHint }: Props) {
  const c = useColors();
  const bg = kind === 'primary' ? c.action : kind === 'secondary' ? c.surfaceAlt : 'transparent';
  const fg = kind === 'primary' ? c.onAction : c.actionText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={() => {
        if (haptic && Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg, minHeight: large ? touch.kid : touch.min, opacity: disabled ? 0.4 : pressed ? 0.7 : 1 },
        kind === 'plain' && styles.plain,
      ]}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Text variant="headline" style={{ color: fg }} align="center">
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, paddingHorizontal: space.lg, justifyContent: 'center' },
  plain: { paddingHorizontal: space.sm, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
});

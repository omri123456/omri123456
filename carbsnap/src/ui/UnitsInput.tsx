import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Icon } from './Icon';
import { Text } from './Text';
import { useColors } from './theme';
import { fontFamily, space, type } from './tokens';

/** The amount, typed or stepped by what the pen or pump can deliver. Starts empty: the app suggests nothing here. */
export function UnitsInput({ value, onChange, step, max, error }: { value: string; onChange: (v: string) => void; step: number; max: number; error?: string | null }) {
  const c = useColors();
  const n = Number(value.trim().replace(',', '.')) || 0;
  const move = (d: number) => onChange(String(Math.round(Math.min(max, Math.max(0, n + d)) * 100) / 100));
  const round = (label: string, icon: 'plus' | 'minus', d: number) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => move(d)}
      style={({ pressed }) => [styles.round, { backgroundColor: c.surfaceAlt, opacity: pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={26} color={c.actionText} />
    </Pressable>
  );
  return (
    <View style={{ gap: space.xs }}>
      <View style={styles.row}>
        {round('יותר', 'plus', step)}
        <TextInput accessibilityLabel={error ? `כמות ביחידות. ${error}` : 'כמות ביחידות'} value={value} onChangeText={onChange} keyboardType="decimal-pad" placeholder="–" placeholderTextColor={c.separator} maxLength={5}
          style={[type.display, { color: c.text, fontFamily, width: 170, height: 92, textAlign: 'center', fontVariant: ['tabular-nums'], outlineStyle: 'none' } as object]} />
        {round('פחות', 'minus', -step)}
      </View>
      <Text variant="headline" align="center">יחידות</Text>
      {error ? <Text variant="subhead" tone="low" align="center" accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
  round: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});

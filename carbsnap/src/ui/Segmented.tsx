import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useColors } from './theme';
import { radius } from './tokens';

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View accessibilityRole="tablist" style={[styles.wrap, { backgroundColor: c.surfaceAlt }]}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.value)}
            style={[styles.item, on && [styles.on, { backgroundColor: c.surface }]]}>
            <Text variant="subhead" align="center" style={{ fontWeight: on ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  item: { flex: 1, minHeight: 38, justifyContent: 'center', borderRadius: radius.pill },
  on: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
});

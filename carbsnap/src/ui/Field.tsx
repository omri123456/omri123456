import { createElement } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { Icon } from './Icon';
import { Text } from './Text';
import { useColors } from './theme';
import { fontFamily, radius, space, touch, type } from './tokens';

interface Props {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  suffix?: string;
  error?: string | null;
  hint?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  /** Web-only native pickers; other platforms fall back to text entry in the same format. */
  inputType?: 'text' | 'date' | 'datetime-local' | 'time';
  compact?: boolean;
}

export function Field({ label, value, onChangeText, placeholder, suffix, error, hint, keyboardType, multiline, inputType = 'text', compact }: Props) {
  const c = useColors();
  const inputStyle = [
    styles.input,
    { color: c.text, backgroundColor: c.surfaceAlt, borderColor: error ? c.lowText : 'transparent' },
    multiline && { minHeight: 88, textAlignVertical: 'top' as const },
  ];
  const a11y = error ? `${label}. ${error}` : label;
  return (
    <View style={[styles.wrap, compact && { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0 }]}>
      <Text variant="subhead" tone="secondary">
        {label}
      </Text>
      <View style={styles.inputRow}>
        {Platform.OS === 'web' && inputType !== 'text'
          ? createElement('input', {
              type: inputType,
              value,
              'aria-label': a11y,
              onChange: (e: { target: { value: string } }) => onChangeText(e.target.value),
              style: {
                ...StyleSheet.flatten(inputStyle),
                fontFamily,
                fontSize: type.body.fontSize,
                border: error ? `2px solid ${c.lowText}` : '2px solid transparent',
                boxSizing: 'border-box',
                width: '100%',
                colorScheme: 'light dark',
              },
            })
          : (
            <TextInput
              accessibilityLabel={a11y}
              value={value}
              onChangeText={onChangeText}
              placeholder={placeholder}
              placeholderTextColor={c.textSecondary}
              keyboardType={keyboardType}
              multiline={multiline}
              style={[inputStyle, { flex: 1, minWidth: 0, width: '100%' }]}
            />
          )}
        {suffix ? (
          <Text variant="subhead" tone="secondary">
            {suffix}
          </Text>
        ) : null}
      </View>
      {error ? (
        <Text variant="footnote" tone="low" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="footnote" tone="secondary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? c.action : c.surfaceAlt }]}
    >
      {selected ? <Icon name="check" size={16} color={c.onAction} /> : null}
      <Text variant="subhead" style={{ color: selected ? c.onAction : c.text }}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minWidth: 0 },
  input: {
    minHeight: touch.min,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: type.body.fontSize,
    borderWidth: 2,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, borderRadius: radius.pill, minHeight: touch.min },
});

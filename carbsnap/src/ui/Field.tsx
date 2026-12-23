import { createElement, type ReactNode } from 'react';
import { Animated, Platform, Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { Icon } from './Icon';
import { Pop, usePress } from './motion';
import { Text } from './Text';
import { lift, useColors } from './theme';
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
  /** One-time codes: large, spaced and centred. */
  code?: boolean;
  /** Latin text such as an email address. */
  ltr?: boolean;
  autoFocus?: boolean;
}

export function Field({ label, value, onChangeText, placeholder, suffix, error, hint, keyboardType, multiline, inputType = 'text', compact, code, ltr, autoFocus }: Props) {
  const c = useColors();
  const inputStyle = [
    styles.input,
    { color: c.text, backgroundColor: c.surface, borderColor: error ? c.lowText : c.separator },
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
                border: `1px solid ${error ? c.lowText : c.separator}`,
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
              autoFocus={autoFocus}
              autoCorrect={!code && !ltr}
              autoCapitalize={code ? 'characters' : ltr ? 'none' : undefined}
              autoComplete={ltr ? 'email' : code && keyboardType === 'number-pad' ? 'one-time-code' : undefined}
              style={[inputStyle, { flex: 1, minWidth: 0, width: '100%' }, ltr && styles.ltr, code && styles.code]}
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

/** One of a few large options, for a choice that shapes everything after it. */
export function Choice({ title, text, selected, picture, onPress }: { title: string; text: string; selected: boolean; picture?: ReactNode; onPress: () => void }) {
  const c = useColors();
  const press = usePress();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={`${title}. ${text}`} onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut}>
      <Animated.View style={[styles.choice, { backgroundColor: c.surface, borderColor: selected ? c.action : c.surface, transform: [{ scale: press.value }] }, lift(c, selected ? 3 : 1)]}>
      {picture}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="title2">{title}</Text>
        <Text tone="secondary">{text}</Text>
      </View>
      <View style={{ width: 32 }}>{selected ? <Pop style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: c.action, alignItems: 'center', justifyContent: 'center' }}><Icon name="check" size={20} color={c.onAction} /></Pop> : null}</View>
      </Animated.View>
    </Pressable>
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
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontSize: type.body.fontSize,
    borderWidth: 1,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  ltr: { writingDirection: 'ltr', textAlign: 'left' },
  code: { writingDirection: 'ltr', textAlign: 'center', fontSize: 34, letterSpacing: 6, minHeight: 72, fontWeight: '600' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: 22, borderRadius: radius.lg, borderWidth: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: 24, minHeight: touch.min },
});

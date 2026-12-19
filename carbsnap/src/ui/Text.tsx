import { Platform, Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useColors } from './theme';
import { fontFamily, type, type TypeVariant } from './tokens';

interface Props extends TextProps {
  variant?: TypeVariant;
  tone?: 'primary' | 'secondary' | 'action' | 'inRange' | 'high' | 'low' | 'onAction';
  numeric?: boolean;
  align?: TextStyle['textAlign'];
}

export function Text({ variant = 'body', tone = 'primary', numeric, align, style, ...rest }: Props) {
  const c = useColors();
  const color = {
    primary: c.text,
    secondary: c.textSecondary,
    action: c.actionText,
    inRange: c.inRangeText,
    high: c.highText,
    low: c.lowText,
    onAction: c.onAction,
  }[tone];
  return (
    <RNText
      maxFontSizeMultiplier={variant === 'display' ? 1.3 : undefined}
      style={[
        type[variant] as TextStyle,
        { color, textAlign: align ?? 'right', writingDirection: 'rtl' },
        Platform.OS === 'web' ? ({ fontFamily } as TextStyle) : null,
        numeric ? { fontVariant: ['tabular-nums'] } : null,
        style,
      ]}
      {...rest}
    />
  );
}

/**
 * Design tokens. Status hues from the spec are used for fills, curves and icons; the *Text variants
 * are darker shades of the same hue that pass WCAG AA (≥4.5:1) on the light background.
 * Meaning is never carried by color alone: every status also has an icon and a word.
 */
export const palette = {
  light: {
    bg: '#F5F5F7',
    surface: '#FFFFFF',
    surfaceAlt: '#EDEDF0',
    separator: '#D2D2D7',
    text: '#1D1D1F',
    textSecondary: '#5E5E63', // 6.1:1 on bg
    inRange: '#34A77F',
    inRangeText: '#1F7A5A',
    high: '#8E7CC3',
    highText: '#6A58A6',
    low: '#FF5A36',
    lowText: '#C23A17',
    lowSurface: '#FFE9E3',
    action: '#0071E3',
    actionText: '#0066CC',
    onAction: '#FFFFFF',
    rangeBand: 'rgba(52,167,127,0.10)',
    // Wheat: carbs, always. Steps separate the foods on one plate, richest first.
    carb1: '#C2870C',
    carb2: '#DDA83A',
    carb3: '#EBC678',
    carb4: '#F4DFB0',
  },
  dark: {
    bg: '#000000',
    surface: '#1C1C1E',
    surfaceAlt: '#2C2C2E',
    separator: '#38383A',
    text: '#F5F5F7',
    textSecondary: '#A1A1A6',
    inRange: '#34A77F',
    inRangeText: '#4CC497',
    high: '#8E7CC3',
    highText: '#ABA0DB',
    low: '#FF5A36',
    lowText: '#FF7A5C',
    lowSurface: '#3A1A12',
    action: '#0A84FF',
    actionText: '#409CFF',
    onAction: '#FFFFFF',
    rangeBand: 'rgba(52,167,127,0.16)',
    carb1: '#EDB748',
    carb2: '#C08F30',
    carb3: '#8F6B26',
    carb4: '#5F491E',
  },
} as const;

export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 10, md: 14, lg: 22, xl: 30, pill: 999 } as const;

/** iOS text-style scale; `display` is the carb total, shown large like a clock. */
export const type = {
  poster: { fontSize: 88, lineHeight: 92, fontWeight: '700', letterSpacing: -3 },
  display: { fontSize: 80, lineHeight: 84, fontWeight: '600', letterSpacing: -3 },
  hero: { fontSize: 52, lineHeight: 56, fontWeight: '700', letterSpacing: -1.6 },
  largeTitle: { fontSize: 38, lineHeight: 44, fontWeight: '700', letterSpacing: -1 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  title2: { fontSize: 21, lineHeight: 27, fontWeight: '600', letterSpacing: -0.3 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
} as const;

export type TypeVariant = keyof typeof type;

export const fontFamily = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Hebrew", Heebo, "Segoe UI", Roboto, Arial, sans-serif';

/** From this width on, the layout uses two columns and a bar at the top. */
export const WIDE = 900;

/** Minimum touch target; kid mode uses the larger one. */
export const touch = { min: 44, kid: 64 } as const;

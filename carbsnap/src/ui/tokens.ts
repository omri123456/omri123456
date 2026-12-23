/**
 * Design tokens. Status hues from the spec are used for fills, curves and icons; the *Text variants
 * are darker shades of the same hue that pass WCAG AA (≥4.5:1) on the light background.
 * Meaning is never carried by color alone: every status also has an icon and a word.
 */
export const palette = {
  light: {
    bg: '#F3F6FD',
    surface: '#FFFFFF',
    surfaceAlt: '#E7ECF8',
    separator: '#CDD6EA',
    text: '#0E1A3D',
    textSecondary: '#4F5D80',
    inRange: '#1FA97C',
    inRangeText: '#0B7352',
    high: '#8E7CC3',
    highText: '#6A58A6',
    low: '#FF5A36',
    lowText: '#C23A17',
    lowSurface: '#FFE9E3',
    // Cobalt: whatever can be pressed. The edge is the side of the key under a large button.
    action: '#2347F0',
    actionEdge: '#1430B4',
    actionText: '#2347F0',
    onAction: '#FFFFFF',
    rangeBand: 'rgba(31,169,124,0.10)',
    // Yolk: carbs, always. Steps separate the foods on one plate, richest first.
    carb1: '#F2A100',
    carb2: '#FFC233',
    carb3: '#FFDA80',
    carb4: '#FFEBBD',
    shadow: 'rgba(20,36,92,0.10)',
    glass: 'rgba(255,255,255,0.88)',
  },
  dark: {
    bg: '#070C1C',
    surface: '#121A34',
    surfaceAlt: '#212C50',
    separator: '#33406B',
    text: '#F2F5FF',
    textSecondary: '#A6B2D4',
    inRange: '#1FA97C',
    inRangeText: '#4FD3A5',
    high: '#8E7CC3',
    highText: '#B3A8E3',
    low: '#FF5A36',
    lowText: '#FF8468',
    lowSurface: '#431D18',
    action: '#3F62FF',
    actionEdge: '#2238B0',
    actionText: '#90A6FF',
    onAction: '#FFFFFF',
    rangeBand: 'rgba(31,169,124,0.16)',
    carb1: '#FFBE2E',
    carb2: '#CC9220',
    carb3: '#94691A',
    carb4: '#624818',
    shadow: 'rgba(0,0,0,0.45)',
    glass: 'rgba(18,26,52,0.88)',
  },
} as const;

/** The brand's own three colours, the same in light and dark: they are the ring of the logo. */
export const brand = { yolk: '#FFBE2E', cobalt: '#2347F0', mint: '#5CE0B4', ink: '#0B1433', paper: '#FFFFFF' } as const;

/**
 * The sky behind the plate at each hour: a base and three soft lights. Words sit straight on it, so every light stays
 * pale by day and deep at night (checked in __tests__/contrast.test.ts).
 */
export const sky = {
  light: {
    morning: ['#FFF0CC', '#FFD36B', '#FFD9C2', '#CFE6FF'],
    noon: ['#DCEEFF', '#A9D6FF', '#FFE59C', '#CFF5E6'],
    afternoon: ['#FFE9CC', '#FFCB70', '#FFCDB5', '#D5E2FF'],
    evening: ['#E3E2FF', '#B9C6FF', '#FFD3B8', '#FFE1A1'],
    night: ['#0F1A45', '#2338A8', '#0E5672', '#3A2C7C'],
  },
  dark: {
    morning: ['#1B1A33', '#5A4312', '#4A2C3A', '#1C3A66'],
    noon: ['#0E1C3E', '#1B4A80', '#4A3E16', '#12493F'],
    afternoon: ['#1D1832', '#5C3F12', '#4E2B2E', '#20386C'],
    evening: ['#141437', '#2C3A93', '#4B2B3C', '#46380F'],
    night: ['#080E28', '#1B2C8A', '#0B4257', '#2D2263'],
  },
} as const;

export type Colors = { [K in keyof (typeof palette)['light']]: string };

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 12, md: 16, lg: 26, xl: 34, pill: 999 } as const;

/** iOS text-style scale; `display` is the carb total, shown large like a clock. */
export const type = {
  poster: { fontSize: 88, lineHeight: 92, fontWeight: '800', letterSpacing: -3 },
  display: { fontSize: 80, lineHeight: 84, fontWeight: '800', letterSpacing: -3 },
  hero: { fontSize: 52, lineHeight: 56, fontWeight: '800', letterSpacing: -1.6 },
  largeTitle: { fontSize: 38, lineHeight: 44, fontWeight: '800', letterSpacing: -1 },
  title: { fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  title2: { fontSize: 21, lineHeight: 27, fontWeight: '700', letterSpacing: -0.3 },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  subhead: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
} as const;

export type TypeVariant = keyof typeof type;

/** One voice on every screen: Heebo comes with the app, so it is first and the system's face is the fallback. */
export const fontFamily = 'Heebo, -apple-system, BlinkMacSystemFont, "SF Hebrew", "Segoe UI", Roboto, Arial, sans-serif';

/** From this width on, the layout uses two columns and a bar at the top. */
export const WIDE = 900;

/** Minimum touch target; kid mode uses the larger one. */
export const touch = { min: 44, kid: 64 } as const;

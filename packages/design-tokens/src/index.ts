// Single source of truth for Lokala visual tokens (shared between web and mobile).
// Palette & radii match docs/design/Main.dc.html and apps/web/app/globals.css.

export const colors = {
  background: '#FBF8F1',
  foreground: '#1B2A22',
  muted: '#F1EEE2',
  mutedForeground: '#3B4B41',
  card: '#FFFFFF',
  cardForeground: '#1B2A22',
  border: '#E3DFD0',
  primary: '#1F4D3A',
  primaryForeground: '#FFFFFF',
  accent: '#E8A33D',
  accentForeground: '#1B2A22',
  pill: '#E4EBD6',
  pillForeground: '#2F4A33',
  slot: '#DCE5C8',
  slotForeground: '#3F5A3A',
  slotDark: '#2D6046',
  slotDarkForeground: '#E4EBD6',
  ring: '#E8A33D',
} as const;

export const statusColors = {
  success: {
    background: '#ECFDF5',
    border: '#6EE7B7',
    foreground: '#064E3B',
  },
  warning: {
    background: '#FFFBEB',
    border: '#FCD34D',
    foreground: '#451A03',
  },
  error: {
    background: '#FEF2F2',
    border: '#FCA5A5',
    foreground: '#7F1D1D',
    solid: '#B91C1C',
  },
  neutral: {
    background: colors.muted,
    border: colors.border,
    foreground: colors.mutedForeground,
  },
} as const;

export const radii = {
  input: 12,
  alert: 16,
  slot: 20,
  card: 24,
  hero: 32,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 28,
} as const;

export const borders = {
  thin: 1,
  button: 2,
  focus: 3,
} as const;

export const typography = {
  fontFamilies: {
    sans: 'Inter',
    heading: 'Fraunces',
  },
  fontSizes: {
    caption: 14,
    body: 16,
    bodyLg: 18,
    cardTitle: 22,
    headerTitle: 24,
    heroTitle: 28,
  },
  lineHeights: {
    caption: 20,
    body: 24,
    bodyLg: 26,
    cardTitle: 28,
    headerTitle: 30,
    heroTitle: 34,
  },
} as const;

export const accessibility = {
  minTouchTargetDp: 48,
  minCourierBodySp: 16,
} as const;

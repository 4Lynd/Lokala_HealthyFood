import {
  accessibility,
  borders,
  colors,
  radii,
  spacing,
  statusColors,
  typography,
} from '@lokala/design-tokens';

export const fontFamilies = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  heading: 'Fraunces_600SemiBold',
} as const;

export const theme = {
  colors,
  statusColors,
  radii,
  spacing,
  borders,
  typography,
  accessibility,
  fontFamilies,
} as const;

export type AppTheme = typeof theme;

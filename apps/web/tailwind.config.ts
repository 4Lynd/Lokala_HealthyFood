import type { Config } from 'tailwindcss';
import { colors, radii } from '@lokala/design-tokens';

const config: Config = {
  content: [
    './app/**/*.{js,ts,jsx,tsx}',
    './components/**/*.{js,ts,jsx,tsx}',
    './content/**/*.{js,ts}',
  ],
  theme: {
    extend: {
      colors: {
        background: `var(--background, ${colors.background})`,
        foreground: `var(--foreground, ${colors.foreground})`,
        muted: {
          DEFAULT: `var(--muted, ${colors.muted})`,
          foreground: `var(--muted-foreground, ${colors.mutedForeground})`,
        },
        card: {
          DEFAULT: `var(--card, ${colors.card})`,
          foreground: `var(--card-foreground, ${colors.cardForeground})`,
        },
        border: `var(--border, ${colors.border})`,
        primary: {
          DEFAULT: `var(--primary, ${colors.primary})`,
          foreground: `var(--primary-foreground, ${colors.primaryForeground})`,
        },
        accent: {
          DEFAULT: `var(--accent, ${colors.accent})`,
          foreground: `var(--accent-foreground, ${colors.accentForeground})`,
        },
        pill: {
          DEFAULT: `var(--pill, ${colors.pill})`,
          foreground: `var(--pill-foreground, ${colors.pillForeground})`,
        },
        slot: {
          DEFAULT: `var(--slot, ${colors.slot})`,
          foreground: `var(--slot-foreground, ${colors.slotForeground})`,
          dark: `var(--slot-dark, ${colors.slotDark})`,
          'dark-foreground': `var(--slot-dark-foreground, ${colors.slotDarkForeground})`,
        },
        ring: `var(--ring, ${colors.ring})`,
      },
      fontFamily: {
        sans: ['var(--font-sans)'],
        heading: ['var(--font-heading)'],
      },
      borderRadius: {
        pill: `var(--radius-pill, ${radii.pill}px)`,
        card: `var(--radius-card, ${radii.card}px)`,
        slot: `var(--radius-slot, ${radii.slot}px)`,
        hero: `var(--radius-hero, ${radii.hero}px)`,
      },
    },
  },
  plugins: [],
};

export default config;

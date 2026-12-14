import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { colors } from './index';

describe('design-tokens parity with apps/web/app/globals.css', () => {
  it('seluruh warna hex palet utama identik dengan CSS variables di apps/web/app/globals.css', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const globalsCss = readFileSync(
      resolve(here, '../../../apps/web/app/globals.css'),
      'utf8',
    );

    const mapping: Array<[keyof typeof colors, string]> = [
      ['background', '--background'],
      ['foreground', '--foreground'],
      ['muted', '--muted'],
      ['mutedForeground', '--muted-foreground'],
      ['card', '--card'],
      ['cardForeground', '--card-foreground'],
      ['border', '--border'],
      ['primary', '--primary'],
      ['primaryForeground', '--primary-foreground'],
      ['accent', '--accent'],
      ['accentForeground', '--accent-foreground'],
      ['pill', '--pill'],
      ['pillForeground', '--pill-foreground'],
      ['slot', '--slot'],
      ['slotForeground', '--slot-foreground'],
      ['slotDark', '--slot-dark'],
      ['slotDarkForeground', '--slot-dark-foreground'],
      ['ring', '--ring'],
    ];

    for (const [tokenKey, cssVar] of mapping) {
      const expectedHex = colors[tokenKey];
      const pattern = new RegExp(`${cssVar}:\\s*${expectedHex}\\s*;`, 'i');
      expect(globalsCss, `${cssVar} harus ${expectedHex}`).toMatch(pattern);
    }
  });
});

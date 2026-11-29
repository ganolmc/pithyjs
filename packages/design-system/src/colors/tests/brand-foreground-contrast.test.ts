import { describe, it, expect } from 'vitest';
import { createThemeFromSeed } from '../math/theme-generator';
import { generateThemeDiagnostics } from '../accessibility/diagnostics';
import { getFailedChecks } from '../accessibility/contrast-matrix';

/**
 * Brand and status tokens are used as FOREGROUND (accent text, links, stat
 * figures, error copy), not only as fills. Before the tone mapping was split
 * per mode, tone 60 failed AA as text on the light background for EVERY hue —
 * 3.87 for the default blue, 3.59 for green — while the diagnostics still
 * reported 100/100, because the `<token> on bg` direction was not in the
 * contrast matrix at all.
 *
 * This locks both halves of that fix: the pairs are checked, and they pass
 * across the hue circle in both modes.
 */
const SEEDS: Record<string, string> = {
  blue: '#005eb3',
  purple: '#7c3aed',
  pink: '#db2777',
  green: '#059669',
  orange: '#d97706',
  red: '#dc2626',
  cyan: '#3ec8e8',
  // Intrinsically light hues — the worst case for a foreground tone.
  yellow: '#facc15',
  lime: '#84cc16',
  teal: '#14b8a6',
  sky: '#0ea5e9',
  magenta: '#e879f9',
};

describe('brand/status tokens as foreground', () => {
  it.each(Object.entries(SEEDS))(
    'seed %s generates a theme with zero WCAG AA failures in either mode',
    (_name, hex) => {
      const diagnostics = generateThemeDiagnostics(
        createThemeFromSeed({ primary: hex })
      );

      const failures = (['light', 'dark'] as const).flatMap(mode =>
        getFailedChecks(diagnostics[mode]).map(
          f =>
            `${mode}: ${f.pair.foreground} on ${f.pair.background} = ${f.ratio.toFixed(2)} (needs ${f.pair.requiredRatio})`
        )
      );

      expect(failures).toEqual([]);
    }
  );

  it('checks the brand-as-text direction, not just on-colours', () => {
    const diagnostics = generateThemeDiagnostics(
      createThemeFromSeed({ primary: '#3ec8e8' })
    );
    const pairs = diagnostics.light.checks.map(
      r => `${r.pair.foreground}>${r.pair.background}`
    );

    // The pairing whose absence let a failing theme score 100/100.
    expect(pairs).toContain('primary>bg');
    expect(pairs).toContain('primary>surface');
    expect(pairs).toContain('danger>bg');
  });
});

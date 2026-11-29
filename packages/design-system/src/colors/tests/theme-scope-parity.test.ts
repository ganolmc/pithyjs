// @vitest-environment jsdom

/**
 * A scoped theme must emit exactly what a global theme emits.
 *
 * jsdom on purpose: this package defaults to the `node` environment (colour
 * math needs no DOM), but scoped themes write inline styles onto real elements,
 * which is the behaviour under test. Declared per-file rather than by widening
 * the shared `environmentMatchGlobs`.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * `theme-scope.ts` had no tests and no in-repo consumers, and it had quietly
 * become a FOURTH colour emission path alongside `ThemeManager`, `themeToCss()`
 * and the static SCSS. It hand-rolled `formatOKLCH(color)` +
 * `oklchToRgb(color)` instead of calling the shared formatter, and had already
 * diverged from the other three in two ways:
 *
 *   1. `oklchToRgb` clamps out-of-gamut channels instead of gamut-mapping, so a
 *      scoped light `primary` emitted `0, 94, 179` where every other path emits
 *      `0, 96, 166` (BUG-035).
 *   2. It wrote only `--color-X` and `--color-X-rgb`. Everything else —
 *      `-l`/`-c`/`-h` and every state variant — kept inheriting from `:root`,
 *      so inside a scoped panel `--color-primary` was the scoped colour while
 *      `--color-primary-hover` was still the GLOBAL one.
 *
 * The PR that found this exists to remove exactly that kind of duplication, so
 * these assertions are the point rather than a nicety: they fail if scoped
 * emission is ever re-implemented instead of delegated.
 */

import { describe, it, expect, afterEach } from 'vitest';
import { applyScopedTheme, removeScopedTheme } from '../theme-scope';
import { themeModeCssVars, colorTokenCssVars } from '../token-css';
import { DEFAULT_THEME } from '../default-theme';
import type { ThemeMode } from '../types';

const MODES: ThemeMode[] = ['light', 'dark'];

function makeElement(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('scoped themes emit through the shared formatter', () => {
  for (const mode of MODES) {
    it(`${mode}: applyScopedTheme writes exactly themeModeCssVars()`, () => {
      const el = makeElement();
      applyScopedTheme(el, DEFAULT_THEME, mode);

      const expected = themeModeCssVars(DEFAULT_THEME[mode], mode);

      // Every expected variable is present with the expected value.
      for (const [name, value] of expected) {
        expect(el.style.getPropertyValue(name).trim()).toBe(value);
      }

      // And nothing beyond them — a scope that wrote extra custom properties
      // would leave them behind on removal.
      const written = Array.from(el.style).filter(p => p.startsWith('--'));
      expect(written.sort()).toEqual(expected.map(([n]) => n).sort());
    });

    it(`${mode}: removeScopedTheme removes everything it wrote`, () => {
      const el = makeElement();
      applyScopedTheme(el, DEFAULT_THEME, mode);
      expect(Array.from(el.style).length).toBeGreaterThan(0);

      removeScopedTheme(el);

      expect(Array.from(el.style).filter(p => p.startsWith('--'))).toEqual([]);
      expect(el.hasAttribute('data-theme-scope')).toBe(false);
    });
  }

  it('scoped state variants are the scoped colour, not the global one', () => {
    // The concrete regression: before this change a scope set --color-primary
    // but not --color-primary-hover, so hover fell through to :root.
    const el = makeElement();
    applyScopedTheme(el, DEFAULT_THEME, 'light');

    expect(el.style.getPropertyValue('--color-primary-hover').trim()).not.toBe(
      ''
    );
    expect(el.style.getPropertyValue('--color-primary-l').trim()).not.toBe('');
  });

  it('scoped rgb fallbacks are gamut-mapped, not channel-clamped', () => {
    // light `primary` is outside sRGB. Clamping gives the hue-shifted
    // `0, 94, 179`; gamut mapping gives `0, 96, 166`.
    const el = makeElement();
    applyScopedTheme(el, DEFAULT_THEME, 'light');

    expect(el.style.getPropertyValue('--color-primary-rgb').trim()).toBe(
      '0, 96, 166'
    );
  });
});

describe('colorTokenCssVars is internally consistent', () => {
  it('the oklch() string agrees with the -l/-c/-h channel variables', () => {
    // A high-precision colour of the kind clipToGamut produces for state
    // variants. Rounding only the formatted value would make a colour rebuilt
    // from the channels differ from the base token.
    const pairs = colorTokenCssVars('--color-x', {
      l: 65.123456,
      c: 0.123456,
      h: 249.876543,
    });
    const byName = new Map(pairs);

    const l = byName.get('--color-x-l')!.replace('%', '');
    const c = byName.get('--color-x-c')!;
    const h = byName.get('--color-x-h')!;

    expect(byName.get('--color-x')).toBe(`oklch(${l}% ${c} ${h})`);
  });

  it('holds for every token and state variant in DEFAULT_THEME', () => {
    for (const mode of MODES) {
      for (const [name, value] of themeModeCssVars(DEFAULT_THEME[mode], mode)) {
        if (!name.endsWith('-l')) continue;
        const base = name.slice(0, -2);
        const all = new Map(themeModeCssVars(DEFAULT_THEME[mode], mode));
        const l = value.replace('%', '');
        const c = all.get(`${base}-c`);
        const h = all.get(`${base}-h`);
        expect(all.get(base), `${base} in ${mode}`).toBe(
          `oklch(${l}% ${c} ${h})`
        );
      }
    }
  });
});

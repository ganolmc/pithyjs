// @vitest-environment jsdom

/**
 * Tests for DesignSystemManager.update() — the generic partial-config apply seam
 * (Generic Theming epic, PR-B).
 *
 * Runs in jsdom so CSS variables are written to a real element and assertable via
 * the element's inline style (the design system applies tokens as inline styles).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initDesignSystem } from '../init';
import type { DesignSystemManager } from '../types';

/**
 * Install the window.matchMedia mock (not implemented in jsdom) — required by the
 * motion + a11y managers during initDesignSystem(). Installed per-test so it
 * survives vi.restoreAllMocks() in afterEach.
 */
function installMatchMedia(): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }),
  });
}

describe('DesignSystemManager.update()', () => {
  let target: HTMLElement;
  let ds: DesignSystemManager;

  beforeEach(() => {
    installMatchMedia();
    target = document.createElement('div');
    document.body.appendChild(target);
    ds = initDesignSystem({ target });
  });

  afterEach(() => {
    ds.destroy();
    target.remove();
    vi.restoreAllMocks();
  });

  const cssVar = (name: string) => target.style.getPropertyValue(name).trim();

  // ---- Acceptance criterion 1: partial config updates computed CSS vars -----

  // @codex:example pithy.design-system.init.update
  it('applies a partial config across modules without re-init', () => {
    ds.update({
      colors: { primary: 'oklch(60% 0.18 29)' },
      radius: { preset: 'rounded' },
      motion: { preset: 'snappy' },
    });

    // Base color var + derived family (rgb + component channels) updated.
    expect(cssVar('--color-primary')).toContain('oklch');
    expect(cssVar('--color-primary-rgb')).not.toBe('');
    expect(cssVar('--color-primary-h')).toContain('29');

    // OKLCH-derived interactive state variants recomputed from the new base.
    expect(cssVar('--color-primary-hover')).toContain('oklch');
    expect(cssVar('--color-primary-active')).toContain('oklch');

    // Preset-driven modules wrote their tokens.
    expect(cssVar('--radius-md')).not.toBe('');
    expect(cssVar('--motion-duration-normal')).not.toBe('');
  });

  it('accepts hex and rgb color inputs and derives the family', () => {
    ds.update({ colors: { secondary: '#10b981' } });
    expect(cssVar('--color-secondary')).toContain('oklch');
    expect(cssVar('--color-secondary-rgb')).not.toBe('');

    ds.update({ colors: { tertiary: 'rgb(59, 130, 246)' } });
    expect(cssVar('--color-tertiary')).toContain('oklch');
  });

  it('only touches modules present in the partial (leaves the rest unchanged)', () => {
    const radiusBefore = cssVar('--radius-md');
    ds.update({ motion: { preset: 'calm' } });
    expect(cssVar('--radius-md')).toBe(radiusBefore);
  });

  // ---- Acceptance criterion 2: color mode switching -------------------------

  it('switches color mode via top-level mode shorthand', () => {
    ds.update({ mode: 'dark' });
    expect(ds.theme?.getMode()).toBe('dark');
    expect(target.getAttribute('data-theme')).toBe('dark');
  });

  it('switches color mode via colors.mode', () => {
    ds.update({ colors: { mode: 'dark' } });
    expect(ds.theme?.getMode()).toBe('dark');
  });

  // ---- Acceptance criterion 3: idempotent + leak-free -----------------------

  it('reuses the same manager instances across repeated update() calls', () => {
    const theme = ds.theme;
    const radius = ds.radius;
    const motion = ds.motion;

    ds.update({ colors: { primary: '#3b82f6' }, radius: { preset: 'sharp' } });
    ds.update({ colors: { primary: '#ef4444' }, motion: { preset: 'snappy' } });

    expect(ds.theme).toBe(theme);
    expect(ds.radius).toBe(radius);
    expect(ds.motion).toBe(motion);
  });

  it('does not add mode listeners on update() (no leak)', () => {
    const spy = vi.spyOn(ds.theme!, 'onModeChange');
    ds.update({ mode: 'dark' });
    ds.update({ colors: { primary: '#3b82f6' }, mode: 'light' });
    ds.update({ mode: 'dark' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('produces stable output when invoked repeatedly with the same config', () => {
    const config = {
      colors: { primary: 'oklch(60% 0.18 29)' },
      radius: { preset: 'rounded' as const },
    };
    ds.update(config);
    const first = cssVar('--color-primary');
    const firstRadius = cssVar('--radius-md');
    ds.update(config);
    ds.update(config);
    expect(cssVar('--color-primary')).toBe(first);
    expect(cssVar('--radius-md')).toBe(firstRadius);
  });

  // ---- Acceptance criterion 4: invalid fields don't throw the whole call ----

  it('skips an unknown preset without throwing and still applies valid fields', () => {
    expect(() =>
      ds.update({
        // @ts-expect-error intentionally invalid preset
        radius: { preset: 'does-not-exist' },
        motion: { preset: 'snappy' },
      })
    ).not.toThrow();
    // The valid motion field still applied.
    expect(cssVar('--motion-duration-normal')).not.toBe('');
  });

  it('skips an unknown color token without throwing', () => {
    expect(() =>
      ds.update({
        // @ts-expect-error intentionally invalid token name
        colors: { notAToken: '#fff', primary: '#3b82f6' },
      })
    ).not.toThrow();
    expect(cssVar('--color-primary')).toContain('oklch');
    expect(cssVar('--color-notAToken')).toBe('');
  });

  it('skips an unparseable color value without throwing', () => {
    expect(() =>
      ds.update({ colors: { primary: 'not-a-color' } })
    ).not.toThrow();
  });

  it('skips out-of-range numeric scalars without throwing', () => {
    expect(() =>
      ds.update({
        motion: { intensity: 999 },
        iconography: { scaleFactor: -5 },
      })
    ).not.toThrow();
  });

  it('skips an unknown enum value (spacing density) without throwing', () => {
    expect(() =>
      ds.update({
        // @ts-expect-error intentionally invalid density
        spacing: { density: 'ultra' },
      })
    ).not.toThrow();
  });

  it('applies a spacing scale preset (changes the computed --space-* steps)', () => {
    ds.update({ spacing: { scale: 'geometric' } });
    const geometricMd = cssVar('--space-md');
    ds.update({ spacing: { scale: 'moderate' } });
    const moderateMd = cssVar('--space-md');
    // A different step ratio produces different computed spacing.
    expect(geometricMd).not.toBe('');
    expect(moderateMd).not.toBe('');
    expect(geometricMd).not.toBe(moderateMd);
  });

  it('skips an unknown spacing scale without throwing', () => {
    expect(() =>
      // @ts-expect-error intentionally invalid scale
      ds.update({ spacing: { scale: 'fibonacci' } })
    ).not.toThrow();
  });

  it('enables and clears shadow brand tinting', () => {
    ds.update({ shadows: { tinting: true } });
    expect(ds.shadows?.getTinting()?.enabled).toBe(true);
    ds.update({ shadows: { tinting: false } });
    expect(ds.shadows?.getTinting()?.enabled).toBe(false);
  });

  it('toggles a11y high-contrast mode', () => {
    ds.update({ a11y: { highContrast: true } });
    expect(cssVar('--a11y-high-contrast-mode')).toBe('1');
    ds.update({ a11y: { highContrast: false } });
    expect(cssVar('--a11y-high-contrast-mode')).toBe('0');
  });

  it('ignores a non-object or array partial without throwing', () => {
    // @ts-expect-error intentionally wrong type
    expect(() => ds.update(null)).not.toThrow();
    // @ts-expect-error intentionally wrong type
    expect(() => ds.update(undefined)).not.toThrow();
    // Arrays are typeof 'object' — must be rejected too.
    // @ts-expect-error intentionally wrong type
    expect(() => ds.update([])).not.toThrow();
  });

  it('skips a non-object / array `colors` section without throwing', () => {
    // A JS/`any` caller could pass `colors: 'dark'` or `colors: []`; the token
    // loop must not throw or emit numeric-index "tokens" (skip-with-warn).
    // @ts-expect-error intentionally wrong type
    expect(() => ds.update({ colors: 'dark' })).not.toThrow();
    // @ts-expect-error intentionally wrong type
    expect(() => ds.update({ colors: [] })).not.toThrow();
  });

  it('re-applies the theme at most once for a mode + colors update', () => {
    // Regression: setMode() runs applyTheme(), and applyColors() used to run
    // another — 2–3 full passes per call. Now it should be exactly one.
    const theme = ds.theme;
    expect(theme).toBeTruthy();
    if (!theme) {
      return;
    }
    const spy = vi.spyOn(theme, 'applyTheme');
    ds.update({ mode: 'dark', colors: { primary: 'oklch(60% 0.18 29)' } });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('destroy() cleans up the spacing manager (no leaked spacing styles)', () => {
    // Regression: destroy() previously omitted spacingManager?.destroy(), leaving
    // --space-* vars + data-spacing on the element after teardown.
    expect(target.getAttribute('data-spacing')).toBeTruthy();
    expect(cssVar('--space-md')).not.toBe('');
    ds.destroy();
    expect(target.getAttribute('data-spacing')).toBeNull();
    expect(cssVar('--space-md')).toBe('');
  });

  // ---- Coverage for remaining modules + scalars -----------------------------

  it('applies valid scalars (motion intensity, iconography scaleFactor)', () => {
    ds.update({
      motion: { intensity: 0.8 },
      iconography: { scaleFactor: 1.1 },
    });
    // Fail loudly if the motion manager is missing rather than masking it
    // with a fallback (the point of this test is that the scalar applied).
    expect(ds.motion).toBeTruthy();
    expect(ds.motion?.getIntensity()).toBeCloseTo(0.8);
    expect(ds.iconography?.getScaleFactor()).toBeCloseTo(1.1);
  });

  it('applies spacing density and a11y knobs', () => {
    ds.update({
      spacing: { density: 'compact' },
      a11y: { controlSize: 'lg', focusMode: 'always' },
    });
    expect(ds.spacing?.getDensity()).toBe('compact');
    expect(ds.a11y?.getControlSize()).toBe('lg');
    expect(ds.a11y?.getFocusMode()).toBe('always');
  });

  it('applies an a11y preset (now that the manifest exposes the preset knob)', () => {
    // Regression: a11y.preset was a dead no-op while the manifest had no a11y
    // preset knob (isValidPreset always false). The manifest now surfaces it.
    ds.update({ a11y: { preset: 'strict' } });
    expect(ds.a11y?.getPreset()).toBe('strict');
  });

  it('applies shadow and border presets', () => {
    ds.update({ shadows: { preset: 'soft' }, borders: { preset: 'minimal' } });
    expect(ds.shadows?.getPreset()).toBe('soft');
    expect(ds.borders?.getPreset()).toBe('minimal');
  });

  // ---- Typography (now wired: fontSize/lineHeight/headingScale/fontFamily) ---

  it('applies a typography headingScale preset (maps to the modular ratio)', () => {
    ds.update({ typography: { headingScale: 'XL' } });
    // XL → 'perfect-fifth' in the manager's HEADING_SCALE_PRESETS map.
    expect(ds.typography?.getConfig().scale).toBe('perfect-fifth');
    ds.update({ typography: { headingScale: 'S' } });
    expect(ds.typography?.getConfig().scale).toBe('major-second');
  });

  it('applies a typography fontFamily preset (writes the family stack)', () => {
    ds.update({ typography: { fontFamily: 'serif' } });
    expect(cssVar('--font-family-heading')).toContain('Georgia');
  });

  it('applies typography base scalars (fontSize + lineHeight)', () => {
    ds.update({ typography: { fontSize: '18px', lineHeight: 1.7 } });
    expect(cssVar('--base-font-size')).toBe('18px');
    expect(cssVar('--base-line-height')).toBe('1.7');
  });

  it('accepts a unitless fontSize but rejects non-px units (no silent 1px base)', () => {
    ds.update({ typography: { fontSize: '20' } });
    expect(cssVar('--base-font-size')).toBe('20px');
    // "1.05rem" must NOT be read by parseFloat as 1.05px — it's skipped, leaving
    // the previously-applied value intact.
    ds.update({ typography: { fontSize: '1.05rem' } });
    expect(cssVar('--base-font-size')).toBe('20px');
  });

  it('skips unknown typography headingScale / fontFamily without throwing', () => {
    const beforeFamily = cssVar('--font-family-heading');
    expect(() =>
      ds.update({
        typography: { headingScale: 'XXL', fontFamily: 'comic' },
      })
    ).not.toThrow();
    // Invalid values are skipped — the family is unchanged.
    expect(cssVar('--font-family-heading')).toBe(beforeFamily);
  });

  it('applies a named heading font (writes the family stack with fallback)', () => {
    ds.update({ typography: { headingFont: 'Playfair Display' } });
    const fam = cssVar('--font-family-heading');
    expect(fam).toContain('Playfair Display');
    // Playfair is a serif → serif fallback.
    expect(fam).toContain('serif');
  });

  it('applies a named body font independently of heading', () => {
    ds.update({ typography: { bodyFont: 'Roboto' } });
    expect(cssVar('--font-family-body')).toContain('Roboto');
  });

  it('skips an unknown font (not in POPULAR_GOOGLE_FONTS) without throwing', () => {
    const before = cssVar('--font-family-heading');
    expect(() =>
      ds.update({ typography: { headingFont: 'Definitely Not A Font' } })
    ).not.toThrow();
    expect(cssVar('--font-family-heading')).toBe(before);
  });

  it('toggles fluid typography (font sizes become clamp() expressions)', () => {
    ds.update({ typography: { fluid: true } });
    // At least one heading size is now a fluid clamp().
    const h1 = cssVar('--font-size-h1');
    expect(h1).toContain('clamp(');
  });
});

// ---- SSR safety: managers absent → update() is a no-op, never throws --------

describe('DesignSystemManager.update() — SSR safety', () => {
  it('does not throw when modules are disabled (managers null)', () => {
    installMatchMedia();
    const ds = initDesignSystem({
      colors: false,
      radius: false,
      shadows: false,
      borders: false,
      spacing: false,
      motion: false,
      a11y: false,
      iconography: false,
      typography: false,
    });
    expect(ds.theme).toBeNull();
    expect(() =>
      ds.update({
        mode: 'dark',
        colors: { primary: '#3b82f6' },
        radius: { preset: 'rounded' },
        motion: { preset: 'snappy', intensity: 0.8 },
      })
    ).not.toThrow();
    ds.destroy();
  });
});
